/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/BinarySearch.h"
#include "mozilla/CheckedInt.h"

#include <utility>

#include "gc/GCMarker.h"
#include "jit/BaselineIC.h"
#include "jit/BaselineJIT.h"
#include "jit/BytecodeAnalysis.h"
#include "jit/CacheIRCompiler.h"
#include "jit/IonOptimizationLevels.h"  // jit::OptimizationInfo
#include "jit/IonScript.h"
#include "jit/JitFrames.h"
#include "jit/JitSpewer.h"
#include "jit/JitZone.h"
#include "jit/ScriptFromCalleeToken.h"
#include "jit/ShapeList.h"
#include "jit/TrialInlining.h"
#include "jit/WarpSnapshot.h"
#include "js/ColumnNumber.h"  // JS::LimitedColumnNumberOneOrigin
#include "vm/BytecodeUtil.h"
#include "vm/Compartment.h"
#include "vm/FrameIter.h"  // js::OnlyJSJitFrameIter
#include "vm/JitActivation.h"
#include "vm/JSScript.h"

#include "gc/BufferAllocator-inl.h"
#include "gc/GCContext-inl.h"
#include "jit/JitScript-inl.h"
#include "jit/JSJitFrameIter-inl.h"
#include "vm/JSContext-inl.h"
#include "vm/JSScript-inl.h"

using namespace js;
using namespace js::jit;

using mozilla::CheckedInt;

JitScript::JitScript(JSScript* script, Offset fallbackStubsOffset,
                     Offset endOffset, const char* profileString)
    : profileString_(profileString),
      owningScript_(script),
      endOffset_(endOffset),
      icScript_(script->getWarmUpCount(),
                fallbackStubsOffset - offsetOfICScript(),
                endOffset - offsetOfICScript(),
                /*depth=*/0, script->length()) {
  // Ensure the baselineScript_ and ionScript_ fields match the BaselineDisabled
  // and IonDisabled script flags.
  if (!script->canBaselineCompile()) {
    setIsBaselineDisabled();
  }
  if (!script->canIonCompile()) {
    setIsIonDisabled();
  }
}

ICScript::~ICScript() {
  // The contents of the AllocSite LifoAlloc are removed and freed separately
  // after the next minor GC. See prepareForDestruction.
  MOZ_ASSERT(allocSitesSpace_.isEmpty());
  MOZ_ASSERT(!envAllocSite_);
}

#ifdef DEBUG
JitScript::~JitScript() {
  // BaselineScript and IonScript must have been destroyed at this point.
  MOZ_ASSERT(!hasBaselineScript());
  MOZ_ASSERT(!hasIonScript());

  MOZ_ASSERT(!isInList());
}
#else
JitScript::~JitScript() = default;
#endif

bool JSScript::createJitScript(JSContext* cx) {
  MOZ_ASSERT(!hasJitScript());
  cx->check(this);

  // Scripts with a JitScript can run in the Baseline Interpreter. Make sure
  // we don't create a JitScript for scripts we shouldn't Baseline interpret.
  MOZ_ASSERT_IF(IsBaselineInterpreterEnabled(),
                CanBaselineInterpretScript(this));

  // Store the profile string in the JitScript if the profiler is enabled.
  const char* profileString = nullptr;
  if (cx->runtime()->geckoProfiler().enabled()) {
    profileString = cx->runtime()->geckoProfiler().profileString(cx, this);
    if (!profileString) {
      return false;
    }

    if (!cx->runtime()->geckoProfiler().insertScriptSource(scriptSource())) {
      ReportOutOfMemory(cx);
      return false;
    }
  }

  if (JitOptions.emitInterpreterEntryTrampoline &&
      IsBaselineInterpreterEnabled()) {
    if (!cx->zone()->jitZone()->getOrCreateInterpreterEntryTrampoline(cx,
                                                                      this)) {
      return false;
    }
  }

  static_assert(sizeof(JitScript) % sizeof(uintptr_t) == 0,
                "Trailing arrays must be aligned properly");
  static_assert(sizeof(ICEntry) % sizeof(uintptr_t) == 0,
                "Trailing arrays must be aligned properly");

  static_assert(
      sizeof(JitScript) == offsetof(JitScript, icScript_) + sizeof(ICScript),
      "icScript_ must be the last field");

  // Calculate allocation size.
  CheckedInt<uint32_t> allocSize = sizeof(JitScript);
  allocSize += CheckedInt<uint32_t>(numICEntries()) * sizeof(ICEntry);
  allocSize += CheckedInt<uint32_t>(numICEntries()) * sizeof(ICFallbackStub);
  if (!allocSize.isValid()) {
    ReportAllocationOverflow(cx);
    return false;
  }

  void* raw = cx->pod_malloc<uint8_t>(allocSize.value());
  MOZ_ASSERT(uintptr_t(raw) % alignof(JitScript) == 0);
  if (!raw) {
    return false;
  }

  size_t fallbackStubsOffset =
      sizeof(JitScript) + numICEntries() * sizeof(ICEntry);

  UniquePtr<JitScript> jitScript(new (raw) JitScript(
      this, fallbackStubsOffset, allocSize.value(), profileString));

  // Sanity check the length computation.
  MOZ_ASSERT(jitScript->numICEntries() == numICEntries());

  jitScript->icScript()->initICEntries(cx, this);

  cx->zone()->jitZone()->registerJitScript(jitScript.get());

  uint32_t baseWarmUpThreshold =
      jit::OptimizationInfo::baseWarmUpThresholdForScript(cx, this);
  jitScript->setIonThreshold(baseWarmUpThreshold);

  // Ensure concurrent marking doesn't see uninitialized jitScript.
  MemoryReleaseFence(cx->zone());

  warmUpData_.initJitScript(jitScript.release());
  AddCellMemory(this, allocSize.value(), MemoryUse::JitScript);

  // We have a JitScript so we can set the script's jitCodeRaw pointer to the
  // Baseline Interpreter code.
  updateJitCodeRaw(cx->runtime());

  return true;
}

