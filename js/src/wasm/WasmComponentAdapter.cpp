/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

#include "wasm/WasmComponentAdapter.h"

#ifdef ENABLE_WASM_COMPONENTS

#  include "ds/OffsetsRange.h"
#  include "ds/TypedIndex.h"
#  include "js/CallAndConstruct.h"
#  include "js/friend/ErrorMessages.h"  // js::GetErrorMessage, JSMSG_*
#  include "vm/ErrorObject.h"
#  include "vm/JSFunction.h"
#  include "wasm/WasmBinary.h"
#  include "wasm/WasmBuiltinModule.h"
#  include "wasm/WasmComponentBuiltins.h"
#  include "wasm/WasmFeatures.h"
#  include "wasm/WasmGenerator.h"
#  include "wasm/WasmInstance.h"
#  include "wasm/WasmJS.h"
#  include "wasm/WasmValidate.h"

#  include "vm/JSObject-inl.h"
#  include "wasm/WasmInstance-inl.h"

using namespace js;
using namespace js::wasm;

// Every adapter module imports its WasmComponentInstanceObject as this
// immutable externref global, for builtins that need the instance.
static constexpr uint32_t SelfInstanceGlobalIndex = 0;

namespace {

// The index of a local of an adapter function.
class LocalTag;
using Local = TypedIndex<LocalTag>;

// The locals that a component value's flattened core wasm values are stored
// in, which are always consecutive.
using LocalRange = OffsetsRange<uint32_t>;
using LocalRangeVector = Vector<LocalRange, 8, SystemAllocPolicy>;

// Where the core representation of a component value is: either flattened
// into locals, or stored in memory at a pointer (held in a local) plus an
// offset.
class ValueLoc {
  LocalRange flat_;
  mozilla::Maybe<Local> pointerLocal_;
  uint32_t pointerOffset_ = 0;

 public:
  static ValueLoc flat(const LocalRange& locals) {
    ValueLoc loc;
    loc.flat_ = locals;
    return loc;
  }
  static ValueLoc memory(Local pointerLocal, uint32_t pointerOffset) {
    ValueLoc loc;
    loc.pointerLocal_.emplace(pointerLocal);
    loc.pointerOffset_ = pointerOffset;
    return loc;
  }

  bool inMemory() const { return pointerLocal_.isSome(); }
  const LocalRange& flatLocals() const {
    MOZ_ASSERT(!inMemory());
    return flat_;
  }
  Local pointerLocal() const {
    MOZ_ASSERT(inMemory());
    return *pointerLocal_;
  }
  uint32_t pointerOffset() const {
    MOZ_ASSERT(inMemory());
    return pointerOffset_;
  }

  // The location of the i32 at `index` of a value made of i32s, like a string.
  ValueLoc i32At(uint32_t index) const {
    return inMemory() ? memory(*pointerLocal_, pointerOffset_ + 4 * index)
                      : flat(LocalRange(flat_.start + index, 1));
  }
};

}  // namespace

//////////////////////////////////////////////////////////////////////////////
//
// Canonical ABI types.

static bool IsSupportedAdapterType(const ComponentType& type) {
  switch (type.kind()) {
    case ComponentTypeKind::Bool:
    case ComponentTypeKind::F32:
    case ComponentTypeKind::F64:
    case ComponentTypeKind::Char:
    case ComponentTypeKind::S8:
    case ComponentTypeKind::U8:
    case ComponentTypeKind::S16:
    case ComponentTypeKind::U16:
    case ComponentTypeKind::S32:
    case ComponentTypeKind::U32:
    case ComponentTypeKind::S64:
    case ComponentTypeKind::U64:
    case ComponentTypeKind::String:
      return true;
    default:
      return false;
  }
}

// Throw an error if the adapter isn't supported yet.
[[nodiscard]] static bool CheckSupportedAdapterFuncType(
    JSContext* cx, const ComponentFuncType& funcType,
    const FlattenedFuncType& flattenedFuncType) {
  bool supported = !flattenedFuncType.paramsInMemory &&
                   (funcType.resultType.isNothing() ||
                    IsSupportedAdapterType(*funcType.resultType));
  for (const ComponentType& type : funcType.paramTypes) {
    supported = supported && IsSupportedAdapterType(type);
  }
  if (!supported) {
    JS_ReportErrorASCII(cx, "component function type is not supported yet");
    return false;
  }
  return true;
}

// How a scalar is loaded from and stored to memory, and its flat type.
struct ScalarMemoryOps {
  Op load;
  Op store;
  uint32_t alignLog2;
  ValType flatType;
};

static ScalarMemoryOps GetScalarMemoryOps(ComponentTypeKind kind) {
  switch (kind) {
    case ComponentTypeKind::Bool:
    case ComponentTypeKind::U8:
      return {Op::I32Load8U, Op::I32Store8, 0, ValType::I32};
    case ComponentTypeKind::S8:
      return {Op::I32Load8S, Op::I32Store8, 0, ValType::I32};
    case ComponentTypeKind::U16:
      return {Op::I32Load16U, Op::I32Store16, 1, ValType::I32};
    case ComponentTypeKind::S16:
      return {Op::I32Load16S, Op::I32Store16, 1, ValType::I32};
    case ComponentTypeKind::S32:
    case ComponentTypeKind::U32:
    case ComponentTypeKind::Char:
      return {Op::I32Load, Op::I32Store, 2, ValType::I32};
    case ComponentTypeKind::S64:
    case ComponentTypeKind::U64:
      return {Op::I64Load, Op::I64Store, 3, ValType::I64};
    case ComponentTypeKind::F32:
      return {Op::F32Load, Op::F32Store, 2, ValType::F32};
    case ComponentTypeKind::F64:
      return {Op::F64Load, Op::F64Store, 3, ValType::F64};
    default:
      MOZ_CRASH("not a scalar type");
  }
}

//////////////////////////////////////////////////////////////////////////////
//
// AdapterBuilder.

namespace {

// Builds and instantiates a module whose only defined function is an adapter,
// along with the imports it needs, and emits the adapter's code.
//
// Lift/lower adapters subclass this to add their own logic. Eventually other
// component builtins will subclass this with their own logic.
//
// Any OOM from emitting an instruction or local is deferred until 'finish()'
// so that most codegen can ignore failure.
class MOZ_STACK_CLASS AdapterBuilder {
  JSContext* cx_;
  MutableModuleMetadata moduleMeta_;
  MutableCodeMetadata codeMeta_;
  Rooted<ImportValues> imports_;
  uint32_t adapterFuncIndex_ = UINT32_MAX;
  uint32_t liftCallEnteredGuestGlobal_ = UINT32_MAX;
  uint32_t numParams_ = 0;
  ValTypeVector locals_;
  Bytes code_;
  mozilla::Maybe<Encoder> encoder_;
  bool oom_ = false;
  bool tooManyLocals_ = false;

