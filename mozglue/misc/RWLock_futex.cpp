/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Based on Rust's std/src/sys/sync/rwlock/futex.rs.

#include "mozilla/PlatformRWLock.h"

#include "mozilla/Assertions.h"
#include "mozilla/Atomics.h"
#include "mozilla/Attributes.h"
#include "mozilla/Futex.h"
#include "TsanMutexAnnotations.h"

#include <type_traits>

namespace {

using State = mozilla::Futex::ValueType;
static_assert(std::is_same_v<State, uint32_t>);

// The state consists of a 30-bit reader counter, a 'readers waiting' flag, and
// a 'writers waiting' flag.
// Bits 0..30:
//   0: Unlocked
//   1..=0x3FFF_FFFE: Locked by N readers
//   0x3FFF_FFFF: Write locked
// Bit 30: Readers are waiting on this futex.
// Bit 31: Writers are waiting on the writer_notify futex.
constexpr State READ_LOCKED = 1;
constexpr State MASK = (State(1) << 30) - 1;
constexpr State WRITE_LOCKED = MASK;
constexpr State MAX_READERS = MASK - 1;
constexpr State READERS_WAITING = State(1) << 30;
constexpr State WRITERS_WAITING = State(1) << 31;

bool IsUnlocked(State aState) { return (aState & MASK) == 0; }

bool IsWriteLocked(State aState) { return (aState & MASK) == WRITE_LOCKED; }

bool HasReadersWaiting(State aState) { return aState & READERS_WAITING; }

bool HasWritersWaiting(State aState) { return aState & WRITERS_WAITING; }

bool IsReadLockable(State aState) {
  // This also returns false if the counter could overflow if we tried to read
  // lock it.
  //
  // We don't allow read-locking if there's readers waiting, even if the lock
  // is unlocked and there's no writers waiting. The only situation when this
  // happens is after unlocking, at which point the unlocking thread might be
  // waking up writers, which have priority over readers. The unlocking thread
  // will clear the readers waiting bit and wake up readers, if necessary.
  return (aState & MASK) < MAX_READERS && !HasReadersWaiting(aState) &&
         !HasWritersWaiting(aState);
}

bool HasReachedMaxReaders(State aState) {
  return (aState & MASK) == MAX_READERS;
}

// Spin for a while, but stop directly at the given condition.
template <typename F>
State SpinUntil(mozilla::Futex& aFutex, F&& aCondition) {
  uint32_t spinCount = 100;
  while (true) {
    State state = aFutex.mValue.load(std::memory_order_relaxed);
    if (aCondition(state) || spinCount == 0) {
      return state;
    }
    mozilla::cpu_pause();
    --spinCount;
  }
}

State SpinWrite(mozilla::Futex& aFutex) {
  // Stop spinning when it's unlocked or when there's waiting writers, to keep
  // things somewhat fair.
  return SpinUntil(aFutex, [](State aState) {
    return IsUnlocked(aState) || HasWritersWaiting(aState);
  });
}

State SpinRead(mozilla::Futex& aFutex) {
  // Stop spinning when it's unlocked or read locked, or when there's waiting
  // threads.
  return SpinUntil(aFutex, [](State aState) {
    return !IsWriteLocked(aState) || HasReadersWaiting(aState) ||
           HasWritersWaiting(aState);
  });
}

bool TryReadLock(mozilla::Futex& aState) {
  State state = aState.mValue.load(std::memory_order_relaxed);
  while (IsReadLockable(state)) {
    if (aState.mValue.compare_exchange_weak(state, state + READ_LOCKED,
                                            std::memory_order_acquire,
                                            std::memory_order_relaxed)) {
      return true;
    }
  }
  return false;
}

bool TryWriteLock(mozilla::Futex& aState) {
  State state = aState.mValue.load(std::memory_order_relaxed);
  while (IsUnlocked(state)) {
    if (aState.mValue.compare_exchange_weak(state, state + WRITE_LOCKED,
                                            std::memory_order_acquire,
                                            std::memory_order_relaxed)) {
      return true;
    }
  }
  return false;
}

}  // namespace

#ifdef MOZ_TSAN
mozilla::detail::RWLockImpl::RWLockImpl() { __tsan_mutex_create(this, 0); }
mozilla::detail::RWLockImpl::~RWLockImpl() { __tsan_mutex_destroy(this, 0); }
#else
static_assert(std::is_trivially_destructible_v<mozilla::detail::RWLockImpl>);
#endif