void JSScript::maybeReleaseJitScript(JS::GCContext* gcx) {
  MOZ_ASSERT(hasJitScript());

  if (zone()->jitZone()->keepJitScripts() || jitScript()->hasBaselineScript() ||
      jitScript()->icScript()->active()) {
    return;
  }

  releaseJitScript(gcx);
}

void JSScript::releaseJitScript(JS::GCContext* gcx) {
  MOZ_ASSERT(hasJitScript());
  MOZ_ASSERT(!hasBaselineScript());
  MOZ_ASSERT(!hasIonScript());

  gcx->removeCellMemory(this, jitScript()->allocBytes(), MemoryUse::JitScript);

  JitScript::Destroy(zone(), jitScript());
  warmUpData_.clearJitScript();
  updateJitCodeRaw(gcx->runtime());
}

void JSScript::releaseJitScriptOnFinalize(JS::GCContext* gcx) {
  MOZ_ASSERT(hasJitScript());

  if (hasIonScript()) {
    jitScript()->clearIonScriptOnFinalize(gcx);
  }

  if (hasBaselineScript()) {
    jitScript()->clearBaselineScriptOnFinalize(gcx);
  }

  releaseJitScript(gcx);
}

void JitScript::trace(JSTracer* trc) {
  // Synchronise with mutation of the data traced here, including the ICScripts,
  // InliningRoot, BaselineScript and IonScript.
  gc::AutoMarkingLock lock(trc, markingLock_);

  TraceEdge(trc, &owningScript_, "JitScript::owningScript_");

  icScript_.trace(trc, lock);

  TraceEdgeAndBuffer(trc, &baselineScript_, "JitScript::baselineScript_");

  if (IonScript* ionScript = TraceBufferEdge(
          trc, ionScript_.unbarrieredAddress(), "JitScript::ionScript_")) {
    ionScript->trace(trc, lock);
  }

  TraceEdge(trc, &templateEnv_, "jitscript-template-env");

  if (hasInliningRoot()) {
    inliningRoot()->trace(trc, lock);
  }
}

void JitScript::traceWeak(JSTracer* trc) {
  if (!icScript_.traceWeak(trc)) {
    notePurgedStubs();
  }

  if (hasInliningRoot()) {
    if (!inliningRoot()->traceWeak(trc)) {
      notePurgedStubs();
    }
  }

  if (hasIonScript()) {
    ionScript()->traceWeak(trc);
  }
}

void ICScript::trace(JSTracer* trc) {
  gc::AutoMarkingLock lock(trc, markingLock());
  trace(trc, lock);
}

void ICScript::trace(JSTracer* trc, const gc::AutoMarkingLock& lock) {
  // Mark all IC stub codes hanging off the IC stub entries.
  for (size_t i = 0; i < numICEntries(); i++) {
    ICEntry& ent = icEntry(i);
    ICFallbackStub* fallback = fallbackStub(i);
    ent.trace(trc, fallback);
  }

  for (gc::AllocSite* site : allocSites_) {
    site->trace(trc);
  }
}

bool ICScript::traceWeak(JSTracer* trc) {
  // Mark all IC stub codes hanging off the IC stub entries.
  bool allSurvived = true;
  for (size_t i = 0; i < numICEntries(); i++) {
    ICEntry& ent = icEntry(i);
    ICFallbackStub* fallback = fallbackStub(i);
    if (!ent.traceWeak(trc, fallback)) {
      allSurvived = false;
    }
  }

  return allSurvived;
}

bool ICScript::addInlinedChild(JSContext* cx, UniquePtr<ICScript> child,
                               uint32_t pcOffset,
                               const gc::AutoMarkingLock& lock) {
  MOZ_ASSERT(!hasInlinedChild(pcOffset));

  if (!inlinedChildren_) {
    inlinedChildren_ = cx->make_unique<Vector<CallSite>>(cx);
    if (!inlinedChildren_) {
      return false;
    }
  }

  // First reserve space in inlinedChildren_ to ensure that if the ICScript is
  // added to the inlining root, it can also be added to inlinedChildren_.
  CallSite callsite(child.get(), pcOffset);
  if (!inlinedChildren_->reserve(inlinedChildren_->length() + 1)) {
    return false;
  }
  if (!inliningRoot()->addInlinedScript(std::move(child))) {
    return false;
  }
  inlinedChildren_->infallibleAppend(callsite);
  return true;
}