  // Whether we've started to emit the adapter function yet.
  bool startedAdapterFunc() const { return adapterFuncIndex_ != UINT32_MAX; }

  // Whether we must record when a call into the guest happens.
  bool shouldRecordEnteredGuest() const {
    return liftCallEnteredGuestGlobal_ != UINT32_MAX;
  }

  Encoder& encoder() { return *encoder_; }
  void check(bool ok) {
    if (!ok) {
      oom_ = true;
    }
  }
  void varU32(uint32_t value) { check(encoder().writeVarU32(value)); }
  void fixedU8(uint8_t value) { check(encoder().writeFixedU8(value)); }

 public:
  explicit AdapterBuilder(JSContext* cx) : cx_(cx), imports_(cx) {}

  [[nodiscard]] bool init(Handle<WasmComponentInstanceObject*> instanceObj);
  [[nodiscard]] bool addSelfInstanceGlobal(
      Handle<WasmComponentInstanceObject*> instanceObj);
  [[nodiscard]] bool addLiftCallEnteredGuestGlobal(
      Handle<WasmComponentInstanceObject*> instanceObj);

  JSContext* cx() const { return cx_; }

  // Imports a wasm function with its own type. Function imports must all be
  // added before the adapter function.
  [[nodiscard]] bool importWasmFunc(HandleFunction func, uint32_t* funcIndex);

  // Imports a function that is called like a JS function with this signature,
  // even if it is a wasm function.
  [[nodiscard]] bool importJSFunc(HandleObject func, ValTypeVector&& params,
                                  ValTypeVector&& results, uint32_t* funcIndex);

  // Imports the memory for the canonical ABI as memory 0.
  [[nodiscard]] bool importMemory(Handle<WasmMemoryObject*> memory);

  // Defines the adapter function, whose code is then emitted.
  [[nodiscard]] bool defineAdapterFunc(ValTypeVector&& params,
                                       ValTypeVector&& results);
  [[nodiscard]] bool defineAdapterFuncWithType(const TypeDef& funcType);

  // Compiles and instantiates the module, and gets its adapter function.
  [[nodiscard]] bool finish(MutableHandleFunction result);

 protected:
  using Id = BuiltinModuleFuncId;

  Local addLocal(ValType type);
  Local addExternRefLocal() { return addLocal(ValType(RefType::extern_())); }
  // Adds a local for each of `flatTypes`.
  LocalRange addLocalSpan(mozilla::Span<const ValType> flatTypes);

  void op(Op op) { check(encoder().writeOp(op)); }
  void end() { op(Op::End); }
  void localGet(Local local) {
    op(Op::LocalGet);
    varU32(local.index);
  }
  void localSet(Local local) {
    op(Op::LocalSet);
    varU32(local.index);
  }
  void localGetRange(const LocalRange& locals) {
    for (uint32_t i = locals.start; i < locals.end; i++) {
      localGet(Local(i));
    }
  }
  void globalGet(uint32_t index) {
    op(Op::GlobalGet);
    varU32(index);
  }
  void globalSet(uint32_t index) {
    op(Op::GlobalSet);
    varU32(index);
  }
  // Pushes the WasmComponentInstanceObject.
  void selfGet() { globalGet(SelfInstanceGlobalIndex); }
  // Records that the current call has entered the guest.
  void enterGuest() {
    if (!shouldRecordEnteredGuest()) {
      return;
    }
    i32Const(1);
    globalSet(liftCallEnteredGuestGlobal_);
  }
  void i32Const(int32_t value) {
    op(Op::I32Const);
    check(encoder().writeVarS32(value));
  }
  void call(uint32_t funcIndex) {
    op(Op::Call);
    varU32(funcIndex);
  }
  void callBuiltin(BuiltinModuleFuncId id) {
    check(encoder().writeOp(MozOp::CallBuiltinModuleFunc));
    varU32(uint32_t(id));
  }

  // Loads and stores from memory 0.
  void memoryAccess(Op opcode, uint32_t alignLog2, uint32_t offset) {
    this->op(opcode);
    varU32(alignLog2);
    varU32(offset);
  }

  // Begins a block with no params and zero or one result.
  void block(Op op, mozilla::Maybe<ValType> result = mozilla::Nothing());
  // Begins a try_table that branches to `depth` on any exception.
  void tryTableCatchAll(uint32_t depth,
                        mozilla::Maybe<ValType> result = mozilla::Nothing());
  void br(uint32_t depth) {
    op(Op::Br);
    varU32(depth);
  }

  // Traps for `reason`:
  //
  //   (call $ComponentTrap (i32.const reason))
  //   unreachable
  void trap(AdapterTrap reason);

  // Calls a function of the guest, trapping if it throws. `emitArgs` emits
  // the arguments:
  //
  //   block (result T)?
  //     block
  //       try_table (result T)? (catch_all 0)
  //         ;; emitArgs()
  //         call $func
  //       end
  //       br 1
  //     end
  //     (call $ComponentTrap (i32.const UncaughtException))
  //     unreachable
  //   end
  template <typename F>
  void callGuest(uint32_t funcIndex, mozilla::Maybe<ValType> result,
                 F emitArgs);

  // Gets and sets a scalar with `ops` at `loc`.
  void emitGetScalar(const ScalarMemoryOps& ops, const ValueLoc& loc);
  void emitSetScalar(const ScalarMemoryOps& ops, const ValueLoc& loc);
  // Gets and sets the i32 at `index` of a value made of i32s, like a string.
  void emitGetI32(const ValueLoc& loc, uint32_t index);
  void emitSetI32(const ValueLoc& loc, uint32_t index);

  // Traps unless `ptr` is aligned for `type` and all of `type` fits in memory.
  void emitCheckPointer(const ComponentType& type, Local ptr);
};

}  // namespace

bool AdapterBuilder::init(Handle<WasmComponentInstanceObject*> instanceObj) {
  FeatureOptions options;
  options.isBuiltinModule = true;
  SharedCompileArgs compileArgs = CompileArgs::buildAndReport(
      cx_, ScriptedCaller::selfHosted(cx_), options);
  if (!compileArgs) {
    return false;
  }

  moduleMeta_ = js_new<ModuleMetadata>();
  if (!moduleMeta_ || !moduleMeta_->init(*compileArgs)) {
    ReportOutOfMemory(cx_);
    return false;
  }
  codeMeta_ = moduleMeta_->codeMeta;

  if (!addSelfInstanceGlobal(instanceObj)) {
    return false;
  }

  return true;
}

