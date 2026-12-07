/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

#include "wasm/WasmComponentBuiltins.h"

#ifdef ENABLE_WASM_COMPONENTS

#  include "mozilla/Utf16.h"

#  include "builtin/String.h"
#  include "js/Conversions.h"
#  include "js/friend/ErrorMessages.h"  // js::GetErrorMessage, JSMSG_*
#  include "util/Unicode.h"
#  include "vm/BigIntType.h"
#  include "wasm/WasmBuiltins.h"
#  include "wasm/WasmInstance.h"

#  include "vm/JSObject-inl.h"
#  include "wasm/WasmInstance-inl.h"

using namespace js;
using namespace js::wasm;

//////////////////////////////////////////////////////////////////////////////
//
// Scalars.

int32_t wasm::ComponentJSValueToBool(Instance* instance, void* valueRef) {
  MOZ_ASSERT(SASigComponentJSValueToBool.failureMode ==
             FailureMode::Infallible);
  JSContext* cx = instance->cx();
  RootedValue value(cx, AnyRef::fromCompiledCode(valueRef).toJSValue());
  return ToBoolean(value);
}

int32_t wasm::ComponentJSValueToInt32(Instance* instance, void* valueRef) {
  MOZ_ASSERT(SASigComponentJSValueToInt32.failureMode ==
             FailureMode::FailOnInstanceFlag);
  JSContext* cx = instance->cx();
  RootedValue value(cx, AnyRef::fromCompiledCode(valueRef).toJSValue());
  int32_t result;
  if (!ToInt32(cx, value, &result)) {
    return instance->failBuiltin<int32_t>();
  }
  return result;
}

int64_t wasm::ComponentJSValueToInt64(Instance* instance, void* valueRef) {
  MOZ_ASSERT(SASigComponentJSValueToInt64.failureMode ==
             FailureMode::FailOnInstanceFlag);
  JSContext* cx = instance->cx();
  RootedValue value(cx, AnyRef::fromCompiledCode(valueRef).toJSValue());
  BigInt* bigInt = ToBigInt(cx, value);
  if (!bigInt) {
    return instance->failBuiltin<int64_t>();
  }
  return BigInt::toInt64(bigInt);
}

double wasm::ComponentJSValueToFloat(Instance* instance, void* valueRef) {
  MOZ_ASSERT(SASigComponentJSValueToFloat.failureMode ==
             FailureMode::FailOnInstanceFlag);
  JSContext* cx = instance->cx();
  RootedValue value(cx, AnyRef::fromCompiledCode(valueRef).toJSValue());
  double number;
  if (!ToNumber(cx, value, &number)) {
    return instance->failBuiltin<double>();
  }
  return number;
}

// Convert a JSString to exactly a single Unicode scalar value.
static bool JSStringToChar(JSLinearString* str, char32_t* result) {
  size_t length = str->length();
  if (length == 1 && !unicode::IsSurrogate(str->latin1OrTwoByteChar(0))) {
    *result = str->latin1OrTwoByteChar(0);
    return true;
  }

  if (length == 2 && unicode::IsLeadSurrogate(str->latin1OrTwoByteChar(0)) &&
      unicode::IsTrailSurrogate(str->latin1OrTwoByteChar(1))) {
    *result = unicode::UTF16Decode(str->latin1OrTwoByteChar(0),
                                   str->latin1OrTwoByteChar(1));
    return true;
  }

  return false;
}

int32_t wasm::ComponentJSValueToChar(Instance* instance, void* valueRef) {
  MOZ_ASSERT(SASigComponentJSValueToChar.failureMode ==
             FailureMode::FailOnNegI32);
  JSContext* cx = instance->cx();
  RootedValue value(cx, AnyRef::fromCompiledCode(valueRef).toJSValue());
  JSString* string = ToString(cx, value);
  JSLinearString* str = string ? string->ensureLinear(cx) : nullptr;
  if (!str) {
    return -1;
  }

  char32_t codePoint;
  if (JSStringToChar(str, &codePoint)) {
    return int32_t(codePoint);
  }

  JS_ReportErrorNumberASCII(cx, GetErrorMessage, nullptr,
                            JSMSG_WASM_COMPONENT_BAD_CHAR);
  return -1;
}