ICScript* ICScript::findInlinedChild(uint32_t pcOffset) {
  for (auto& callsite : *inlinedChildren_) {
    if (callsite.pcOffset_ == pcOffset) {
      return callsite.callee_;
    }
  }
  MOZ_CRASH("Inlined child expected at pcOffset");
}

void ICScript::removeInlinedChild(uint32_t pcOffset,
                                  const gc::AutoMarkingLock& lock) {
  MOZ_ASSERT(inliningRoot());
  inlinedChildren_->eraseIf([pcOffset](const CallSite& callsite) -> bool {
    return callsite.pcOffset_ == pcOffset;
  });
}

bool ICScript::hasInlinedChild(uint32_t pcOffset) {
  if (!inlinedChildren_) {
    return false;
  }
  for (auto& callsite : *inlinedChildren_) {
    if (callsite.pcOffset_ == pcOffset) {
      return true;
    }
  }
  return false;
}

void ICScript::purgeInactiveICScripts() {
  MOZ_ASSERT(inliningRoot());

  if (!inlinedChildren_) {
    return;
  }

  inlinedChildren_->eraseIf(
      [](const CallSite& callsite) { return !callsite.callee_->active(); });

  if (inlinedChildren_->empty()) {
    inlinedChildren_.reset();
    return;
  }

  // We have an active callee ICScript. This means the current ICScript must be
  // active too.
  MOZ_ASSERT(active());
}

void JitScript::resetWarmUpCount(uint32_t count) {
  forEachICScript([&](ICScript* script) { script->resetWarmUpCount(count); });
}

#ifdef DEBUG
bool JitScript::hasActiveICScript() const {
  bool hasActive = false;
  forEachICScript([&](const ICScript* script) {
    if (script->active()) {
      hasActive = true;
    }
  });
  return hasActive;
}
#endif

void JitScript::resetAllActiveFlags() {
  forEachICScript([](ICScript* script) { script->resetActive(); });
}

void JitScript::ensureProfileString(JSContext* cx, JSScript* script) {
  MOZ_ASSERT(cx->runtime()->geckoProfiler().enabled());

  if (profileString_) {
    return;
  }

  AutoEnterOOMUnsafeRegion oomUnsafe;
  profileString_ = cx->runtime()->geckoProfiler().profileString(cx, script);
  if (!profileString_) {
    oomUnsafe.crash("Failed to allocate profile string");
  }
}

void JitScript::ensureProfilerScriptSource(JSContext* cx, JSScript* script) {
  MOZ_ASSERT(cx->runtime()->geckoProfiler().enabled());

  AutoEnterOOMUnsafeRegion oomUnsafe;
  if (!cx->runtime()->geckoProfiler().insertScriptSource(
          script->scriptSource())) {
    oomUnsafe.crash("Failed to insert profiled script source");
  }
}

/* static */
void JitScript::Destroy(Zone* zone, JitScript* script) {
  script->prepareForDestruction(zone);

  // Remove from JitZone's linked list of JitScripts.
  script->remove();

  js_delete(script);
}

template <typename F>
void JitScript::forEachICScript(const F& f) {
  f(&icScript_);
  if (hasInliningRoot()) {
    inliningRoot()->forEachInlinedScript(f);
  }
}

template <typename F>
void JitScript::forEachICScript(const F& f) const {
  f(&icScript_);
  if (hasInliningRoot()) {
    inliningRoot()->forEachInlinedScript(f);
  }
}

void ICScript::prepareForDestruction(Zone* zone) {
  envAllocSite_ = nullptr;  // Points into allocSitesSpace_.

  // Defer freeing AllocSite memory until after the next minor GC, because the
  // nursery can point to these alloc sites.
  JSRuntime* rt = zone->runtimeFromMainThread();
  rt->gc.queueAllLifoBlocksForFreeAfterMinorGC(&allocSitesSpace_);

  // Trigger write barriers.
  PreWriteBarrier(zone, this);
}

void JitScript::prepareForDestruction(Zone* zone) {
  forEachICScript(
      [&](ICScript* script) { script->prepareForDestruction(zone); });

  // Trigger write barriers.
  owningScript_ = nullptr;
  baselineScript_.set(zone, nullptr);
  ionScript_.set(zone, nullptr);
  templateEnv_ = nullptr;
}

struct FallbackStubs {
  ICScript* const icScript_;

  explicit FallbackStubs(ICScript* icScript) : icScript_(icScript) {}

  size_t numEntries() const { return icScript_->numICEntries(); }
  ICFallbackStub* operator[](size_t index) const {
    return icScript_->fallbackStub(index);
  }
};

static bool ComputeBinarySearchMid(FallbackStubs stubs, uint32_t pcOffset,
                                   size_t* loc) {
  return mozilla::BinarySearchIf(
      stubs, 0, stubs.numEntries(),
      [pcOffset](const ICFallbackStub* stub) {
        if (pcOffset < stub->pcOffset()) {
          return -1;
        }
        if (stub->pcOffset() < pcOffset) {
          return 1;
        }
        return 0;
      },
      loc);
}

