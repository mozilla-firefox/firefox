/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "gtest/gtest.h"

#include <signal.h>
#include <sys/resource.h>
#include <tuple>
#include <unistd.h>

#include "breakpad-client/linux/handler/exception_handler.h"

#if defined(__i386__) || defined(__x86_64__)
namespace {

// Crash handler that just logs on stderr and moves on.
bool HandleCrashNoop(const void*, size_t, void*) {
  static const char kMsg[] = "breakpad-handled\n";
  std::ignore = write(STDERR_FILENO, kMsg, sizeof(kMsg) - 1);
  return true;
}

// Install the noop handler.
void InstallHandler() {
  struct rlimit noCore = {0, 0};
  setrlimit(RLIMIT_CORE, &noCore);
  (new google_breakpad::ExceptionHandler(
       google_breakpad::MinidumpDescriptor("/tmp"), nullptr, nullptr, nullptr,
       true, -1))
      ->set_crash_handler(HandleCrashNoop);
}

void ClearSiginfoFlag() {
  struct sigaction action;
  sigaction(SIGTRAP, nullptr, &action);
  action.sa_flags &= ~SA_SIGINFO;
  sigaction(SIGTRAP, &action, nullptr);
}

void Int3() { asm volatile("int3"); }

}  // namespace

TEST(LinuxExceptionHandler, BreakpointIsFatal)
{
  EXPECT_EXIT(
      {
        InstallHandler();
        Int3();
      },
      testing::KilledBySignal(SIGTRAP), "breakpad-handled");
}

TEST(LinuxExceptionHandler, RaisedTrapIsFatal)
{
  EXPECT_EXIT(
      {
        InstallHandler();
        raise(SIGTRAP);
      },
      testing::KilledBySignal(SIGTRAP), "breakpad-handled");
}

TEST(LinuxExceptionHandler, BreakpointWithoutSiginfoIsFatal)
{
  EXPECT_EXIT(
      {
        InstallHandler();
        ClearSiginfoFlag();
        Int3();
      },
      testing::KilledBySignal(SIGTRAP), "breakpad-handled");
}
#endif
