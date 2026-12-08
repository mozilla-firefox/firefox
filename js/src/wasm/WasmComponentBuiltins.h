/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

#ifndef wasm_component_builtins_h
#define wasm_component_builtins_h

#ifdef ENABLE_WASM_COMPONENTS

#  include "wasm/WasmComponent.h"

// The builtin module functions that component adapters call, for anything that
// involves JS values. See the [SMDOC] in WasmComponentAdapter.h.

namespace js {
namespace wasm {

class Instance;

// The tag on the length of a latin1+utf16 string that is stored as UTF-16.
static constexpr uint32_t UTF16Tag = 1u << 31;

//////////////////////////////////////////////////////////////////////////////
//
// Scalars.

// ToComponentValue for bool.
int32_t ComponentJSValueToBool(Instance* instance, void* valueRef);
// ToComponentValue for integers, before wrapping to the integer's width:
// ToInt32 for 32-bit and smaller integers, and ToBigInt for s64 and u64.
// Throws.
int32_t ComponentJSValueToInt32(Instance* instance, void* valueRef);
int64_t ComponentJSValueToInt64(Instance* instance, void* valueRef);
// ToComponentValue for f64 (and f32 before rounding). Throws.
double ComponentJSValueToFloat(Instance* instance, void* valueRef);
// ToComponentValue for char. Throws.
int32_t ComponentJSValueToChar(Instance* instance, void* valueRef);

// ToJSValue for bool.
void* ComponentBoolToJSValue(Instance* instance, int32_t value);
// ToJSValue for scalars. Integers narrower than 32 bits are extended to s32
// first.
void* ComponentS32ToJSValue(Instance* instance, int32_t value);
void* ComponentU32ToJSValue(Instance* instance, int32_t value);
void* ComponentS64ToJSValue(Instance* instance, int64_t value);
void* ComponentU64ToJSValue(Instance* instance, int64_t value);
void* ComponentFloatToJSValue(Instance* instance, double value);
// ToJSValue for chars. Throws if the value is not a Unicode scalar value.
void* ComponentCharToJSValue(Instance* instance, int32_t value);

//////////////////////////////////////////////////////////////////////////////
//
// Memory.

// Traps unless [ptr, ptr + length) is in memory and ptr is aligned.
int32_t ComponentCheckRange(Instance* instance, int32_t ptr, int32_t length,
                            int32_t alignment);

//////////////////////////////////////////////////////////////////////////////
//
// Strings.
// The steps of storing a JS string with the canonical ABI's store_string.

// Perform `ToString(value)` and return the JS string (possibly trapping).
void* ComponentJSValueToJSString(Instance* instance, void* valueRef);

// Returns `string.length` for a known JS string.
int32_t ComponentJSStringLength(Instance* instance, void* strRef);

// Stores the string's code units at `ptr` until the first that is not ASCII,
// and returns how many were stored.
int32_t ComponentStoreStringWhileASCII(Instance* instance, void* strRef,
                                       int32_t ptr, int32_t length);
// Stores the string as UTF-8 in the `length` bytes at `ptr`, and returns how
// many were stored.
int32_t ComponentStoreStringUTF8(Instance* instance, void* strRef, int32_t ptr,
                                 int32_t length);
// Stores the string's `length` code units as UTF-16 at `ptr`.
int32_t ComponentStoreStringUTF16(Instance* instance, void* strRef, int32_t ptr,
                                  int32_t length);
// Stores the string's code units at `ptr` as Latin-1 until the first that is
// not Latin-1, and returns how many were stored.
int32_t ComponentStoreStringWhileLatin1(Instance* instance, void* strRef,
                                        int32_t ptr, int32_t length);
// Inflates the `latin1Length` bytes of Latin-1 at `ptr` to UTF-16 in place,
// and stores the rest of the string after them as UTF-16.
int32_t ComponentStoreStringInflateLatin1ToUTF16(Instance* instance,
                                                 void* strRef, int32_t ptr,
                                                 int32_t latin1Length);

// The canonical ABI's load_string, converted to a JS string. `encoding` is a
// ComponentStringEncoding. Traps unless the string is in bounds and valid.
void* ComponentStringToJSString(Instance* instance, int32_t ptr,
                                int32_t taggedLength, int32_t encoding);

//////////////////////////////////////////////////////////////////////////////
//
// Traps.

// Reasons for ComponentTrap. We could add new cases to wasm::Trap for each of
// these, but that would increase the size of wasm::TrapSites (which uses an
// EnumeratedArray) significantly. Eventually we should change wasm::TrapSites
// to have a fallback hashmap for uncommon trap kinds.
enum class AdapterTrap : int32_t {
  UncaughtException,
  ImportException,
};

// Traps for the given AdapterTrap reason. Always fails.
int32_t ComponentTrap(Instance* instance, int32_t reason);

}  // namespace wasm
}  // namespace js

#endif  // ENABLE_WASM_COMPONENTS

#endif  // wasm_component_builtins_h
