/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

#ifndef wasm_component_adapter_h
#define wasm_component_adapter_h

#ifdef ENABLE_WASM_COMPONENTS

#  include "wasm/WasmComponent.h"

namespace js {
namespace wasm {

// [SMDOC] Component adapters
//
// Values cross the boundary between JS and a component through "adapter
// functions", one for each lifted function that is exported to JS and each
// component function import that is lowered into a core function.
//
// The adapter fuses the canonical ABI with the JS-API's ToJSValue and
// ToComponentValue conversions, so that values are converted directly between
// JS and their core wasm representation.
//
// A lifted function is internally implemented with a wasm function that takes
// one externref for each parameter, and:
//
//   1. Converts each parameter with ToComponentValue into locals that are 1:1
//      with the flat params the inner core func takes ('flat locals'), or into
//      memory allocated with realloc if there are more than MaxFlatParams flat
//      values.
//   2. Calls the lifted core function with the flat locals, trapping if it
//      throws. The result is stored in a local ('flat result').
//   3. Converts the result with ToJSValue, from the flat result or from the
//      memory that the flat result points to, and returns that.
//   4. Calls post-return, if any.
//
// If there is any trap, the component instance is locked down to prevent
// further entrance.
//
// A lowered function is a wasm function, which has the flattened core function
// type, and:
//
//   1. Converts each component parameter with ToJSValue, from the flat params
//      or from the memory that the only flat param points to.
//   2. Calls the host function with one externref for each component parameter.
//   3. Converts the component result with ToComponentValue, and returns as the
//      flat result or stores it into the memory that the last flat param
//      points to.
//
// An exception from the host function or from converting its result traps and
// locks down the component instance.

// The runtime values of a lifted or lowered function's canonical options.
struct MOZ_STACK_CLASS ComponentCanonOptValues {
  ComponentStringEncoding stringEncoding = ComponentStringEncoding::UTF8;
  Rooted<WasmMemoryObject*> memory;
  RootedFunction realloc;
  RootedFunction postReturn;

  explicit ComponentCanonOptValues(JSContext* cx)
      : memory(cx), realloc(cx), postReturn(cx) {}
};

// Creates the JS function for a component function lifted from `callee`.
[[nodiscard]] bool CreateLiftedFunction(
    JSContext* cx, Handle<WasmComponentInstanceObject*> instanceObj,
    const ComponentLiftedFuncDesc& liftedFunc, HandleFunction callee,
    const ComponentCanonOptValues& opts, Handle<JSAtom*> name,
    MutableHandleFunction result);

// Creates the core function for a component function lowered from
// `hostCallable`, a callable read from the imports object. `coreFuncType` is
// the flattened type of the component function.
[[nodiscard]] bool CreateLoweredFunction(
    JSContext* cx, Handle<WasmComponentInstanceObject*> instanceObj,
    const ComponentFuncType& funcType,
    const ComponentLoweredFuncDesc& loweredFunc, HandleObject hostCallable,
    const ComponentCanonOptValues& opts, MutableHandleFunction result);

}  // namespace wasm
}  // namespace js

#endif  // ENABLE_WASM_COMPONENTS

#endif  // wasm_component_adapter_h
