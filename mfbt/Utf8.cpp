/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#define MOZ_PRETEND_NO_JSRUST 1

#include "mozilla/Utf8.h"

#include <stddef.h>

#include "mozilla/HashFunctions.h"
#include "mozilla/Types.h"
#include "mozilla/Utf8Iter.h"

namespace mozilla {
namespace detail {

MFBT_API bool IsValidUtf8(const void* aCodeUnits, size_t aCount) {
  const char* s = static_cast<const char*>(aCodeUnits);
  const char* const limit = s + aCount;

  while (s < limit) {
    Utf8Unit unit(*s++);
    if (IsAscii(unit)) {
      continue;
    }
    if (DecodeOneUtf8Scalar(unit, &s, limit).isNothing()) {
      return false;
    }
  }

  MOZ_ASSERT(s == limit);
  return true;
}

}  // namespace detail

MFBT_API HashNumber HashUTF8AsUTF16(const char* aUTF8, size_t aLength) {
  const char* s = aUTF8;
  const char* const limit = s + aLength;

  detail::UTF16Hasher hasher;
  while (s < limit) {
    Utf8Unit unit(*s++);
    if (IsAscii(unit)) {
      hasher.Add(unit.toUint8());
      continue;
    }
    detail::LossyAddOneUtf8ScalarToUTF16Hasher(unit, &s, limit, hasher);
  }

  return hasher.Finish();
}

}  // namespace mozilla