ICEntry& ICScript::icEntryFromPCOffset(uint32_t pcOffset) {
  size_t mid;
  bool success = ComputeBinarySearchMid(FallbackStubs(this), pcOffset, &mid);
#ifdef MOZ_DIAGNOSTIC_ASSERT_ENABLED
  if (!success) {
    MOZ_CRASH_UNSAFE_PRINTF("Missing icEntry for offset %d (max offset: %d)",
                            int(pcOffset),
                            int(fallbackStub(numICEntries() - 1)->pcOffset()));
  }
#endif
  MOZ_ALWAYS_TRUE(success);

  MOZ_ASSERT(mid < numICEntries());

  ICEntry& entry = icEntry(mid);
  MOZ_ASSERT(fallbackStubForICEntry(&entry)->pcOffset() == pcOffset);
  return entry;
}

ICEntry* ICScript::interpreterICEntryFromPCOffset(uint32_t pcOffset) {
  // We have to return the entry to store in BaselineFrame::interpreterICEntry
  // when resuming in the Baseline Interpreter at pcOffset. The bytecode op at
  // pcOffset does not necessarily have an ICEntry, so we want to return the
  // first ICEntry for which the following is true:
  //
  //    entry.pcOffset() >= pcOffset
  //
  // Fortunately, ComputeBinarySearchMid returns exactly this entry.

  size_t mid;
  ComputeBinarySearchMid(FallbackStubs(this), pcOffset, &mid);

  if (mid < numICEntries()) {
    ICEntry& entry = icEntry(mid);
    MOZ_ASSERT(fallbackStubForICEntry(&entry)->pcOffset() >= pcOffset);
    return &entry;
  }

  // Resuming at a pc after the last ICEntry. Just return nullptr:
  // BaselineFrame::interpreterICEntry will never be used in this case.
  return nullptr;
}

void JitScript::purgeInactiveICScripts() {
  if (!hasInliningRoot()) {
    return;
  }

  gc::AutoMarkingLock lock(owningScript_->zone(), markingLock_);

  forEachICScript([](ICScript* script) { script->purgeInactiveICScripts(); });

  inliningRoot()->purgeInactiveICScripts();
  if (inliningRoot()->numInlinedScripts() == 0) {
    inliningRoot_.reset();
    icScript()->inliningRoot_ = nullptr;
  } else {
    // If a callee script is active on the stack, the root script must be active
    // too.
    MOZ_ASSERT(icScript()->active());
  }
}

void JitScript::purgeStubs(JSScript* script) {
  MOZ_ASSERT(script->jitScript() == this);

  Zone* zone = script->zone();
  if (IsAboutToBeFinalizedUnbarriered(script)) {
    // We're sweeping and the script is dead. Don't purge optimized stubs
    // because (1) accessing CacheIRStubInfo pointers in ICStubs is invalid
    // because we may have swept them already when we started (incremental)
    // sweeping and (2) it's unnecessary because this script will be finalized
    // soon anyway.
    return;
  }

  JitSpew(JitSpew_BaselineIC, "Purging optimized stubs");

  // We can use the stub space of the outer script's JitRealm for all ICScripts
  // because we never inline cross-realm calls.
  ICStubSpace& newStubSpace = *script->realm()->jitRealm().stubSpace();

  forEachICScript(
      [&](ICScript* script) { script->purgeStubs(zone, newStubSpace); });

  notePurgedStubs();
}

void ICScript::purgeStubs(Zone* zone, ICStubSpace& newStubSpace) {
  gc::AutoMarkingLock lock(zone, markingLock());

  for (size_t i = 0; i < numICEntries(); i++) {
    ICEntry& entry = icEntry(i);
    ICFallbackStub* fallback = fallbackStub(i);

    // If this is a trial inlining call site and the callee's ICScript hasn't
    // been discarded, clone the IC chain instead of purging stubs. In this case
    // both the current ICScript and the callee's inlined ICScript must be
    // active on the stack.
    //
    // We can't purge the IC stubs in this case because it'd confuse trial
    // inlining if we try to inline again later and we already have an ICScript
    // for this call site.
    if (fallback->trialInliningState() == TrialInliningState::Inlined &&
        hasInlinedChild(fallback->pcOffset())) {
      MOZ_ASSERT(active());
#ifdef DEBUG
      // The callee script must be active. Also assert its bytecode size field
      // is valid, because this helps catch memory safety issues (bug 1871947).
      ICScript* callee = findInlinedChild(fallback->pcOffset());
      MOZ_ASSERT(callee->active());
      MOZ_ASSERT(callee->bytecodeSize() < inliningRoot()->totalBytecodeSize());
#endif

      JSRuntime* rt = zone->runtimeFromMainThread();
      ICCacheIRStub* prev = nullptr;
      ICStub* stub = entry.firstStub();
      while (stub != fallback) {
        ICCacheIRStub* clone = stub->toCacheIRStub()->clone(
            rt, newStubSpace, ICCacheIRStub::ICScriptHandling::AssertActive);
        if (prev) {
          prev->setNext(clone);
        } else {
          entry.setFirstStub(clone);
        }
        MOZ_ASSERT(stub->toCacheIRStub()->next() == clone->next());
        prev = clone;
        stub = clone->next();
      }
      continue;
    }

    MOZ_ASSERT(!hasInlinedChild(fallback->pcOffset()));

    fallback->discardStubs(zone, &entry, lock);
    fallback->state().reset();
  }
}

