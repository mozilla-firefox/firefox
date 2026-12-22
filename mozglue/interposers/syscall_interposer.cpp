/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/*
 * TSan defers asynchronous signals until the receiving thread runs intercepted
 * code, but it does not intercept syscall(). Threads that block through raw
 * futex syscalls (Rust's std, GLib) would never run a signal handler while
 * waiting, which deadlocks the profiler's signal-based sampler. Report those
 * waits to TSan as blocking calls.
 *
 * Futex waits made with an inline syscall instruction (inline asm, or crates
 * like rustix with its linux_raw backend) never reach this interposer, and
 * still deadlock the sampler. Those need fixing at the call site, e.g. by
 * calling __sanitizer_syscall_pre/post_futex there.
 */

#include <atomic>
#include <cerrno>
#include <cstdarg>

#include <sanitizer/linux_syscall_hooks.h>
#include <sys/syscall.h>
#include <unistd.h>

#include "InterposerHelper.h"
#include "mozilla/Attributes.h"

using SyscallFn = long (*)(long, ...);

// Not a function-local static: its initialization guard can wait on a futex
// through syscall(), which would recurse into this interposer.
static std::atomic<SyscallFn> sRealSyscall{nullptr};

static SyscallFn RealSyscall() {
  SyscallFn fn = sRealSyscall.load(std::memory_order_relaxed);
  if (!fn) {
    fn = get_real_symbol<SyscallFn>("syscall", &syscall);
    sRealSyscall.store(fn, std::memory_order_relaxed);
  }
  return fn;
}

extern "C" {
// Between the pre and post hooks, TSan considers the thread blocked and runs a
// signal handler as soon as the signal arrives. An instrumented memory access
// in that window can be interrupted while the TSan runtime is in an
// inconsistent state, failing its checks in the handler.
MOZ_TSAN_IGNORE MFBT_API long syscall(long aNumber, ...) {
  // Linux syscalls take at most six arguments, so read all six, as glibc's
  // syscall() does. Reading unpassed ones is UB but harmless on x86_64 and
  // aarch64 Linux, and the kernel ignores unused ones. Sanitizer hooks called
  // here must ignore them too.
  va_list ap;
  va_start(ap, aNumber);
  long a1 = va_arg(ap, long);
  long a2 = va_arg(ap, long);
  long a3 = va_arg(ap, long);
  long a4 = va_arg(ap, long);
  long a5 = va_arg(ap, long);
  long a6 = va_arg(ap, long);
  va_end(ap);

  SyscallFn real = RealSyscall();
  if (aNumber != SYS_futex) {
    return real(aNumber, a1, a2, a3, a4, a5, a6);
  }

  __sanitizer_syscall_pre_futex(a1, a2, a3, a4, a5, a6);
  long result = real(SYS_futex, a1, a2, a3, a4, a5, a6);
  int savedErrno = errno;
  __sanitizer_syscall_post_futex(result, a1, a2, a3, a4, a5, a6);
  errno = savedErrno;
  return result;
}
}
