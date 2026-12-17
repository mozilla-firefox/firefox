/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#ifndef REF_PTR_UTILS_H
#define REF_PTR_UTILS_H

#include "mozilla/Atomics.h"

#include "BaseAlloc.h"

// A mixin class for atomic ref counting that's safe to use in the
// allocator, it works with RefPtr.  Your case should probably also inherit
// from BaseAllocClass.
template <class T>
class MallocRefCounted {
 private:
  mutable mozilla::Atomic<uint32_t, mozilla::ReleaseAcquire> mRefCount;

 public:
  void AddRef() const {
    MOZ_ASSERT(int32_t(mRefCount) >= 0);
    ++mRefCount;
  }

  void Release() const {
    MOZ_ASSERT(int32_t(mRefCount) > 0);
    uint32_t count = --mRefCount;
    if (0 == count) {
      // Cast to T* to call the correct destructor.  If the real class isn't
      // actually T, That is if U inherits from T which inherits from
      // MallocRefCounted<T> then T should have a virtual destructor.
      delete static_cast<const T*>(this);
    }
  }
};

#endif /* ! REF_PTR_UTILS_H */