bool JitScript::ensureHasCachedBaselineJitData(JSContext* cx,
                                               HandleScript script) {
  if (flags_.initializedTemplateEnv) {
    return true;
  }

  MOZ_ASSERT(!templateEnv_);

  if (!script->function() ||
      !script->function()->needsFunctionEnvironmentObjects()) {
    flags_.initializedTemplateEnv = true;
    return true;
  }

  Rooted<EnvironmentObject*> templateEnv(cx);
  Rooted<JSFunction*> fun(cx, script->function());

  if (fun->needsNamedLambdaEnvironment()) {
    templateEnv = NamedLambdaObject::createTemplateObject(cx, fun);
    if (!templateEnv) {
      return false;
    }
  }

  if (fun->needsCallObject()) {
    templateEnv = CallObject::createTemplateObject(cx, script, templateEnv);
    if (!templateEnv) {
      return false;
    }
  }

  templateEnv_ = templateEnv;
  flags_.initializedTemplateEnv = true;
  return true;
}

bool JitScript::ensureHasCachedIonData(JSContext* cx, HandleScript script) {
  MOZ_ASSERT(script->jitScript() == this);

  if (usesEnvironmentChain_ != UsesEnvironmentChain::Unknown) {
    return true;
  }

  if (!ensureHasCachedBaselineJitData(cx, script)) {
    return false;
  }

  usesEnvironmentChain_ = ScriptUsesEnvironmentChain(script)
                              ? UsesEnvironmentChain::Yes
                              : UsesEnvironmentChain::No;
  return true;
}

std::pair<CallObject*, NamedLambdaObject*>
JitScript::functionEnvironmentTemplates(JSFunction* fun) const {
  EnvironmentObject* templateEnv = templateEnvironment();

  CallObject* callObjectTemplate = nullptr;
  if (fun->needsCallObject()) {
    callObjectTemplate = &templateEnv->as<CallObject>();
  }

  NamedLambdaObject* namedLambdaTemplate = nullptr;
  if (fun->needsNamedLambdaEnvironment()) {
    if (callObjectTemplate) {
      namedLambdaTemplate =
          &callObjectTemplate->enclosingEnvironment().as<NamedLambdaObject>();
    } else {
      namedLambdaTemplate = &templateEnv->as<NamedLambdaObject>();
    }
  }

  return {callObjectTemplate, namedLambdaTemplate};
}

void JitScript::setBaselineScriptImpl(JSScript* script,
                                      BaselineScript* baselineScript,
                                      ScriptState baselineState) {
  checkBaselineState();
  MOZ_ASSERT((baselineState == ScriptState::HasScript) == bool(baselineScript));

  MOZ_ASSERT(ionState_ == ScriptState::None ||
             ionState_ == ScriptState::Disabled);

  {
    gc::AutoMarkingLock lock(script->zone(), markingLock_);
    baselineScript_.set(script->zone(), baselineScript);
    baselineState_ = baselineState;
  }

  script->resetWarmUpResetCounter();
  script->updateJitCodeRaw(script->runtimeFromMainThread());
}

BaselineScript* JitScript::clearBaselineScript(JS::GCContext* gcx,
                                               JSScript* script) {
  MOZ_ASSERT(!gcx->isMarking() && !gcx->isSweeping() && !gcx->isFinalizing());

  BaselineScript* baseline = baselineScript();
  setBaselineScriptImpl(script, nullptr, ScriptState::None);
  return baseline;
}

void JitScript::clearBaselineScriptOnFinalize(JS::GCContext* gcx) {
  // No barrier is required if we are finalizing.
  MOZ_ASSERT(gcx->isFinalizing());
  baselineScript_.unbarrieredSet(nullptr);
  baselineState_ = ScriptState::None;
}

void JitScript::setIonScriptImpl(JSScript* script, IonScript* ionScript,
                                 ScriptState ionState) {
  JSRuntime* rt = script->runtimeFromMainThread();
  setIonScriptImpl(rt->gcContext(), script, ionScript, ionState);
}

void JitScript::setIonScriptImpl(JS::GCContext* gcx, JSScript* script,
                                 IonScript* ionScript, ScriptState ionState) {
  checkIonState();
  MOZ_ASSERT_IF(ionState != ScriptState::Disabled,
                !baselineScript()->hasPendingIonCompileTask());

  Zone* zone = script->zone();
  {
    gc::AutoMarkingLock lock(zone, markingLock_);
    if (hasIonScript()) {
      ionScript_.set(zone, nullptr);
    }

    ionScript_.set(zone, ionScript);
    ionState_ = ionState;
  }
  MOZ_ASSERT_IF(hasIonScript(), hasBaselineScript());
  MOZ_ASSERT_IF(hasIonScript(), ionScript_->jitScript() == this);

  script->updateJitCodeRaw(gcx->runtime());
}

IonScript* JitScript::clearIonScript(JS::GCContext* gcx, JSScript* script) {
  MOZ_ASSERT(!gcx->isMarking() && !gcx->isSweeping() && !gcx->isFinalizing());

  IonScript* ion = ionScript();
  setIonScriptImpl(gcx, script, nullptr, ScriptState::None);
  return ion;
}

void JitScript::clearIonScriptOnFinalize(JS::GCContext* gcx) {
  // No barrier is required if we are finalizing.
  MOZ_ASSERT(gcx->isFinalizing());
  ionScript_.unbarrieredSet(nullptr);
  ionState_ = ScriptState::None;
}

