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

// Every adapter module imports its WasmComponentInstanceObject as this global.
static constexpr uint32_t SelfInstanceGlobalIndex = 0;

namespace {

// The index of a local of an adapter function.
class LocalTag;
using Local = TypedIndex<LocalTag>;

// The locals that a component value's flattened core wasm values are stored
// in, which are always consecutive.
using LocalRange = OffsetsRange<uint32_t>;
using LocalRangeVector = Vector<LocalRange, 8, SystemAllocPolicy>;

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
                   !flattenedFuncType.resultsInMemory &&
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
  uint32_t numParams_ = 0;
  ValTypeVector locals_;
  Bytes code_;
  mozilla::Maybe<Encoder> encoder_;
  bool oom_ = false;
  bool tooManyLocals_ = false;

  // Whether we've started to emit the adapter function yet.
  bool startedAdapterFunc() const { return adapterFuncIndex_ != UINT32_MAX; }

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

  JSContext* cx() const { return cx_; }

  // Imports a wasm function with its own type. Function imports must all be
  // added before the adapter function.
  [[nodiscard]] bool importWasmFunc(HandleFunction func, uint32_t* funcIndex);

  // Imports a function that is called like a JS function with this signature,
  // even if it is a wasm function.
  [[nodiscard]] bool importJSFunc(HandleObject func, ValTypeVector&& params,
                                  ValTypeVector&& results, uint32_t* funcIndex);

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
  // Pushes the WasmComponentInstanceObject.
  void selfGet() { globalGet(SelfInstanceGlobalIndex); }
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

  // Begins a block with no params and zero or one result.
  void block(Op op, mozilla::Maybe<ValType> result = mozilla::Nothing());
  // Begins a try_table that branches to `depth` on any exception.
  void tryTableCatchAll(uint32_t depth,
                        mozilla::Maybe<ValType> result = mozilla::Nothing());