bool mozilla::detail::RWLockImpl::tryReadLock() {
  tsan::PreTryLock(this, tsan::kReadLock);
  bool locked = TryReadLock(mState);
  tsan::PostTryLock(this, locked, tsan::kReadLock);
  return locked;
}

void mozilla::detail::RWLockImpl::readLock() {
  tsan::PreLock(this, tsan::kReadLock);
  State state = mState.mValue.load(std::memory_order_relaxed);
  if (!IsReadLockable(state) ||
      !mState.mValue.compare_exchange_weak(state, state + READ_LOCKED,
                                           std::memory_order_acquire,
                                           std::memory_order_relaxed)) {
    readContended();
  }
  tsan::PostLock(this, tsan::kReadLock);
}

void mozilla::detail::RWLockImpl::readUnlock() {
  tsan::PreUnlock(this, tsan::kReadLock);
  State state =
      mState.mValue.fetch_sub(READ_LOCKED, std::memory_order_release) -
      READ_LOCKED;

  // It's impossible for a reader to be waiting on a read-locked RwLock,
  // except if there is also a writer waiting.
  MOZ_ASSERT(!HasReadersWaiting(state) || HasWritersWaiting(state));

  // Wake up a writer if we were the last reader and there's a writer waiting.
  if (IsUnlocked(state) && HasWritersWaiting(state)) {
    wakeWriterOrReaders(state);
  }
  tsan::PostUnlock(this, tsan::kReadLock);
}

MOZ_COLD void mozilla::detail::RWLockImpl::readContended() {
  State state = SpinRead(mState);

  while (true) {
    // If we can read-lock it, lock it.
    if (IsReadLockable(state)) {
      if (mState.mValue.compare_exchange_weak(state, state + READ_LOCKED,
                                              std::memory_order_acquire,
                                              std::memory_order_relaxed)) {
        return;  // Locked!
      }
      continue;
    }

    // Check for overflow.
    MOZ_RELEASE_ASSERT(!HasReachedMaxReaders(state),
                       "too many active read locks on RWLock");

    // Make sure the readers waiting bit is set before we go to sleep.
    if (!HasReadersWaiting(state) &&
        !mState.mValue.compare_exchange_strong(state, state | READERS_WAITING,
                                               std::memory_order_relaxed,
                                               std::memory_order_relaxed)) {
      continue;
    }

    // Wait for the state to change.
    (void)mState.wait(state | READERS_WAITING);

    // Spin again after waking up.
    state = SpinRead(mState);
  }
}

bool mozilla::detail::RWLockImpl::tryWriteLock() {
  tsan::PreLock(this, tsan::kTryLock);
  bool locked = TryWriteLock(mState);
  tsan::PostTryLock(this, locked);
  return locked;
}

void mozilla::detail::RWLockImpl::writeLock() {
  tsan::PreLock(this);
  State expected = 0;
  if (!mState.mValue.compare_exchange_weak(expected, WRITE_LOCKED,
                                           std::memory_order_acquire,
                                           std::memory_order_relaxed)) {
    writeContended();
  }
  tsan::PostLock(this);
}

void mozilla::detail::RWLockImpl::writeUnlock() {
  tsan::PreUnlock(this);
  State state =
      mState.mValue.fetch_sub(WRITE_LOCKED, std::memory_order_release) -
      WRITE_LOCKED;

  MOZ_ASSERT(IsUnlocked(state));

  if (HasWritersWaiting(state) || HasReadersWaiting(state)) {
    wakeWriterOrReaders(state);
  }
  tsan::PostUnlock(this);
}

