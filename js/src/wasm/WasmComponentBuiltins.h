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