bool AdapterBuilder::addSelfInstanceGlobal(
    Handle<WasmComponentInstanceObject*> instanceObj) {
  MOZ_RELEASE_ASSERT(codeMeta_->globals.length() == SelfInstanceGlobalIndex);
  GlobalType selfType(ValType(RefType::extern_()), /*isMutable=*/false);
  Rooted<Val> self(cx_, Val(ValType(RefType::extern_()),
                            AnyRef::fromJSObject(*instanceObj)));
  if (!moduleMeta_->addImportedGlobal(selfType, CacheableName(),
                                      CacheableName()) ||
      !imports_.get().appendGlobal(self)) {
    ReportOutOfMemory(cx_);
    return false;
  }

  return true;
}

bool AdapterBuilder::addLiftCallEnteredGuestGlobal(
    Handle<WasmComponentInstanceObject*> instanceObj) {
  Rooted<WasmGlobalObject*> enteredGuest(
      cx_, instanceObj->instance().liftCallEnteredGuestGlobal());
  liftCallEnteredGuestGlobal_ = codeMeta_->globals.length();
  if (!moduleMeta_->addImportedGlobal(
          GlobalType(ValType::I32, /*isMutable=*/true), CacheableName(),
          CacheableName()) ||
      !imports_.get().appendGlobal(enteredGuest)) {
    ReportOutOfMemory(cx_);
    return false;
  }

  return true;
}

bool AdapterBuilder::importWasmFunc(HandleFunction func, uint32_t* funcIndex) {
  MOZ_ASSERT(func->isWasm());
  MOZ_ASSERT(!startedAdapterFunc());

  // Import the function with its own type definition, so that linking it is
  // an exact type match.
  const TypeDef* typeDef = func->wasmTypeDef();
  uint32_t typeIndex =
      codeMeta_->types->length() + typeDef->recGroup().indexOf(typeDef);
  *funcIndex = codeMeta_->funcs.length();
  if (!codeMeta_->types->addRecGroup(&typeDef->recGroup()) ||
      !moduleMeta_->addImportedFuncWithType(typeIndex, CacheableName(),
                                            CacheableName()) ||
      !imports_.get().funcs.append(func)) {
    ReportOutOfMemory(cx_);
    return false;
  }
  return true;
}

bool AdapterBuilder::importJSFunc(HandleObject func, ValTypeVector&& params,
                                  ValTypeVector&& results,
                                  uint32_t* funcIndex) {
  MOZ_ASSERT(!startedAdapterFunc());

  // A wasm function would otherwise be linked directly, which checks its type.
  if (func->is<JSFunction>() && func->as<JSFunction>().isWasm()) {
    codeMeta_->funcImportsAreJS = true;
  }

  *funcIndex = codeMeta_->funcs.length();
  if (!moduleMeta_->addImportedFunc(std::move(params), std::move(results),
                                    CacheableName(), CacheableName()) ||
      !imports_.get().funcs.append(func)) {
    ReportOutOfMemory(cx_);
    return false;
  }
  return true;
}

bool AdapterBuilder::importMemory(Handle<WasmMemoryObject*> memory) {
  MOZ_ASSERT(codeMeta_->memories.empty());
  MOZ_ASSERT(memory->addressType() == AddressType::I32 && !memory->isShared());
  Limits limits(/*initial=*/0, mozilla::Nothing(), Shareable::False,
                memory->pageSize());
  if (!moduleMeta_->addImportedMemory(limits, CacheableName(),
                                      CacheableName()) ||
      !imports_.get().memories.append(memory)) {
    ReportOutOfMemory(cx_);
    return false;
  }
  return true;
}

bool AdapterBuilder::defineAdapterFuncWithType(const TypeDef& funcType) {
  MOZ_ASSERT(!startedAdapterFunc());
  MOZ_ASSERT(funcType.recGroup().numTypes() == 1);
  adapterFuncIndex_ = codeMeta_->funcs.length();
  numParams_ = funcType.funcType().args().length();
  encoder_.emplace(code_, *codeMeta_->types);
  uint32_t typeIndex = codeMeta_->types->length();
  if (!codeMeta_->types->addRecGroup(&funcType.recGroup()) ||
      !moduleMeta_->addDefinedFuncWithType(typeIndex, /*declareForRef=*/true,
                                           mozilla::Some(CacheableName()))) {
    ReportOutOfMemory(cx_);
    return false;
  }
  return true;
}

bool AdapterBuilder::defineAdapterFunc(ValTypeVector&& params,
                                       ValTypeVector&& results) {
  MOZ_ASSERT(!startedAdapterFunc());
  adapterFuncIndex_ = codeMeta_->funcs.length();
  numParams_ = params.length();
  encoder_.emplace(code_, *codeMeta_->types);
  if (!moduleMeta_->addDefinedFunc(std::move(params), std::move(results),
                                   /*declareForRef=*/true,
                                   mozilla::Some(CacheableName()))) {
    ReportOutOfMemory(cx_);
    return false;
  }
  return true;
}

bool AdapterBuilder::finish(MutableHandleFunction result) {
  MOZ_ASSERT(startedAdapterFunc());

  // TODO(wasm-cm): this should be an implementation limit enforced by
  // validation.
  if (tooManyLocals_) {
    JS_ReportErrorASCII(cx_, "too many component function params");
    return false;
  }
  Bytes body;
  Encoder bodyEncoder(body, *codeMeta_->types);
  if (oom_ || !EncodeLocalEntries(bodyEncoder, locals_) ||
      !body.appendAll(code_) || !bodyEncoder.writeOp(Op::End)) {
    ReportOutOfMemory(cx_);
    return false;
  }

  CompilerEnvironment compilerEnv(
      CompileMode::Once,
      BaselineAvailable(cx_) ? Tier::Baseline : Tier::Optimized,
      DebugEnabled::False);
  compilerEnv.computeParameters();

  if (!moduleMeta_->prepareForCompile(compilerEnv.mode())) {
    ReportOutOfMemory(cx_);
    return false;
  }

  UniqueChars error;
  ModuleGenerator mg(*codeMeta_, compilerEnv, compilerEnv.initialState(),
                     nullptr, &error, nullptr);
  SharedModule module;
  if (mg.initializeCompleteTier() &&
      mg.compileFuncDef(adapterFuncIndex_,
                        CallSite::FIRST_VALID_BYTECODE_OFFSET, body.begin(),
                        body.end()) &&
      mg.finishFuncDefs()) {
    module = mg.finishModule(BytecodeBufferOrSource(), *moduleMeta_,
                             /*maybeCompleteTier2Listener=*/nullptr);
  }
  if (!module) {
    if (error) {
      // Adapter code is always valid, so this is a bug.
      MOZ_ASSERT_UNREACHABLE("invalid adapter code");
      JS_ReportErrorASCII(cx_, "invalid component adapter: %s", error.get());
      return false;
    }
    ReportOutOfMemory(cx_);
    return false;
  }

  Rooted<WasmInstanceObject*> instanceObj(cx_);
  if (!module->instantiate(cx_, imports_.get(), nullptr, &instanceObj)) {
    return false;
  }
  return WasmInstanceObject::getExportedFunction(cx_, instanceObj,
                                                 adapterFuncIndex_, result);
}