#ifdef JS_STRUCTURED_SPEW
static bool HasEnteredCounters(ICEntry& entry) {
  ICStub* stub = entry.firstStub();
  if (stub && !stub->isFallback()) {
    return true;
  }
  return false;
}

void jit::JitSpewBaselineICStats(JSScript* script, const char* dumpReason) {
  MOZ_ASSERT(script->hasJitScript());
  JSContext* cx = TlsContext.get();
  AutoStructuredSpewer spew(cx, SpewChannel::BaselineICStats, script);
  if (!spew) {
    return;
  }

  JitScript* jitScript = script->jitScript();
  spew->property("reason", dumpReason);
  spew->beginListProperty("entries");
  for (size_t i = 0; i < jitScript->numICEntries(); i++) {
    ICEntry& entry = jitScript->icEntry(i);
    ICFallbackStub* fallback = jitScript->fallbackStub(i);
    if (!HasEnteredCounters(entry)) {
      continue;
    }

    uint32_t pcOffset = fallback->pcOffset();
    jsbytecode* pc = script->offsetToPC(pcOffset);

    JS::LimitedColumnNumberOneOrigin column;
    unsigned int line = PCToLineNumber(script, pc, &column);

    spew->beginObject();
    spew->property("op", CodeName(JSOp(*pc)));
    spew->property("pc", pcOffset);
    spew->property("line", line);
    spew->property("column", column.oneOriginValue());

    spew->beginListProperty("counts");
    ICStub* stub = entry.firstStub();
    while (stub && !stub->isFallback()) {
      uint32_t count = stub->enteredCount();
      spew->value(count);
      stub = stub->toCacheIRStub()->next();
    }
    spew->endList();
    spew->property("fallback_count", fallback->enteredCount());
    spew->endObject();
  }
  spew->endList();
}
#endif

using StubHashMap = HashMap<ICCacheIRStub*, ICCacheIRStub*,
                            DefaultHasher<ICCacheIRStub*>, SystemAllocPolicy>;

static void MarkActiveICScriptsAndCopyStubs(
    JSContext* cx, const JitActivationIterator& activation,
    StubHashMap& alreadyClonedStubs) {
  auto isPreservingCode = [](JSScript* script) {
    return script->realm()->jitRealm().isPreservingCode();
  };

  for (OnlyJSJitFrameIter iter(activation); !iter.done(); ++iter) {
    const JSJitFrameIter& frame = iter.frame();

    if (frame.isScripted() && isPreservingCode(frame.script())) {
      continue;
    }

    switch (frame.type()) {
      case FrameType::BaselineJS:
        frame.script()->jitScript()->icScript()->setActive();
        // If the frame is using a trial-inlining ICScript, we have to preserve
        // it too.
        if (frame.baselineFrame()->icScript()->isInlined()) {
          frame.baselineFrame()->icScript()->setActive();
        }
        break;
      case FrameType::BaselineStub: {
        auto* layout = reinterpret_cast<BaselineStubFrameLayout*>(frame.fp());
        if (layout->maybeStubPtr() && !layout->maybeStubPtr()->isFallback()) {
          // The stub belongs to the caller's JitScript, so clone it into the
          // stub space for the caller's realm.
          OnlyJSJitFrameIter callerIter(iter);
          ++callerIter;
          MOZ_RELEASE_ASSERT(callerIter.frame().type() ==
                             FrameType::BaselineJS);
          JSScript* callerScript = callerIter.frame().script();
          if (!isPreservingCode(callerScript)) {
            ICCacheIRStub* stub = layout->maybeStubPtr()->toCacheIRStub();
            auto lookup = alreadyClonedStubs.lookupForAdd(stub);
            if (!lookup) {
              ICStubSpace& newStubSpace =
                  *callerScript->realm()->jitRealm().stubSpace();
              ICCacheIRStub* newStub =
                  stub->clone(cx->runtime(), newStubSpace,
                              ICCacheIRStub::ICScriptHandling::MarkActive);
              AutoEnterOOMUnsafeRegion oomUnsafe;
              if (!alreadyClonedStubs.add(lookup, stub, newStub)) {
                oomUnsafe.crash("MarkActiveICScriptsAndCopyStubs");
              }
            }
            layout->setStubPtr(lookup->value());
          }
        }
        break;
      }
      case FrameType::Exit:
        if (frame.exitFrame()->is<LazyLinkExitFrameLayout>()) {
          LazyLinkExitFrameLayout* ll =
              frame.exitFrame()->as<LazyLinkExitFrameLayout>();
          JSScript* script =
              ScriptFromCalleeToken(ll->jsFrame()->calleeToken());
          if (!isPreservingCode(script)) {
            script->jitScript()->icScript()->setActive();
          }
        }
        break;
      case FrameType::Bailout:
      case FrameType::IonJS: {
        // Keep the JitScript and BaselineScript around, since bailouts from
        // the ion jitcode need to re-enter into the Baseline code.
        frame.script()->jitScript()->icScript()->setActive();
        for (InlineFrameIterator inlineIter(cx, &frame); inlineIter.more();
             ++inlineIter) {
          inlineIter.script()->jitScript()->icScript()->setActive();
        }
        // Because we're purging ICScripts, the bailout machinery should use
        // the generic ICScript for inlined callees.
        frame.ionScript()->notePurgedICScripts();
        break;
      }
      default:;
    }
  }
}