MOZ_COLD void mozilla::detail::RWLockImpl::writeContended() {
  State state = SpinWrite(mState);

  State otherWritersWaiting = 0;

  while (true) {
    // If it's unlocked, we try to lock it.
    if (IsUnlocked(state)) {
      if (mState.mValue.compare_exchange_weak(
              state, state | WRITE_LOCKED | otherWritersWaiting,
              std::memory_order_acquire, std::memory_order_relaxed)) {
        return;  // Locked!
      }
      continue;
    }

    // Set the waiting bit indicating that we're waiting on it.
    if (!HasWritersWaiting(state) &&
        !mState.mValue.compare_exchange_strong(state, state | WRITERS_WAITING,
                                               std::memory_order_relaxed,
                                               std::memory_order_relaxed)) {
      continue;
    }

    // Other writers might be waiting now too, so we should make sure we keep
    // that bit on once we manage lock it.
    otherWritersWaiting = WRITERS_WAITING;

    // Examine the notification counter before we check if `state` has changed,
    // to make sure we don't miss any notifications.
    State seq = mWriterNotify.mValue.load(std::memory_order_acquire);

    // Don't go to sleep if the lock has become available, or if the writers
    // waiting bit is no longer set.
    state = mState.mValue.load(std::memory_order_relaxed);
    if (IsUnlocked(state) || !HasWritersWaiting(state)) {
      continue;
    }

    // Wait for the state to change.
#ifdef MOZ_RWLOCK_COUNT_WRITERS
    mBlockedWriters.fetch_add(1, std::memory_order_relaxed);
#endif
    (void)mWriterNotify.wait(seq);
#ifdef MOZ_RWLOCK_COUNT_WRITERS
    mBlockedWriters.fetch_sub(1, std::memory_order_relaxed);
#endif

    // Spin again after waking up.
    state = SpinWrite(mState);
  }
}

// Wakes up waiting threads after unlocking.
//
// If both are waiting, this will wake up only one writer, but will fall back
// to waking up readers if there was no writer to wake up.
MOZ_COLD void mozilla::detail::RWLockImpl::wakeWriterOrReaders(State aState) {
  MOZ_ASSERT(IsUnlocked(aState));

  // The readers waiting bit might be turned on at any point now, since readers
  // will block when there's anything waiting. Writers will just lock the lock
  // though, regardless of the waiting bits, so we don't have to worry about
  // the writer waiting bit.
  //
  // If the lock gets locked in the meantime, we don't have to do anything,
  // because then the thread that locked the lock will take care of waking up
  // waiters when it unlocks.

  // If only writers are waiting, wake one of them up.
  if (aState == WRITERS_WAITING) {
    if (mState.mValue.compare_exchange_strong(
            aState, 0, std::memory_order_relaxed, std::memory_order_relaxed)) {
      wakeWriter();
      return;
    }
    // Maybe some readers are now waiting too. So, continue to the next `if`.
  }

  // If both writers and readers are waiting, leave the readers waiting and
  // only wake up one writer.
  if (aState == READERS_WAITING + WRITERS_WAITING) {
    // Acquire, so that wakeWriter() can't see a mBlockedWriters count from
    // before the unlock of a writer that has already left.
    if (!mState.mValue.compare_exchange_strong(aState, READERS_WAITING,
                                               std::memory_order_acquire,
                                               std::memory_order_relaxed)) {
      // The lock got locked. Not our problem anymore.
      return;
    }
    if (wakeWriter()) {
      return;
    }
    // No writers were actually blocked on the futex, so we continue to wake
    // up readers instead, since we can't be sure if we notified a writer.
    aState = READERS_WAITING;
  }

  // If readers are waiting, wake them all up.
  if (aState == READERS_WAITING) {
    if (mState.mValue.compare_exchange_strong(
            aState, 0, std::memory_order_relaxed, std::memory_order_relaxed)) {
      mState.wakeAll();
    }
  }
}

// This wakes one writer and returns true if we woke up a writer that was
// blocked on the futex, or if mBlockedWriters says such a writer may exist.
//
// If this returns false, it might still be the case that we notified a writer
// that was about to go to sleep.
bool mozilla::detail::RWLockImpl::wakeWriter() {
  mWriterNotify.mValue.fetch_add(1, std::memory_order_release);
#ifdef MOZ_RWLOCK_COUNT_WRITERS
  // Futex::wake() doesn't tell us whether it reached a writer, so we count the
  // writers going to sleep instead. A counted writer hasn't retried the lock
  // yet. It either takes the lock or finds it held, and only writers can lock
  // while READERS_WAITING is set, so whoever holds the lock sees that bit when
  // it unlocks.
  //
  // Read this first: the writer we wake takes itself off the count.
  bool blocked = mBlockedWriters.load(std::memory_order_relaxed) != 0;
  return mWriterNotify.wake() || blocked;
#else
  return mWriterNotify.wake();
#endif
}