Local AdapterBuilder::addLocal(ValType type) {
  uint32_t index = numParams_ + locals_.length();
  if (index >= MaxLocals) {
    tooManyLocals_ = true;
    return Local(0);
  }
  check(locals_.append(type));
  return Local(index);
}

LocalRange AdapterBuilder::addLocalSpan(
    mozilla::Span<const ValType> flatTypes) {
  uint32_t base = numParams_ + locals_.length();
  if (base > MaxLocals || flatTypes.size() > MaxLocals - base) {
    tooManyLocals_ = true;
    return LocalRange(0, flatTypes.size());
  }
  check(locals_.append(flatTypes.data(), flatTypes.size()));
  return LocalRange(base, flatTypes.size());
}

void AdapterBuilder::block(Op op, mozilla::Maybe<ValType> result) {
  this->op(op);
  if (result) {
    check(encoder().writeValType(*result));
  } else {
    fixedU8(uint8_t(TypeCode::BlockVoid));
  }
}

void AdapterBuilder::tryTableCatchAll(uint32_t depth,
                                      mozilla::Maybe<ValType> result) {
  block(Op::TryTable, result);
  varU32(1);
  fixedU8(0x2);
  varU32(depth);
}

void AdapterBuilder::trap(AdapterTrap reason) {
  i32Const(int32_t(reason));
  callBuiltin(Id::ComponentTrap);
  op(Op::Unreachable);
}

template <typename F>
void AdapterBuilder::callGuest(uint32_t funcIndex,
                               mozilla::Maybe<ValType> result, F emitArgs) {
  enterGuest();
  block(Op::Block, result);
  {
    block(Op::Block);
    {
      tryTableCatchAll(0, result);
      {
        emitArgs();
        call(funcIndex);
      }
      end();
      br(1);
    }
    end();
    trap(AdapterTrap::UncaughtException);
  }
  end();
}

void AdapterBuilder::emitGetScalar(const ScalarMemoryOps& ops,
                                   const ValueLoc& loc) {
  if (!loc.inMemory()) {
    localGet(Local(loc.flatLocals().start));
    return;
  }
  localGet(loc.pointerLocal());
  memoryAccess(ops.load, ops.alignLog2, loc.pointerOffset());
}

void AdapterBuilder::emitSetScalar(const ScalarMemoryOps& ops,
                                   const ValueLoc& loc) {
  if (!loc.inMemory()) {
    localSet(Local(loc.flatLocals().start));
    return;
  }
  Local value = addLocal(ops.flatType);
  localSet(value);
  localGet(loc.pointerLocal());
  localGet(value);
  memoryAccess(ops.store, ops.alignLog2, loc.pointerOffset());
}

void AdapterBuilder::emitGetI32(const ValueLoc& loc, uint32_t index) {
  emitGetScalar(GetScalarMemoryOps(ComponentTypeKind::U32), loc.i32At(index));
}

void AdapterBuilder::emitSetI32(const ValueLoc& loc, uint32_t index) {
  emitSetScalar(GetScalarMemoryOps(ComponentTypeKind::U32), loc.i32At(index));
}

void AdapterBuilder::emitCheckPointer(const ComponentType& type, Local ptr) {
  localGet(ptr);
  i32Const(int32_t(CanonElemSize(type)));
  i32Const(int32_t(CanonAlignment(type)));
  callBuiltin(Id::ComponentCheckRange);
}

//////////////////////////////////////////////////////////////////////////////
//
// LiftLowerBuilder.

namespace {

// Builds the adapter of a lifted or lowered function, which converts values
// between JS and the canonical ABI with the function's canonical options.
class MOZ_STACK_CLASS LiftLowerBuilder : public AdapterBuilder {
  ComponentStringEncoding stringEncoding_ = ComponentStringEncoding::UTF8;
  // The realloc function, or UINT32_MAX if there is none.
  uint32_t realloc_ = UINT32_MAX;

 public:
  explicit LiftLowerBuilder(JSContext* cx) : AdapterBuilder(cx) {}

  // Imports the memory and functions of the canonical options, and sets up
  // `postReturnFuncIndex` with its function index if it is present.
  [[nodiscard]] bool importCanonOpts(
      const ComponentCanonOptValues& opts,
      mozilla::Maybe<uint32_t>* postReturnFuncIndex);

  // Emits the body of the adapter for a lifted function, which calls
  // `calleeIndex`.
  [[nodiscard]] bool emitLiftAdapter(
      const ComponentLiftedFuncDesc& liftedFunc, uint32_t calleeIndex,
      mozilla::Maybe<uint32_t> postReturnFuncIndex);

  // Emits the body of the adapter for a lowered function, which calls
  // `hostIndex`.
  [[nodiscard]] bool emitLowerAdapter(
      const ComponentFuncType& funcType,
      const ComponentLoweredFuncDesc& loweredFunc, uint32_t hostIndex);

 private:
  // Emits ToComponentValue for the JS value in `jsValue`, storing the
  // component value to `loc`.
  void emitToComponentValue(const ComponentType& type, Local jsValue,
                            const ValueLoc& loc);
  // Emits ToJSValue for the component value at `loc`, leaving the JS value on
  // the stack.
  void emitToJSValue(const ComponentType& type, const ValueLoc& loc);

  // Emits the canonical ABI's lift_flat_signed or lift_flat_unsigned for an
  // integer narrower than 32 bits, which keeps only the bits of its width.
  void emitWrapInteger(ComponentTypeKind kind);

  // Calls realloc, with `emitOld` emitting its first two arguments, and stores
  // the result in `ptr`. This is written `(realloc ...)` in comments:
  //
  //   (local.set $ptr (call $realloc old-ptr old-size (i32.const alignment)
  //                                  (local.get $newSize)))
  template <typename F>
  void emitRealloc(F emitOld, int32_t alignment, Local newSize, Local ptr);