  // Traps for `reason`:
  //
  //   (call $ComponentTrap (i32.const reason))
  //   unreachable
  void trap(AdapterTrap reason);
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
  MOZ_ASSERT(codeMeta_->globals.length() == SelfInstanceGlobalIndex);
  GlobalType selfType(ValType(RefType::extern_()), /*isMutable=*/false);
  Rooted<Val> self(cx_, Val(ValType(RefType::extern_()),
                            AnyRef::fromJSObject(*instanceObj)));
  if (!codeMeta_->globals.append(GlobalDesc(selfType, /*importIndex=*/0)) ||
      !moduleMeta_->imports.emplaceBack(CacheableName(), CacheableName(),
                                        DefinitionKind::Global) ||
      !imports_.get().globalValues.append(self.get())) {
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

//////////////////////////////////////////////////////////////////////////////
//
// LiftLowerBuilder.

namespace {

// Builds the adapter of a lifted or lowered function, which converts values
// between JS and the canonical ABI.
class MOZ_STACK_CLASS LiftLowerBuilder : public AdapterBuilder {
 public:
  explicit LiftLowerBuilder(JSContext* cx) : AdapterBuilder(cx) {}

  // Emits the body of the adapter for a lifted function, which calls
  // `calleeIndex`.
  [[nodiscard]] bool emitLiftAdapter(const ComponentLiftedFuncDesc& liftedFunc,
                                     uint32_t calleeIndex);

  // Emits the body of the adapter for a lowered function, which calls
  // `hostIndex`.
  [[nodiscard]] bool emitLowerAdapter(
      const ComponentFuncType& funcType,
      const ComponentLoweredFuncDesc& loweredFunc, uint32_t hostIndex);

 private:
  // Emits ToComponentValue for the JS value in `jsValue`, storing the flattened
  // component value to `dest`.
  void emitToComponentValue(const ComponentType& type, Local jsValue,
                            const LocalRange& dest);
  // Emits ToJSValue for the flattened component value in `src`, leaving the JS
  // value on the stack.
  void emitToJSValue(const ComponentType& type, const LocalRange& src);

  // Emits the canonical ABI's lift_flat_signed or lift_flat_unsigned for an
  // integer narrower than 32 bits, which keeps only the bits of its width.
  void emitWrapInteger(ComponentTypeKind kind);
};

}  // namespace

// The adapter for a lifted function takes one externref for each parameter
// and returns an externref if the function has a result:
//
//   (func (param externref)* (result externref)?
//     ;; ToComponentValue for each parameter, into a local per flattened param
//     ;; for the inner core wasm callee.
//     block
//       try_table (result flat-result)? (catch_all 0)
//         (local.get flat-param)*
//         call $callee
//       end
//       ;; ToJSValue for the result, if any
//       return
//     end
//     ;; the callee threw
//     (call $ComponentTrap (i32.const UncaughtException))
//     unreachable
//   )
bool LiftLowerBuilder::emitLiftAdapter(
    const ComponentLiftedFuncDesc& liftedFunc, uint32_t calleeIndex) {
  // Get the component function type we're lifting to JS.
  const ComponentFuncType& funcType = liftedFunc.funcTypeDef().asFunc();
  mozilla::Span<const ComponentType> componentParams = funcType.paramTypes;

  // The lifted function has a core flattened type.
  const FlattenedFuncType& flattenedFuncType =
      liftedFunc.coreFlattenedFuncType();
  const FuncType& coreFuncType = flattenedFuncType.coreFuncTypeDef->funcType();
  mozilla::Span<const ValType> coreParams = coreFuncType.args();

  // Each original component param can turn into several flattened core params.
  LocalRangeVector coreParamsForComponentParam;
  if (!coreParamsForComponentParam.reserve(componentParams.Length())) {
    return false;
  }

  // Iterate over each component param to add locals for the flattened core
  // values, and to convert from the JS param to the core flat locals.
  for (uint32_t componentParamIndex = 0;
       componentParamIndex < componentParams.Length(); componentParamIndex++) {
    const ComponentType& componentParamType =
        funcType.paramTypes[componentParamIndex];
    ValTypeRange coreParamTypes =
        flattenedFuncType.paramsToFlatParams[componentParamIndex];
    coreParamsForComponentParam.infallibleAppend(
        addLocalSpan(coreParamTypes.toSpan(coreParams)));

    emitToComponentValue(componentParamType, Local(componentParamIndex),
                         coreParamsForComponentParam[componentParamIndex]);
  }

  // Eagerly allocate a local to store the core result value.
  LocalRange flatResult;
  mozilla::Maybe<ValType> flatResultType;
  if (funcType.resultType) {
    flatResultType = mozilla::Some(coreFuncType.result(0));
    flatResult = LocalRange(addLocal(*flatResultType).index, 1);
  }

  block(Op::Block);
  {
    tryTableCatchAll(0, flatResultType);
    {
      // Pass all the core flat params and call the lifted core func.
      for (const LocalRange& locals : coreParamsForComponentParam) {
        localGetRange(locals);
      }
      call(calleeIndex);
    }
    end();

    if (funcType.resultType) {
      // Store the result core value in the local.
      localSet(Local(flatResult.start));
      // Convert to a JS value.
      emitToJSValue(*funcType.resultType, flatResult);
    }
    // Return the resulting JS value.
    op(Op::Return);
  }
  end();
  trap(AdapterTrap::UncaughtException);
  return true;
}

// The adapter for a lowered function has the flattened core function type and
// calls the host function with one externref for each parameter:
//
//   (func (param flat-param)* (result flat-result)?
//     ;; ToJSValue for each parameter, into externref locals
//     block
//       try_table (result flat-result)? (catch_all 0)
//         (local.get js-param)*
//         call $host
//         ;; ToComponentValue for the result, if any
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
    emitToJSValue(componentParamType, flat);
    localSet(jsParam);
  }

