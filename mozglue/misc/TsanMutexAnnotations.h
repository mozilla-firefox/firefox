/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Wrappers around the TSan mutex annotations, so that TSan knows about our
// futex-based locks the same way it knows about pthread ones.
//
// See <sanitizer/tsan_interface.h> for the semantics of each annotation.

#ifndef mozilla_TsanMutexAnnotations_h
#define mozilla_TsanMutexAnnotations_h

#ifdef MOZ_TSAN
#  include <sanitizer/tsan_interface.h>
#endif

namespace mozilla::detail::tsan {

#ifdef MOZ_TSAN
constexpr unsigned kReadLock = __tsan_mutex_read_lock;
constexpr unsigned kTryLock = __tsan_mutex_try_lock;
constexpr unsigned kTryLockFailed = __tsan_mutex_try_lock_failed;

inline void PreLock(void* aMutex, unsigned aFlags = 0) {
  __tsan_mutex_pre_lock(aMutex, aFlags);
}
inline void PostLock(void* aMutex, unsigned aFlags = 0) {
  __tsan_mutex_post_lock(aMutex, aFlags, 0);
}
inline void PreUnlock(void* aMutex, unsigned aFlags = 0) {
  __tsan_mutex_pre_unlock(aMutex, aFlags);
}
inline void PostUnlock(void* aMutex, unsigned aFlags = 0) {
  __tsan_mutex_post_unlock(aMutex, aFlags);
}
inline void PreSignal(void* aCondVar) { __tsan_mutex_pre_signal(aCondVar, 0); }
inline void PostSignal(void* aCondVar) {
  __tsan_mutex_post_signal(aCondVar, 0);
}
#else
constexpr unsigned kReadLock = 0;
constexpr unsigned kTryLock = 0;
constexpr unsigned kTryLockFailed = 0;

inline void PreLock(void*, unsigned = 0) {}
inline void PostLock(void*, unsigned = 0) {}
inline void PreUnlock(void*, unsigned = 0) {}
inline void PostUnlock(void*, unsigned = 0) {}
inline void PreSignal(void*) {}
inline void PostSignal(void*) {}
#endif

inline void PreTryLock(void* aMutex, unsigned aFlags = 0) {
  PreLock(aMutex, kTryLock | aFlags);
}
inline void PostTryLock(void* aMutex, bool aLocked, unsigned aFlags = 0) {
  PostLock(aMutex, kTryLock | aFlags | (aLocked ? 0 : kTryLockFailed));
}

}  // namespace mozilla::detail::tsan

#endif  // mozilla_TsanMutexAnnotations_h