  void emitToComponentValueString(Local jsValue, const ValueLoc& loc);
  void emitToJSValueString(const ValueLoc& loc);
};

}  // namespace

bool LiftLowerBuilder::importCanonOpts(
    const ComponentCanonOptValues& opts,
    mozilla::Maybe<uint32_t>* postReturnFuncIndex) {
  stringEncoding_ = opts.stringEncoding;
  postReturnFuncIndex->reset();
  if ((opts.memory && !importMemory(opts.memory)) ||
      (opts.realloc && !importWasmFunc(opts.realloc, &realloc_))) {
    return false;
  }
  if (opts.postReturn) {
    uint32_t index;
    if (!importWasmFunc(opts.postReturn, &index)) {
      return false;
    }
    *postReturnFuncIndex = mozilla::Some(index);
  }
  return true;
}

// The adapter for a lifted function takes one externref for each parameter
// and returns an externref if the function has a result:
//
//   (func (param externref)* (result externref)?
//     ;; ToComponentValue for each parameter, into flat locals
//     (global.set $enteredGuest (i32.const 1))
//     ;; callGuest
//     (local.set $result (call $callee (local.get flat-param)*))
//     ;; with a result pointer
//     (call $ComponentCheckRange $result (i32.const size) (i32.const align))
//     ;; ToJSValue for the result, from $result or the memory it points to
//     (local.set $jsResult ...)
//     ;; callGuest, if there is a post-return
//     (call $post-return $result)
//     (local.get $jsResult)
//   )
bool LiftLowerBuilder::emitLiftAdapter(
    const ComponentLiftedFuncDesc& liftedFunc, uint32_t calleeIndex,
    mozilla::Maybe<uint32_t> postReturnFuncIndex) {
  // Get the component function type we're lifting to JS.
  const ComponentFuncType& funcType = liftedFunc.funcTypeDef().asFunc();
  mozilla::Span<const ComponentType> componentParams = funcType.paramTypes;

  // The lifted function has a core flattened type.
  const FlattenedFuncType& flattenedFuncType =
      liftedFunc.coreFlattenedFuncType();
  const FuncType& coreFuncType = flattenedFuncType.coreFuncTypeDef->funcType();
  mozilla::Span<const ValType> coreParams = coreFuncType.args();

  // Add locals for all the flattened core params, and convert each JS param
  // into the range of core params it is represented by.
  LocalRange coreArgs = addLocalSpan(coreParams);
  for (uint32_t componentParamIndex = 0;
       componentParamIndex < componentParams.Length(); componentParamIndex++) {
    ValTypeRange coreParamRange =
        flattenedFuncType.paramsToFlatParams[componentParamIndex];
    emitToComponentValue(
        componentParams[componentParamIndex], Local(componentParamIndex),
        ValueLoc::flat(LocalRange(coreArgs.start + coreParamRange.start,
                                  coreParamRange.size())));
  }

  // Results with more than one flat value are returned through a pointer.
  bool useRetPtr = flattenedFuncType.resultsInMemory;
  mozilla::Maybe<ValType> calleeResultType;
  Local calleeResult;
  if (!coreFuncType.results().empty()) {
    calleeResultType.emplace(coreFuncType.result(0));
    calleeResult = addLocal(*calleeResultType);
  }

  callGuest(calleeIndex, calleeResultType, [&]() { localGetRange(coreArgs); });
  if (calleeResultType) {
    localSet(calleeResult);
  }

  Local jsResult;
  if (funcType.resultType) {
    ValueLoc loc = useRetPtr
                       ? ValueLoc::memory(calleeResult, 0)
                       : ValueLoc::flat(LocalRange(calleeResult.index, 1));
    jsResult = addExternRefLocal();
    if (useRetPtr) {
      emitCheckPointer(*funcType.resultType, calleeResult);
    }
    emitToJSValue(*funcType.resultType, loc);
    localSet(jsResult);
  }

  if (postReturnFuncIndex) {
    callGuest(*postReturnFuncIndex, mozilla::Nothing(), [&]() {
      if (calleeResultType) {
        localGet(calleeResult);
      }
    });
  }
  if (funcType.resultType) {
    localGet(jsResult);
  }
  return true;
}

// The adapter for a lowered function has the flattened core function type and
// calls the host function with one externref for each parameter:
//
//   (func (param flat-param)* (param $retptr i32)? (result flat-result)?
//     ;; ToJSValue for each parameter, into externref locals
//     block
//       try_table (result flat-result)? (catch_all 0)
//         (local.get js-param)*
//         call $host
//         ;; ToComponentValue for the result, if any, into a flat local or
//         ;; to $retptr
//       end
//       return
//     end
//     ;; the host function or the result conversion threw
//     (call $ComponentTrap (i32.const ImportException))
//     unreachable
//   )
bool LiftLowerBuilder::emitLowerAdapter(
    const ComponentFuncType& funcType,
    const ComponentLoweredFuncDesc& loweredFunc, uint32_t hostIndex) {
  // Get the core flattened function type this lowered component func has.
  const FlattenedFuncType& flattenedFuncType =
      loweredFunc.coreFlattenedFuncType;
  const FuncType& coreFuncType = flattenedFuncType.coreFuncTypeDef->funcType();

  // We need to convert the core params into JS params to call the lowered
  // function. There is one JS param per original component function param.
  Vector<Local, 8, SystemAllocPolicy> jsParams;
  if (!jsParams.reserve(funcType.paramTypes.length())) {
    return false;
  }

  // For each component param, lift the core params that it is represented by
  // into JS values to call the lowered JS func with.
  uint32_t nextCoreParam = 0;
  for (uint32_t componentParamIndex = 0;
       componentParamIndex < funcType.paramTypes.length();
       componentParamIndex++) {
    const ComponentType& componentParamType =
        funcType.paramTypes[componentParamIndex];

    // This component param is physically stored in a range of flat core params.
    ValTypeRange coreParamRange =
        flattenedFuncType.paramsToFlatParams[componentParamIndex];
    LocalRange flat(nextCoreParam, coreParamRange.size());
    nextCoreParam += coreParamRange.size();

    // Convert the core flat params into a JS value and store in a local.
    Local jsParam = addExternRefLocal();
    jsParams.infallibleAppend(jsParam);
    emitToJSValue(componentParamType, ValueLoc::flat(flat));
    localSet(jsParam);
  }

  // Results with more than one flat value are stored to a pointer that is
  // passed as the last parameter.
  bool useRetPtr = flattenedFuncType.resultsInMemory;
  MOZ_ASSERT_IF(useRetPtr, coreFuncType.args().length() == nextCoreParam + 1);
  Local retPtr(nextCoreParam);

  // Eagerly allocate an externref to hold the result of the lowered JS func.
  mozilla::Maybe<ValType> flatResultType;
  if (!coreFuncType.results().empty()) {
    flatResultType.emplace(coreFuncType.result(0));
  }
  Local jsResult;
  Local flatResult;
  if (funcType.resultType) {
    jsResult = addExternRefLocal();
  }
  if (flatResultType) {
    flatResult = addLocal(*flatResultType);
  }

  block(Op::Block);
  {
    tryTableCatchAll(0, flatResultType);
    {
      for (Local jsParam : jsParams) {
        localGet(jsParam);
      }
      call(hostIndex);
      if (funcType.resultType) {
        ValueLoc loc = useRetPtr
                           ? ValueLoc::memory(retPtr, 0)
                           : ValueLoc::flat(LocalRange(flatResult.index, 1));
        localSet(jsResult);
        if (useRetPtr) {
          emitCheckPointer(*funcType.resultType, retPtr);
        }
        emitToComponentValue(*funcType.resultType, jsResult, loc);
      }
      if (flatResultType) {
        localGet(flatResult);
      }
    }
    end();
    op(Op::Return);
  }
  end();
  trap(AdapterTrap::ImportException);
  return true;
}