  // Eagerly allocate an externref to hold the result of the lowered JS func.
  LocalRange flatResult;
  mozilla::Maybe<ValType> flatResultType;
  Local jsResult;
  if (funcType.resultType) {
    flatResultType = mozilla::Some(coreFuncType.result(0));
    flatResult = LocalRange(addLocal(*flatResultType).index, 1);
    jsResult = addExternRefLocal();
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
        localSet(jsResult);
        emitToComponentValue(*funcType.resultType, jsResult, flatResult);
        localGet(Local(flatResult.start));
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
                                            const LocalRange& dest) {
  ComponentTypeKind kind = type.kind();
  localGet(jsValue);
  switch (kind) {
    case ComponentTypeKind::Bool:
      callBuiltin(Id::ComponentJSValueToBool);
      break;
    case ComponentTypeKind::S64:
    case ComponentTypeKind::U64:
      callBuiltin(Id::ComponentJSValueToInt64);
      break;
    case ComponentTypeKind::F32:
    case ComponentTypeKind::F64:
      callBuiltin(Id::ComponentJSValueToFloat);
      if (kind == ComponentTypeKind::F32) {
        op(Op::F32DemoteF64);
      }
      break;
    case ComponentTypeKind::Char:
      callBuiltin(Id::ComponentJSValueToChar);
      break;
    case ComponentTypeKind::S8:
    case ComponentTypeKind::U8:
    case ComponentTypeKind::S16:
    case ComponentTypeKind::U16:
    case ComponentTypeKind::S32:
    case ComponentTypeKind::U32:
      callBuiltin(Id::ComponentJSValueToInt32);
      emitWrapInteger(kind);
      break;
    default:
      MOZ_CRASH("unexpected component type");
  }
  localSet(Local(dest.start));
}

void LiftLowerBuilder::emitToJSValue(const ComponentType& type,
                                     const LocalRange& src) {
  ComponentTypeKind kind = type.kind();
  localGet(Local(src.start));
  switch (kind) {
    case ComponentTypeKind::Bool:
      callBuiltin(Id::ComponentBoolToJSValue);
      break;
    case ComponentTypeKind::S64:
      callBuiltin(Id::ComponentS64ToJSValue);
      break;
    case ComponentTypeKind::U64:
      callBuiltin(Id::ComponentU64ToJSValue);
      break;
    case ComponentTypeKind::U32:
      callBuiltin(Id::ComponentU32ToJSValue);
      break;
    case ComponentTypeKind::F32:
      op(Op::F64PromoteF32);
      callBuiltin(Id::ComponentFloatToJSValue);
      break;
    case ComponentTypeKind::F64:
      callBuiltin(Id::ComponentFloatToJSValue);
      break;
    case ComponentTypeKind::Char:
      callBuiltin(Id::ComponentCharToJSValue);
      break;
    case ComponentTypeKind::S8:
    case ComponentTypeKind::U8:
    case ComponentTypeKind::S16:
    case ComponentTypeKind::U16:
    case ComponentTypeKind::S32:
      emitWrapInteger(kind);
      callBuiltin(Id::ComponentS32ToJSValue);
      break;
    default:
      MOZ_CRASH("unexpected component type");
  }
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
// The logic here could be folded into the generated lift adapter function.
// This would speed up calls from JS into a component by avoiding having to
// bounce through the interpreter.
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

  if (!Call(cx, adapter, UndefinedHandleValue, adapterArgs, args.rval())) {
    if (IsPendingTrap(cx)) {
      instance.setTrapped();
    }
    return false;
  }
  return true;
}

bool wasm::CreateLiftedFunction(
    JSContext* cx, Handle<WasmComponentInstanceObject*> instanceObj,
    const ComponentLiftedFuncDesc& liftedFunc, HandleFunction callee,
    Handle<JSAtom*> name, MutableHandleFunction result) {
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
  if (!b.init(instanceObj) || !b.importWasmFunc(callee, &calleeIndex) ||
      !b.defineAdapterFunc(std::move(params), std::move(results)) ||
      !b.emitLiftAdapter(liftedFunc, calleeIndex) || !b.finish(&adapter)) {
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
    MutableHandleFunction result) {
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
  if (!b.init(instanceObj) ||
      !b.importJSFunc(hostCallable, std::move(hostParams),
                      std::move(hostResults), &hostIndex) ||
      !b.defineAdapterFuncWithType(
          *loweredFunc.coreFlattenedFuncType.coreFuncTypeDef) ||
      !b.emitLowerAdapter(funcType, loweredFunc, hostIndex) ||
      !b.finish(result)) {
    ReportOutOfMemory(cx);
    return false;
  }

  return true;
}

#endif  // ENABLE_WASM_COMPONENTS