void jit::MarkActiveICScriptsAndCopyStubs(Zone* zone) {
  if (zone->isAtomsZone()) {
    return;
  }
  StubHashMap alreadyClonedStubs;
  JSContext* cx = TlsContext.get();
  for (JitActivationIterator iter(cx); !iter.done(); ++iter) {
    if (iter->compartment()->zone() == zone) {
      MarkActiveICScriptsAndCopyStubs(cx, iter, alreadyClonedStubs);
    }
  }
}

InliningRoot* JitScript::getOrCreateInliningRoot(JSContext* cx,
                                                 JSScript* script) {
  MOZ_ASSERT(script->jitScript() == this);

  if (!inliningRoot_) {
    UniquePtr<InliningRoot> root = js::MakeUnique<InliningRoot>(cx, script);
    if (!root) {
      ReportOutOfMemory(cx);
      return nullptr;
    }
    gc::AutoMarkingLock lock(script->zone(), markingLock_);
    inliningRoot_ = std::move(root);
    icScript_.inliningRoot_ = inliningRoot_.get();
  }
  return inliningRoot_.get();
}

gc::AllocSite* ICScript::getOrCreateAllocSite(JSScript* outerScript,
                                              uint32_t pcOffset,
                                              const gc::AutoMarkingLock& lock) {
  // The script must be the outer script.
  MOZ_ASSERT(outerScript->jitScript()->icScript() == this ||
             (inliningRoot() && inliningRoot()->owningScript() == outerScript));

  // The pcOffset must be valid for this (maybe inlined) script.
  MOZ_ASSERT_IF(pcOffset != gc::AllocSite::EnvSitePCOffset,
                pcOffset < bytecodeSize());

  size_t index;
  if (mozilla::BinarySearchIf(
          allocSites_, 0, allocSites_.length(),
          [pcOffset](gc::AllocSite* site) {
            uint32_t offset = site->pcOffset();
            return pcOffset == offset ? 0 : (pcOffset < offset ? -1 : 1);
          },
          &index)) {
    gc::AllocSite* site = allocSites_[index];
    MOZ_ASSERT(site->isNormal());
    MOZ_ASSERT(site->script() == outerScript);
    MOZ_ASSERT(site->traceKind() == JS::TraceKind::Object);
    return site;
  }

  Zone* zone = outerScript->zone();
  Nursery& nursery = outerScript->runtimeFromMainThread()->gc.nursery();
  if (!nursery.canCreateAllocSite()) {
    // Don't block attaching an optimized stub, but don't process allocations
    // for this site.
    return zone->unknownAllocSite(JS::TraceKind::Object);
  }

  if (!allocSites_.reserve(allocSites_.length() + 1)) {
    return nullptr;
  }

  auto* site = allocSitesSpace_.new_<gc::AllocSite>(zone, outerScript, pcOffset,
                                                    JS::TraceKind::Object);
  if (!site) {
    return nullptr;
  }

  MOZ_ALWAYS_TRUE(allocSites_.insert(allocSites_.begin() + index, site));

#ifdef DEBUG
  static constexpr size_t MaxSitesToCheck = 16;
  size_t begin = 0;
  size_t end = allocSites_.length();
  if (end > MaxSitesToCheck) {
    begin = index > 0 ? index - 1 : 0;
    end = std::min(index + 2, end);
  }
  for (size_t i = begin + 1; i < end; i++) {
    MOZ_ASSERT(allocSites_[i - 1]->pcOffset() < allocSites_[i]->pcOffset());
  }
#endif

  nursery.noteAllocSiteCreated();

  return site;
}

void ICScript::ensureEnvAllocSite(JSScript* outerScript,
                                  const gc::AutoMarkingLock& lock) {
  if (envAllocSite_) {
    return;
  }

  // Use a dummy offset for this site.
  uint32_t pcoffset = gc::AllocSite::EnvSitePCOffset;
  gc::AllocSite* site = getOrCreateAllocSite(outerScript, pcoffset, lock);
  if (!site) {
    // Use the unknown site on failure.
    site = outerScript->zone()->unknownAllocSite(JS::TraceKind::Object);
  }

  envAllocSite_ = site;
}

bool JitScript::resetAllocSites(bool resetNurserySites,
                                bool resetPretenuredSites) {
  MOZ_ASSERT(resetNurserySites || resetPretenuredSites);

  bool anyReset = false;

  forEachICScript([&](ICScript* script) {
    for (gc::AllocSite* site : script->allocSites_) {
      if ((resetNurserySites && site->initialHeap() == gc::Heap::Default) ||
          (resetPretenuredSites && site->initialHeap() == gc::Heap::Tenured)) {
        if (site->maybeResetState()) {
          anyReset = true;
        }
      }
    }
  });

  return anyReset;
}

bool JitScript::hasPretenuredAllocSites() {
  bool found = false;
  forEachICScript([&](ICScript* script) {
    if (!found) {
      for (gc::AllocSite* site : script->allocSites_) {
        if (site->initialHeap() == gc::Heap::Tenured) {
          found = true;
        }
      }
    }
  });

  return found;
}

