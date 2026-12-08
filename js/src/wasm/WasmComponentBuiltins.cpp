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
#  include "wasm/WasmJS.h"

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
// Memory.

// Gets [ptr, ptr + length) in memory 0, or traps if it is out of bounds.
static uint8_t* GetMemoryRange(Instance* instance, uint32_t ptr,
                               uint64_t length) {
  uint64_t memoryLength = instance->memory(0)->volatileMemoryLength();
  if (uint64_t(ptr) + length > memoryLength) {
    ReportTrapError(instance->cx(), JSMSG_WASM_OUT_OF_BOUNDS);
    return nullptr;
  }
  return instance->memoryBase(0).unwrap() + ptr;
}

static bool CheckAlignment(Instance* instance, uint32_t ptr,
                           uint32_t alignment) {
  if (ptr % alignment != 0) {
    ReportTrapError(instance->cx(), JSMSG_WASM_UNALIGNED_ACCESS);
    return false;
  }
  return true;
}

int32_t wasm::ComponentCheckRange(Instance* instance, int32_t ptr,
                                  int32_t length, int32_t alignment) {
  MOZ_ASSERT(SASigComponentCheckRange.failureMode == FailureMode::FailOnNegI32);
  if (!CheckAlignment(instance, uint32_t(ptr), uint32_t(alignment)) ||
      !GetMemoryRange(instance, uint32_t(ptr), uint32_t(length))) {
    return -1;
  }
  return 0;
}

//////////////////////////////////////////////////////////////////////////////
//
// Strings.