void LiftLowerBuilder::emitWrapInteger(ComponentTypeKind kind) {
  switch (kind) {
    case ComponentTypeKind::S8:
      op(Op::I32Extend8S);
      break;
    case ComponentTypeKind::U8:
      i32Const(0xff);
      op(Op::I32And);
      break;
    case ComponentTypeKind::S16:
      op(Op::I32Extend16S);
      break;
    case ComponentTypeKind::U16:
      i32Const(0xffff);
      op(Op::I32And);
      break;
    default:
      MOZ_ASSERT(kind == ComponentTypeKind::S32 ||
                 kind == ComponentTypeKind::U32);
      break;
  }
}

void LiftLowerBuilder::emitToComponentValue(const ComponentType& type,
                                            Local jsValue,
                                            const ValueLoc& loc) {
  ComponentTypeKind kind = type.kind();
  switch (kind) {
    case ComponentTypeKind::Bool:
      localGet(jsValue);
      callBuiltin(Id::ComponentJSValueToBool);
      emitSetScalar(GetScalarMemoryOps(kind), loc);
      return;
    case ComponentTypeKind::S64:
    case ComponentTypeKind::U64:
      localGet(jsValue);
      callBuiltin(Id::ComponentJSValueToInt64);
      emitSetScalar(GetScalarMemoryOps(kind), loc);
      return;
    case ComponentTypeKind::F32:
    case ComponentTypeKind::F64:
      localGet(jsValue);
      callBuiltin(Id::ComponentJSValueToFloat);
      if (kind == ComponentTypeKind::F32) {
        op(Op::F32DemoteF64);
      }
      emitSetScalar(GetScalarMemoryOps(kind), loc);
      return;
    case ComponentTypeKind::Char:
      localGet(jsValue);
      callBuiltin(Id::ComponentJSValueToChar);
      emitSetScalar(GetScalarMemoryOps(kind), loc);
      return;
    case ComponentTypeKind::String:
      emitToComponentValueString(jsValue, loc);
      return;
    case ComponentTypeKind::S8:
    case ComponentTypeKind::U8:
    case ComponentTypeKind::S16:
    case ComponentTypeKind::U16:
    case ComponentTypeKind::S32:
    case ComponentTypeKind::U32:
      localGet(jsValue);
      callBuiltin(Id::ComponentJSValueToInt32);
      emitWrapInteger(kind);
      emitSetScalar(GetScalarMemoryOps(kind), loc);
      return;
    default:
      MOZ_CRASH("unexpected component type");
  }
}

void LiftLowerBuilder::emitToJSValue(const ComponentType& type,
                                     const ValueLoc& loc) {
  ComponentTypeKind kind = type.kind();
  switch (kind) {
    case ComponentTypeKind::Bool:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      callBuiltin(Id::ComponentBoolToJSValue);
      return;
    case ComponentTypeKind::S64:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      callBuiltin(Id::ComponentS64ToJSValue);
      return;
    case ComponentTypeKind::U64:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      callBuiltin(Id::ComponentU64ToJSValue);
      return;
    case ComponentTypeKind::U32:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      callBuiltin(Id::ComponentU32ToJSValue);
      return;
    case ComponentTypeKind::F32:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      op(Op::F64PromoteF32);
      callBuiltin(Id::ComponentFloatToJSValue);
      return;
    case ComponentTypeKind::F64:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      callBuiltin(Id::ComponentFloatToJSValue);
      return;
    case ComponentTypeKind::Char:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      callBuiltin(Id::ComponentCharToJSValue);
      return;
    case ComponentTypeKind::String:
      emitToJSValueString(loc);
      return;
    case ComponentTypeKind::S8:
    case ComponentTypeKind::U8:
    case ComponentTypeKind::S16:
    case ComponentTypeKind::U16:
    case ComponentTypeKind::S32:
      emitGetScalar(GetScalarMemoryOps(kind), loc);
      emitWrapInteger(kind);
      callBuiltin(Id::ComponentS32ToJSValue);
      return;
    default:
      MOZ_CRASH("unexpected component type");
  }
}

template <typename F>
void LiftLowerBuilder::emitRealloc(F emitOld, int32_t alignment, Local newSize,
                                   Local ptr) {
  MOZ_ASSERT(realloc_ != UINT32_MAX);
  callGuest(realloc_, mozilla::Some(ValType::I32), [&]() {
    emitOld();
    i32Const(alignment);
    localGet(newSize);
  });
  localSet(ptr);
}

//////////////////////////////////////////////////////////////////////////////
//
// Strings.

