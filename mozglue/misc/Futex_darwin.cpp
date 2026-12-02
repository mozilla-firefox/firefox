/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/Futex.h"

#include <errno.h>
#include <time.h>

#include <algorithm>

#include <Availability.h>

// os_sync_wait_on_address is only available on macOS 14.4+, so we use the
// private __ulock_* API that it is built on top of on older versions.
// TODO: Remove me once our minimum supported macOS version is 14.4.
#if defined(XP_MACOSX) && __MAC_OS_X_VERSION_MIN_REQUIRED < 140400
#  define USE_ULOCK
#endif

#ifdef USE_ULOCK
extern "C" {
int __ulock_wait(uint32_t aOperation, void* aAddr, uint64_t aValue,
                 uint32_t aTimeoutUs);
int __ulock_wake(uint32_t aOperation, void* aAddr, uint64_t aWakeValue);
}

// From xnu's bsd/sys/ulock.h.
static constexpr uint32_t UL_COMPARE_AND_WAIT = 1;
static constexpr uint32_t ULF_WAKE_ALL = 0x00000100;
static constexpr uint32_t ULF_NO_ERRNO = 0x01000000;
#else
#  include <os/clock.h>
#  include <os/os_sync_wait_on_address.h>
#endif

namespace mozilla {

// Returns 0 on wake-up, or an errno value otherwise. A zero aTimeoutNs means
// waiting forever.
static int WaitOnAddress(std::atomic<uint32_t>* aAddr, uint32_t aExpected,
                         uint64_t aTimeoutNs) {
#ifdef USE_ULOCK
  uint32_t timeoutUs = 0;
  if (aTimeoutNs) {
    timeoutUs = static_cast<uint32_t>(
        std::min<uint64_t>((aTimeoutNs + 999) / 1000, UINT32_MAX));
  }
  int r = __ulock_wait(UL_COMPARE_AND_WAIT | ULF_NO_ERRNO, aAddr, aExpected,
                       timeoutUs);
  return r >= 0 ? 0 : -r;
#else
  int r = aTimeoutNs
              ? os_sync_wait_on_address_with_timeout(
                    aAddr, aExpected, sizeof(uint32_t),
                    OS_SYNC_WAIT_ON_ADDRESS_NONE, OS_CLOCK_MACH_ABSOLUTE_TIME,
                    aTimeoutNs)
              : os_sync_wait_on_address(aAddr, aExpected, sizeof(uint32_t),
                                        OS_SYNC_WAIT_ON_ADDRESS_NONE);
  return r >= 0 ? 0 : errno;
#endif
}

// Returns false if there were no waiters to wake up.
static bool WakeByAddress(std::atomic<uint32_t>* aAddr, bool aAll) {
#ifdef USE_ULOCK
  while (true) {
    int r = __ulock_wake(
        UL_COMPARE_AND_WAIT | ULF_NO_ERRNO | (aAll ? ULF_WAKE_ALL : 0), aAddr,
        0);
    if (r != -EINTR) {
      return r >= 0;
    }
  }
#else
  int r = aAll ? os_sync_wake_by_address_all(aAddr, sizeof(uint32_t),
                                             OS_SYNC_WAKE_BY_ADDRESS_NONE)
               : os_sync_wake_by_address_any(aAddr, sizeof(uint32_t),
                                             OS_SYNC_WAKE_BY_ADDRESS_NONE);
  return r == 0;
#endif
}

template <>
bool Futex::wait(uint32_t aExpected, const TimeDuration* aTimeout) {
  const bool hasDeadline = aTimeout && *aTimeout != TimeDuration::Forever();
  uint64_t deadlineNs = 0;
  if (hasDeadline) {
    double timeoutNs = std::max(aTimeout->ToMicroseconds(), 0.0) * 1000.0;
    uint64_t now = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    deadlineNs = timeoutNs >= double(UINT64_MAX - now)
                     ? UINT64_MAX
                     : now + static_cast<uint64_t>(timeoutNs);
  }

  while (true) {
    if (mValue.load(std::memory_order_relaxed) != aExpected) {
      return true;
    }

    uint64_t timeoutNs = 0;
    if (hasDeadline) {
      uint64_t now = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
      if (now >= deadlineNs) {
        return false;
      }
      timeoutNs = deadlineNs - now;
    }

    int err = WaitOnAddress(&mValue, aExpected, timeoutNs);
    // On timeout, loop around to re-check the deadline, since the timeout
    // might have been clamped or rounded.
    if (err == ETIMEDOUT || err == EINTR) {
      continue;
    }
    // Any other error is unexpected; treat it as a (spurious) wake-up to avoid
    // hanging.
    return true;
  }
}

template <>
bool Futex::wake() {
  return WakeByAddress(&mValue, false);
}

template <>
void Futex::wakeAll() {
  (void)WakeByAddress(&mValue, true);
}

template struct FutexImpl<uint32_t>;

}  // namespace mozilla