void* wasm::ComponentJSValueToJSString(Instance* instance, void* valueRef) {
  MOZ_ASSERT(SASigComponentJSValueToJSString.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();
  RootedValue value(cx, AnyRef::fromCompiledCode(valueRef).toJSValue());
  JSString* str = ToString(cx, value);
  if (!str) {
    return AnyRef::invalid().forCompiledCode();
  }
  RootedValue strValue(cx, StringValue(str));
  return AnyRef::fromJSValueOrInvalid(cx, strValue).forCompiledCode();
}

int32_t wasm::ComponentJSStringLength(Instance* instance, void* strRef) {
  MOZ_ASSERT(SASigComponentJSStringLength.failureMode ==
             FailureMode::Infallible);
  return int32_t(
      AnyRef::fromCompiledCode(strRef).toJSValue().toString()->length());
}

static JSLinearString* LinearStringFromRef(JSContext* cx, void* strRef) {
  return AnyRef::fromCompiledCode(strRef).toJSValue().toString()->ensureLinear(
      cx);
}

// Stores the code units of `str` as bytes at `dst` until the first that is
// greater than `maxChar`, and returns how many were stored.
static int32_t StoreWhileWithinMaxChar(JSLinearString* str, uint8_t* dst,
                                       char16_t maxChar) {
  JS::AutoCheckCannotGC nogc;
  size_t i = 0;
  for (; i < str->length(); i++) {
    char16_t c = str->latin1OrTwoByteChar(i);
    if (c > maxChar) {
      break;
    }
    dst[i] = uint8_t(c);
  }
  return int32_t(i);
}

// Stores the code units of `str` from `start` on as UTF-16 at `dst`, which
// holds the whole string, replacing lone surrogates with U+FFFD as for a
// USVString.
static void StoreUTF16Chars(JSLinearString* str, uint8_t* dst, size_t start) {
  JS::AutoCheckCannotGC nogc;
  size_t length = str->length();
  for (size_t i = start; i < length; i++) {
    char16_t c = str->latin1OrTwoByteChar(i);
    if (unicode::IsLeadSurrogate(c) && i + 1 < length &&
        unicode::IsTrailSurrogate(str->latin1OrTwoByteChar(i + 1))) {
      mozilla::LittleEndian::writeUint16(dst + 2 * i, c);
      i++;
      c = str->latin1OrTwoByteChar(i);
    } else if (unicode::IsSurrogate(c)) {
      c = unicode::REPLACEMENT_CHARACTER;
    }
    mozilla::LittleEndian::writeUint16(dst + 2 * i, c);
  }
}

int32_t wasm::ComponentStoreStringWhileASCII(Instance* instance, void* strRef,
                                             int32_t ptr, int32_t length) {
  MOZ_ASSERT(SASigComponentStoreStringWhileASCII.failureMode ==
             FailureMode::FailOnNegI32);
  JSContext* cx = instance->cx();
  Rooted<JSLinearString*> str(cx, LinearStringFromRef(cx, strRef));
  if (!str) {
    return -1;
  }
  uint8_t* dst = GetMemoryRange(instance, uint32_t(ptr), uint32_t(length));
  if (!dst) {
    return -1;
  }
  return StoreWhileWithinMaxChar(str, dst, 0x7f);
}

int32_t wasm::ComponentStoreStringUTF8(Instance* instance, void* strRef,
                                       int32_t ptr, int32_t length) {
  MOZ_ASSERT(SASigComponentStoreStringUTF8.failureMode ==
             FailureMode::FailOnInstanceFlag);
  JSContext* cx = instance->cx();
  Rooted<JSLinearString*> str(cx, LinearStringFromRef(cx, strRef));
  if (!str) {
    return instance->failBuiltin<int32_t>();
  }
  uint8_t* dst = GetMemoryRange(instance, uint32_t(ptr), uint32_t(length));
  if (!dst) {
    return instance->failBuiltin<int32_t>();
  }

  // This replaces lone surrogates with U+FFFD, as for a WebIDL USVString.
  size_t written = JS::DeflateStringToUTF8Buffer(
      str, mozilla::Span(reinterpret_cast<char*>(dst), uint32_t(length)));
  MOZ_ASSERT(written == JS::GetDeflatedUTF8StringLength(str));
  return int32_t(written);
}

int32_t wasm::ComponentStoreStringUTF16(Instance* instance, void* strRef,
                                        int32_t ptr, int32_t length) {
  MOZ_ASSERT(SASigComponentStoreStringUTF16.failureMode ==
             FailureMode::FailOnNegI32);
  JSContext* cx = instance->cx();
  Rooted<JSLinearString*> str(cx, LinearStringFromRef(cx, strRef));
  if (!str || !CheckAlignment(instance, uint32_t(ptr), 2)) {
    return -1;
  }
  uint8_t* dst =
      GetMemoryRange(instance, uint32_t(ptr), 2 * uint64_t(uint32_t(length)));
  if (!dst) {
    return -1;
  }
  StoreUTF16Chars(str, dst, 0);
  return 0;
}

int32_t wasm::ComponentStoreStringWhileLatin1(Instance* instance, void* strRef,
                                              int32_t ptr, int32_t length) {
  MOZ_ASSERT(SASigComponentStoreStringWhileLatin1.failureMode ==
             FailureMode::FailOnNegI32);
  // The allocation is for latin1+utf16, which is aligned for UTF-16 even if
  // the string turns out to be Latin-1.
  JSContext* cx = instance->cx();
  Rooted<JSLinearString*> str(cx, LinearStringFromRef(cx, strRef));
  if (!str || !CheckAlignment(instance, uint32_t(ptr), 2)) {
    return -1;
  }
  uint8_t* dst = GetMemoryRange(instance, uint32_t(ptr), uint32_t(length));
  if (!dst) {
    return -1;
  }
  return StoreWhileWithinMaxChar(str, dst, JSString::MAX_LATIN1_CHAR);
}

int32_t wasm::ComponentStoreStringInflateLatin1ToUTF16(Instance* instance,
                                                       void* strRef,
                                                       int32_t ptr,
                                                       int32_t latin1Length) {
  MOZ_ASSERT(SASigComponentStoreStringInflateLatin1ToUTF16.failureMode ==
             FailureMode::FailOnNegI32);
  JSContext* cx = instance->cx();
  Rooted<JSLinearString*> str(cx, LinearStringFromRef(cx, strRef));
  if (!str || !CheckAlignment(instance, uint32_t(ptr), 2)) {
    return -1;
  }
  size_t length = str->length();
  uint8_t* dst = GetMemoryRange(instance, uint32_t(ptr), 2 * uint64_t(length));
  if (!dst) {
    return -1;
  }

  // Inflate the Latin-1 prefix, which realloc moved to `ptr`, in place.
  for (int32_t i = latin1Length - 1; i >= 0; i--) {
    dst[2 * i] = dst[i];
    dst[2 * i + 1] = 0;
  }

  // Then store the rest as UTF-16.
  StoreUTF16Chars(str, dst, latin1Length);
  return 0;
}

// The canonical ABI's load_string_from_range, converted to a JS string.
void* wasm::ComponentStringToJSString(Instance* instance, int32_t ptr,
                                      int32_t taggedLength, int32_t encoding) {
  MOZ_ASSERT(SASigComponentStringToJSString.failureMode ==
             FailureMode::FailOnInvalidRef);
  JSContext* cx = instance->cx();

  uint32_t length = uint32_t(taggedLength);
  bool isLatin1 = false;
  uint32_t alignment = 2;
  switch (ComponentStringEncoding(encoding)) {
    case ComponentStringEncoding::UTF8:
      alignment = 1;
      break;
    case ComponentStringEncoding::UTF16:
      break;
    case ComponentStringEncoding::Latin1PlusUTF16: {
      isLatin1 = !(length & UTF16Tag);
      length &= ~UTF16Tag;
      break;
    }
  }
  bool isUTF8 =
      ComponentStringEncoding(encoding) == ComponentStringEncoding::UTF8;
  uint64_t byteLength = isUTF8 || isLatin1 ? length : 2 * uint64_t(length);

  constexpr uint64_t MaxStringByteLength = (1 << 28) - 1;
  if (byteLength > MaxStringByteLength) {
    ReportTrapError(cx, JSMSG_WASM_COMPONENT_STRING_TOO_LONG);
    return AnyRef::invalid().forCompiledCode();
  }
  if (!CheckAlignment(instance, uint32_t(ptr), alignment)) {
    return AnyRef::invalid().forCompiledCode();
  }
  const uint8_t* src = GetMemoryRange(instance, uint32_t(ptr), byteLength);
  if (!src) {
    return AnyRef::invalid().forCompiledCode();
  }

  // Memory is not moved by GC, so it's safe to read while allocating.
  Rooted<JSLinearString*> str(cx, nullptr);
  if (isUTF8) {
    auto chars = mozilla::Span(reinterpret_cast<const char*>(src), length);
    if (!mozilla::IsUtf8(chars)) {
      ReportTrapError(cx, JSMSG_WASM_COMPONENT_BAD_STRING);
      return AnyRef::invalid().forCompiledCode();
    }
    str = NewStringCopyUTF8N(cx, JS::UTF8Chars(chars.data(), length));
  } else if (isLatin1) {
    str = NewStringCopyN<CanGC>(cx, reinterpret_cast<const Latin1Char*>(src),
                                length);
  } else {
    Vector<char16_t, 32> chars(cx);
    if (!chars.resize(length)) {
      return AnyRef::invalid().forCompiledCode();
    }
    for (uint32_t i = 0; i < length; i++) {
      chars[i] = mozilla::LittleEndian::readUint16(src + 2 * i);
    }
    for (uint32_t i = 0; i < length; i++) {
      if (unicode::IsLeadSurrogate(chars[i]) && i + 1 < length &&
          unicode::IsTrailSurrogate(chars[i + 1])) {
        i++;
      } else if (unicode::IsSurrogate(chars[i])) {
        ReportTrapError(cx, JSMSG_WASM_COMPONENT_BAD_STRING);
        return AnyRef::invalid().forCompiledCode();
      }
    }
    str = NewStringCopyN<CanGC>(cx, chars.begin(), length);
  }
  if (!str) {
    return AnyRef::invalid().forCompiledCode();
  }
  RootedValue value(cx, StringValue(str));
  return AnyRef::fromJSValueOrInvalid(cx, value).forCompiledCode();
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