// ToComponentValue for a string, with the canonical ABI's store_string. JS
// strings are stored as if their encoding is UTF-16:
//
//   (local.set $str (call $ComponentJSValueToJSString (local.get $jsValue)))
//   (local.set $length (call $ComponentJSStringLength $str))
//
//   ;; utf8
//   (local.set $ptr (realloc 0 0 1 $length))
//   (if (i32.ne (call $ComponentStoreStringWhileASCII $str $ptr $length)
//   $length)
//     (local.set $worstCase (i32.mul $length (i32.const 3)))
//     (local.set $ptr (realloc $ptr $length 1 $worstCase))
//     (local.set $byteLength (call $ComponentStoreStringUTF8 $str $ptr
//     $worstCase)) (if (i32.gt_u $worstCase $byteLength)
//       (local.set $ptr (realloc $ptr $worstCase 1 $byteLength))
//       (call $ComponentCheckRange $ptr $byteLength (i32.const 1)))
//     (local.set $length $byteLength))
//
//   ;; utf16
//   (local.set $byteLength (i32.shl $length (i32.const 1)))
//   (local.set $ptr (realloc 0 0 2 $byteLength))
//   (call $ComponentStoreStringUTF16 $str $ptr $length)
//
//   ;; latin1+utf16
//   (local.set $ptr (realloc 0 0 2 $length))
//   (local.set $latin1Length (call $ComponentStoreStringWhileLatin1 $str $ptr
//   $length)) (if (i32.ne $latin1Length $length)
//     (local.set $byteLength (i32.shl $length (i32.const 1)))
//     (local.set $ptr (realloc $ptr $length 2 $byteLength))
//     (call $ComponentStoreStringInflateLatin1ToUTF16 $str $ptr $latin1Length)
//     (local.set $length (i32.or $length (i32.const UTF16Tag))))
//
//   ;; store $ptr and $length to `loc`
void LiftLowerBuilder::emitToComponentValueString(Local jsValue,
                                                  const ValueLoc& loc) {
  Local str = addExternRefLocal();
  Local length = addLocal(ValType::I32);
  Local ptr = addLocal(ValType::I32);
  Local byteLength = addLocal(ValType::I32);

  // str = ToString(jsValue);
  localGet(jsValue);
  callBuiltin(Id::ComponentJSValueToJSString);
  localSet(str);

  // length = str.length;
  localGet(str);
  callBuiltin(Id::ComponentJSStringLength);
  localSet(length);

  // Transcode from (str, length) to linear memory in the requested encoding.
  //
  // This roughly follows the canonical ABI `store_string` algorithm and leaves
  // the (`begin, `tagged_code_units`) values in the (`ptr`, `length`) locals.
  switch (stringEncoding_) {
    case ComponentStringEncoding::UTF8: {
      // Optimistically allocate one byte per code unit, and if the string
      // turns out not to be ASCII, grow to the worst case and then shrink.
      Local asciiLength = addLocal(ValType::I32);
      emitRealloc(
          [&]() {
            i32Const(0);
            i32Const(0);
          },
          1, length, ptr);
      localGet(str);
      localGet(ptr);
      localGet(length);
      callBuiltin(Id::ComponentStoreStringWhileASCII);
      localSet(asciiLength);
      localGet(asciiLength);
      localGet(length);
      op(Op::I32Ne);
      block(Op::If);
      {
        Local worstCase = addLocal(ValType::I32);
        localGet(length);
        i32Const(3);
        op(Op::I32Mul);
        localSet(worstCase);
        ;
        emitRealloc(
            [&]() {
              localGet(ptr);
              localGet(length);
            },
            1, worstCase, ptr);
        localGet(str);
        localGet(ptr);
        localGet(worstCase);
        callBuiltin(Id::ComponentStoreStringUTF8);
        localSet(byteLength);
        localGet(worstCase);
        localGet(byteLength);
        op(Op::I32GtU);
        block(Op::If);
        {
          emitRealloc(
              [&]() {
                localGet(ptr);
                localGet(worstCase);
              },
              1, byteLength, ptr);
          localGet(ptr);
          localGet(byteLength);
          i32Const(1);
          callBuiltin(Id::ComponentCheckRange);
        }
        end();
        localGet(byteLength);
        localSet(length);
      }
      end();
      break;
    }
    case ComponentStringEncoding::UTF16:
      localGet(length);
      i32Const(1);
      op(Op::I32Shl);
      localSet(byteLength);
      emitRealloc(
          [&]() {
            i32Const(0);
            i32Const(0);
          },
          2, byteLength, ptr);
      localGet(str);
      localGet(ptr);
      localGet(length);
      callBuiltin(Id::ComponentStoreStringUTF16);
      break;
    case ComponentStringEncoding::Latin1PlusUTF16: {
      // This is store_string_to_latin1_or_utf16. Because the source is UTF-16,
      // storing it as UTF-16 takes exactly two bytes per code unit, and so
      // neither of the reallocs that shrink the allocation happen.
      Local latin1Length = addLocal(ValType::I32);
      emitRealloc(
          [&]() {
            i32Const(0);
            i32Const(0);
          },
          2, length, ptr);
      localGet(str);
      localGet(ptr);
      localGet(length);
      callBuiltin(Id::ComponentStoreStringWhileLatin1);
      localSet(latin1Length);
      localGet(latin1Length);
      localGet(length);
      op(Op::I32Ne);
      block(Op::If);
      {
        localGet(length);
        i32Const(1);
        op(Op::I32Shl);
        localSet(byteLength);
        emitRealloc(
            [&]() {
              localGet(ptr);
              localGet(length);
            },
            2, byteLength, ptr);
        localGet(str);
        localGet(ptr);
        localGet(latin1Length);
        callBuiltin(Id::ComponentStoreStringInflateLatin1ToUTF16);
        localGet(length);
        i32Const(int32_t(UTF16Tag));
        op(Op::I32Or);
        localSet(length);
      }
      end();
      break;
    }
  }

  // Finish by writing the `(ptr, length)` to `loc`.
  localGet(ptr);
  emitSetI32(loc, 0);
  localGet(length);
  emitSetI32(loc, 1);
}

// ToJSValue for a string, with the canonical ABI's load_string:
//
//   (call $ComponentStringToJSString ptr tagged-length (i32.const encoding))
void LiftLowerBuilder::emitToJSValueString(const ValueLoc& loc) {
  emitGetI32(loc, 0);
  emitGetI32(loc, 1);
  i32Const(int32_t(stringEncoding_));
  callBuiltin(Id::ComponentStringToJSString);
}

//////////////////////////////////////////////////////////////////////////////
//
// Lifted and lowered functions.

enum LiftedFunctionSlots {
  LiftedFunctionSlot_Adapter,
  LiftedFunctionSlot_Instance,
  LiftedFunctionSlot_NumParams,
};

static bool IsPendingTrap(JSContext* cx) {
  RootedValue exn(cx);
  if (!cx->isExceptionPending() || !cx->getPendingException(&exn)) {
    return false;
  }
  return exn.isObject() && exn.toObject().is<ErrorObject>() &&
         exn.toObject().as<ErrorObject>().fromWasmTrap();
}

