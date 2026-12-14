/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_PlatformRWLock_h
#define mozilla_PlatformRWLock_h

#include "mozilla/Types.h"

#if defined(_WIN32) || defined(__linux__) || defined(__APPLE__)
#  include "mozilla/Futex.h"
// Whether we need to count the writers blocked on mWriterNotify, because
// Futex::wake() can't tell us whether it woke up a writer.
#  ifdef _WIN32
#    define MOZ_RWLOCK_COUNT_WRITERS
#  endif
#else
#  include <pthread.h>
#endif

namespace mozilla::detail {

class RWLockImpl {
 public:
#if (defined(_WIN32) || defined(__linux__) || defined(__APPLE__)) && \
    !defined(MOZ_TSAN)
  constexpr RWLockImpl() = default;
  ~RWLockImpl() = default;
#else
  explicit MFBT_API RWLockImpl();
  MFBT_API ~RWLockImpl();
#endif

  RWLockImpl(const RWLockImpl&) = delete;
  void operator=(const RWLockImpl&) = delete;
  RWLockImpl(RWLockImpl&&) = delete;
  void operator=(RWLockImpl&&) = delete;
  bool operator==(const RWLockImpl& rhs) = delete;

 protected:
  [[nodiscard]] MFBT_API bool tryReadLock();
  MFBT_API void readLock();
  MFBT_API void readUnlock();

  [[nodiscard]] MFBT_API bool tryWriteLock();
  MFBT_API void writeLock();
  MFBT_API void writeUnlock();

 private:
#if defined(_WIN32) || defined(__linux__) || defined(__APPLE__)
  void readContended();
  void writeContended();
  void wakeWriterOrReaders(uint32_t aState);
  bool wakeWriter();

  // The state consists of a 30-bit reader counter, a 'readers waiting' flag,
  // and a 'writers waiting' flag. See RWLock_futex.cpp.
  Futex mState;
  // The 'condition variable' to notify writers through. Incremented on every
  // signal.
  Futex mWriterNotify;
#  ifdef MOZ_RWLOCK_COUNT_WRITERS
  // The writers going to sleep on mWriterNotify.
  std::atomic<uint32_t> mBlockedWriters{0};
#  endif
#else
  pthread_rwlock_t mRWLock;
#endif
};

}  // namespace mozilla::detail

#endif  // mozilla_PlatformRWLock_h