void JitScript::addSizeOfIncludingThis(mozilla::MallocSizeOf mallocSizeOf,
                                       size_t* data, size_t* allocSites) const {
  *data += mallocSizeOf(this);

  forEachICScript([=, this](const ICScript* script) {
    // |data| already includes the outer ICScript because it's part of the
    // JitScript.
    if (script != &icScript_) {
      *data += mallocSizeOf(script);
    }

    // |data| already includes the LifoAlloc and Vector, so use
    // sizeOfExcludingThis.
    *allocSites += script->allocSitesSpace_.sizeOfExcludingThis(mallocSizeOf);
    *allocSites += script->allocSites_.sizeOfExcludingThis(mallocSizeOf);
  });
}

JitScript* ICScript::outerJitScript() {
  MOZ_ASSERT(!isInlined());
  uint8_t* ptr = reinterpret_cast<uint8_t*>(this);
  return reinterpret_cast<JitScript*>(ptr - JitScript::offsetOfICScript());
}

gc::MarkingLock& ICScript::markingLock() {
  JitScript* jitScript = isInlined()
                             ? inliningRoot()->owningScript()->jitScript()
                             : outerJitScript();
  return jitScript->markingLock();
}

#ifdef DEBUG
// This hash is used to verify that we do not recompile after a
// TranspiledCacheIR invalidation with the exact same ICs.
//
// It should change iff an ICEntry in this ICScript (or an ICScript
// inlined into this ICScript) is modified such that we will make a
// different decision in WarpScriptOracle::maybeInlineIC. This means:
//
// 1. The hash will change if we attach a new stub.
// 2. The hash will change if the entered count of any CacheIR stub
//    other than the first changes from 0.
// 3. The hash will change if the entered count of the fallback stub
//    changes from 0.
// 4. The hash will change if the failure count of the fallback stub
//    changes from 0.
// 5. The hash will change if the set of shapes stored in ShapeListSnapshot
//    is changed by stub folding or GC (the shapes in ShapeListObject are weak
//    pointers).
HashNumber ICScript::hash(JSContext* cx) {
  HashNumber h = 0;
  for (size_t i = 0; i < numICEntries(); i++) {
    ICStub* stub = icEntry(i).firstStub();
    ICFallbackStub* fallback = fallbackStub(i);

    // Hash the address of the first stub.
    h = mozilla::AddToHash(h, stub);

    // Hash shapes snapshotted in ShapeListSnapshot for GuardMultipleShapes.
    if (!stub->isFallback() && fallback->mayHaveFoldedStub()) {
      const CacheIRStubInfo* stubInfo = stub->toCacheIRStub()->stubInfo();
      CacheIRReader reader(stubInfo);
      while (reader.more()) {
        CacheOp op = reader.readOp();
        switch (op) {
          case CacheOp::GuardMultipleShapes: {
            auto args = reader.argsForGuardMultipleShapes();
            JSObject* shapes =
                stubInfo->getStubField<StubField::Type::JSObject>(
                    stub->toCacheIRStub(), args.shapesOffset);
            auto* shapesObject = &shapes->as<ShapeListObject>();
            size_t numShapes = shapesObject->length();
            if (ShapeListSnapshot::shouldSnapshot(numShapes)) {
              for (size_t i = 0; i < numShapes; i++) {
                Shape* shape = shapesObject->getUnbarriered(i);
                h = mozilla::AddToHash(h, shape);
              }
              // Also include the GC number to handle the case where we bail
              // out, add an additional shape, remove this new shape during GC,
              // and then recompile with the current set of shapes.
              // See bug 2002447.
              h = mozilla::AddToHash(h, cx->runtime()->gc.majorGCCount());
            }
            break;
          }
          case CacheOp::GuardMultipleShapesToOffset: {
            auto args = reader.argsForGuardMultipleShapesToOffset();
            JSObject* shapes =
                stubInfo->getStubField<StubField::Type::JSObject>(
                    stub->toCacheIRStub(), args.shapesOffset);
            auto* shapesObject = &shapes->as<ShapeListWithOffsetsObject>();
            size_t numShapes = shapesObject->numShapes();
            if (ShapeListSnapshot::shouldSnapshot(numShapes)) {
              for (size_t i = 0; i < numShapes; i++) {
                Shape* shape = shapesObject->getShapeUnbarriered(i);
                h = mozilla::AddToHash(h, shape);
                h = mozilla::AddToHash(h, shapesObject->getOffset(i));
              }
              // See GuardMultipleShapes above.
              h = mozilla::AddToHash(h, cx->runtime()->gc.majorGCCount());
            }
            break;
          }
          default:
            reader.skip(CacheIROpInfos[size_t(op)].argLength);
            break;
        }
      }
    }

    // Hash whether subsequent stubs have entry count 0.
    if (!stub->isFallback()) {
      stub = stub->toCacheIRStub()->next();
      while (!stub->isFallback()) {
        h = mozilla::AddToHash(h, stub->enteredCount() == 0);
        stub = stub->toCacheIRStub()->next();
      }
    }

    // Hash whether the fallback has entry count 0 and failure count 0.
    MOZ_ASSERT(stub->isFallback());
    h = mozilla::AddToHash(h, stub->enteredCount() == 0);
    h = mozilla::AddToHash(h, stub->toFallbackStub()->state().hasFailures());
  }

  return h;
}
#endif
