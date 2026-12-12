/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef util_PointerAuthentication_h
#define util_PointerAuthentication_h

#include "mozilla/Attributes.h"

namespace js {

// Return the code pointer |ptr| without the pointer authentication code that
// signing it with an instruction key added. A pointer that isn't signed is
// returned unchanged.
template <typename T>
MOZ_ALWAYS_INLINE T* StripInstructionPAC(T* ptr) {
#if defined(JS_PAC_RET) && defined(__aarch64__)
  // XPACLRI (hint #7) strips x30, and is a NOP on CPUs without pointer
  // authentication.
  asm("mov x30, %0\n"
      "hint #7\n"
      "mov %0, x30"
      : "+r"(ptr)
      :
      : "x30");
#endif
  return ptr;
}

}  // namespace js

#endif  // util_PointerAuthentication_h