// The JS-API's "invoke a component function".
//
// TODO(wasm-cm): The logic here could be folded into the generated lift
// adapter function. This would speed up calls from JS into a component by
// avoiding having to bounce through the interpreter.
//
// There are two blockers:
//   1. Lifted functions must be treated as JS functions (not core wasm
//      functions) in JS. They should not be subclasses of WebAssembly.Function
//      or generate type mismatches when imported into core wasm with the wrong
//      type. We need some way of getting an exported wasm function while
//      avoiding those things.
//   2. We need to catch all exceptions and traps that happen in the function
//      and convert them into a lockdown state. `try_table` is not sufficient
//      for this because it doesn't handle OOMs, uncatchable exceptions, or
//      wasm traps. We either need to teach the unwinder to lockdown component
//      instances when an exception escapes it, or to add a new exception
//      mechanism that can catch anything.
static bool LiftedFunction(JSContext* cx, unsigned argc, Value* vp) {
  CallArgs args = CallArgsFromVp(argc, vp);
  JSFunction& callee = args.callee().as<JSFunction>();

  uint32_t numParams =
      callee.getExtendedSlot(LiftedFunctionSlot_NumParams).toInt32();

  ComponentInstance& instance =
      callee.getExtendedSlot(LiftedFunctionSlot_Instance)
          .toObject()
          .as<WasmComponentInstanceObject>()
          .instance();
  if (instance.trapped()) {
    ReportTrapError(cx, JSMSG_WASM_COMPONENT_TRAPPED);
    return false;
  }

  RootedValue adapter(cx, callee.getExtendedSlot(LiftedFunctionSlot_Adapter));
  InvokeArgs adapterArgs(cx);
  if (!adapterArgs.init(cx, numParams)) {
    return false;
  }
  for (uint32_t i = 0; i < numParams; i++) {
    adapterArgs[i].set(args.get(i));
  }

  // If the call fails after control flow enters the component, the instance
  // must be locked down, regardless of whether or not a trap occurred. (e.g.
  // JS -> component value conversion could fail after `realloc` has been
  // called, leaving the component in an inconsistent state.)
  //
  // It is possible for lifted function calls to be nested, so the previous
  // state must be saved and restored.
  bool outerEnteredGuest = instance.liftCallEnteredGuest();
  instance.setLiftCallEnteredGuest(false);
  auto restoreEnteredGuest = mozilla::MakeScopeExit(
      [&] { instance.setLiftCallEnteredGuest(outerEnteredGuest); });

  // Call the real lifted function adapter, catching all errors including traps
  // here.
  if (Call(cx, adapter, UndefinedHandleValue, adapterArgs, args.rval())) {
    return true;
  }

  // Traps or any exception after the lift entered the guest result in lockdown
  // state.
  if (IsPendingTrap(cx) || instance.liftCallEnteredGuest()) {
    instance.setTrapped();
  }

  return false;
}

bool wasm::CreateLiftedFunction(
    JSContext* cx, Handle<WasmComponentInstanceObject*> instanceObj,
    const ComponentLiftedFuncDesc& liftedFunc, HandleFunction callee,
    const ComponentCanonOptValues& opts, Handle<JSAtom*> name,
    MutableHandleFunction result) {
  const ComponentFuncType& funcType = liftedFunc.funcTypeDef().asFunc();
  if (!CheckSupportedAdapterFuncType(cx, funcType,
                                     liftedFunc.coreFlattenedFuncType())) {
    return false;
  }

  ValTypeVector params, results;
  if (!params.appendN(ValType(RefType::extern_()),
                      funcType.paramTypes.length()) ||
      (funcType.resultType && !results.append(ValType(RefType::extern_())))) {
    ReportOutOfMemory(cx);
    return false;
  }

  RootedFunction adapter(cx);
  LiftLowerBuilder b(cx);
  uint32_t calleeIndex;
  mozilla::Maybe<uint32_t> postReturnFuncIndex;
  if (!b.init(instanceObj) || !b.addLiftCallEnteredGuestGlobal(instanceObj) ||
      !b.importWasmFunc(callee, &calleeIndex) ||
      !b.importCanonOpts(opts, &postReturnFuncIndex) ||
      !b.defineAdapterFunc(std::move(params), std::move(results)) ||
      !b.emitLiftAdapter(liftedFunc, calleeIndex, postReturnFuncIndex) ||
      !b.finish(&adapter)) {
    ReportOutOfMemory(cx);
    return false;
  }

  // Wrap the adapter function in a JSNative `LiftedFunction`. See the function
  // for details on why we can't just use the adapter function yet.
  uint32_t numParams = funcType.paramTypes.length();
  result.set(NewNativeFunction(cx, LiftedFunction, numParams, name,
                               gc::AllocKind::FUNCTION_EXTENDED));
  if (!result) {
    return false;
  }
  result->initExtendedSlot(LiftedFunctionSlot_Adapter, ObjectValue(*adapter));
  result->initExtendedSlot(LiftedFunctionSlot_Instance,
                           ObjectValue(*instanceObj));
  result->initExtendedSlot(LiftedFunctionSlot_NumParams,
                           Int32Value(int32_t(numParams)));
  return true;
}

bool wasm::CreateLoweredFunction(
    JSContext* cx, Handle<WasmComponentInstanceObject*> instanceObj,
    const ComponentFuncType& funcType,
    const ComponentLoweredFuncDesc& loweredFunc, HandleObject hostCallable,
    const ComponentCanonOptValues& opts, MutableHandleFunction result) {
  if (!CheckSupportedAdapterFuncType(cx, funcType,
                                     loweredFunc.coreFlattenedFuncType)) {
    return false;
  }

  ValTypeVector hostParams, hostResults;
  if (!hostParams.appendN(ValType(RefType::extern_()),
                          funcType.paramTypes.length()) ||
      (funcType.resultType &&
       !hostResults.append(ValType(RefType::extern_())))) {
    ReportOutOfMemory(cx);
    return false;
  }

  LiftLowerBuilder b(cx);
  uint32_t hostIndex;
  mozilla::Maybe<uint32_t> postReturnFuncIndex;
  if (!b.init(instanceObj) ||
      !b.importJSFunc(hostCallable, std::move(hostParams),
                      std::move(hostResults), &hostIndex) ||
      !b.importCanonOpts(opts, &postReturnFuncIndex) ||
      !b.defineAdapterFuncWithType(
          *loweredFunc.coreFlattenedFuncType.coreFuncTypeDef) ||
      !b.emitLowerAdapter(funcType, loweredFunc, hostIndex) ||
      !b.finish(result)) {
    ReportOutOfMemory(cx);
    return false;
  }
  MOZ_ASSERT(!postReturnFuncIndex);
  return true;
}

#endif  // ENABLE_WASM_COMPONENTS
