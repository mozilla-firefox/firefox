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

  // Take a T* which is assumed to be a weak pointer and make it assignable
  // to a RefPtr.
  //  * If the object is alive it will increment the reference count and
  //    return a valid pointer.
  //  * If the object is dying it will return nullptr.
  //  * If the object is dead then calling this function is invalid, it's a
  //    use-after-free.
  //
  // To implement a weak pointer use a raw pointer and store it in some
  // other structure.  The object's destructor must remove or null-out the
  // raw pointers that can represent the weak pointer.
  //
  // DANGER: This is not safe to run concurrently with `Release()`.  To make
  // it safe then the structure storing the raw pointer must be protected by
  // a lock that:
  //  * Is held when reading that raw pointer from where it is stored, and
  //    continued to be held while WeakPtrToRefPtr() is called.
  //  * Is held when the destructor removes the weak pointer from where it
  //    is stored.
  //
  // This will prevent the destructor completing and the memory being
  // released before mRefCount is checked.
  //
  already_AddRefed<T> WeakPtrToRefPtr() {
    uint32_t count;
    do {
      count = mRefCount;
      if (count == 0) {
        return nullptr;
      }
    } while (!mRefCount.compareExchange(count, count + 1));
    return already_AddRefed<T>(reinterpret_cast<T*>(this));
  }
};

#endif /* ! REF_PTR_UTILS_H */