void* wasm::ComponentBoolToJSValue(Instance* instance, int32_t value) {
  MOZ_ASSERT(SASigComponentBoolToJSValue.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  // Any non-zero value is true.
  bool boolValue = value != 0;
  RootedValue jsValue(cx, BooleanValue(boolValue));
  return AnyRef::fromJSValueOrInvalid(cx, jsValue).forCompiledCode();
}

void* wasm::ComponentS32ToJSValue(Instance* instance, int32_t value) {
  MOZ_ASSERT(SASigComponentS32ToJSValue.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  RootedValue jsValue(cx, Int32Value(value));
  return AnyRef::fromJSValueOrInvalid(cx, jsValue).forCompiledCode();
}

void* wasm::ComponentU32ToJSValue(Instance* instance, int32_t value) {
  MOZ_ASSERT(SASigComponentU32ToJSValue.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  RootedValue jsValue(cx, NumberValue(uint32_t(value)));
  return AnyRef::fromJSValueOrInvalid(cx, jsValue).forCompiledCode();
}

void* wasm::ComponentS64ToJSValue(Instance* instance, int64_t value) {
  MOZ_ASSERT(SASigComponentS64ToJSValue.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  BigInt* bigInt = BigInt::createFromInt64(cx, value);
  if (!bigInt) {
    return AnyRef::invalid().forCompiledCode();
  }
  RootedValue jsValue(cx, BigIntValue(bigInt));
  return AnyRef::fromJSValueOrInvalid(cx, jsValue).forCompiledCode();
}

void* wasm::ComponentU64ToJSValue(Instance* instance, int64_t value) {
  MOZ_ASSERT(SASigComponentU64ToJSValue.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  BigInt* bigInt = BigInt::createFromUint64(cx, uint64_t(value));
  if (!bigInt) {
    return AnyRef::invalid().forCompiledCode();
  }
  RootedValue jsValue(cx, BigIntValue(bigInt));
  return AnyRef::fromJSValueOrInvalid(cx, jsValue).forCompiledCode();
}

void* wasm::ComponentFloatToJSValue(Instance* instance, double value) {
  MOZ_ASSERT(SASigComponentFloatToJSValue.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  RootedValue jsValue(cx, NumberValue(value));
  return AnyRef::fromJSValueOrInvalid(cx, jsValue).forCompiledCode();
}

void* wasm::ComponentCharToJSValue(Instance* instance, int32_t value) {
  MOZ_ASSERT(SASigComponentCharToJSValue.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  // A char is a Unicode scalar value, which is any code point that isn't a
  // surrogate.
  char32_t codePoint = char32_t(uint32_t(value));
  if (!mozilla::IsValidCodePoint(codePoint)) {
    ReportTrapError(cx, JSMSG_WASM_BAD_CODEPOINT);
    return AnyRef::invalid().forCompiledCode();
  }
  JSLinearString* str = StringFromCodePoint(cx, codePoint);
  if (!str) {
    return AnyRef::invalid().forCompiledCode();
  }
  RootedValue jsValue(cx, StringValue(str));
  return AnyRef::fromJSValueOrInvalid(cx, jsValue).forCompiledCode();
}

//////////////////////////////////////////////////////////////////////////////
//
// Traps.

int32_t wasm::ComponentTrap(Instance* instance, int32_t reason) {
  MOZ_ASSERT(SASigComponentTrap.failureMode == FailureMode::FailOnNegI32);
  switch (AdapterTrap(reason)) {
    case AdapterTrap::UncaughtException:
      ReportTrapError(instance->cx(), JSMSG_WASM_COMPONENT_UNCAUGHT_EXCEPTION);
      break;
    case AdapterTrap::ImportException:
      ReportTrapError(instance->cx(), JSMSG_WASM_COMPONENT_IMPORT_EXCEPTION);
      break;
  }
  return -1;
}

#endif  // ENABLE_WASM_COMPONENTS
