/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "jit/Linker.h"
#include "jit/MacroAssembler.h"
#include "js/GCAPI.h"
#include "jsapi-tests/tests.h"
#include "jsapi-tests/testsJit.h"

#include "jit/MacroAssembler-inl.h"

using namespace js;
using namespace js::jit;

// Test that execution can't continue past masm.crash(), even if a signal
// handler returns. See bug 2095633.

#if defined(XP_UNIX) && !defined(JS_SIMULATOR)

#  include <signal.h>
#  include <sys/resource.h>
#  include <sys/wait.h>
#  include <unistd.h>

// Mimics crash reporters such as Breakpad, which restore the default handler
// and return, relying on the faulting instruction being executed again.
static void ReturningCrashHandler(int signum, siginfo_t* info, void* context) {
  struct sigaction dfl = {};
  dfl.sa_handler = SIG_DFL;
  sigemptyset(&dfl.sa_mask);
  sigaction(signum, &dfl, nullptr);
}

#  if defined(XP_DARWIN)
// On macOS, wasm traps are handled with Mach exception ports instead of a
// signal handler.
#  elif defined(__mips__) || defined(__loongarch__)
static const int WasmTrapSignal = SIGFPE;
#  else
static const int WasmTrapSignal = SIGILL;
#  endif

BEGIN_TEST(testJitCrash_isNotResumable) {
  TempAllocator tempAlloc(&cx->tempLifoAlloc());
  JitContext jcx(cx);
  StackMacroAssembler masm(cx, tempAlloc);
  AutoCreatedBy acb(masm, __func__);

#  if defined(JS_CODEGEN_ARM64)
  masm.SetStackPointer64(sp);
#  endif
  masm.crash();
  masm.abiret();
#  if defined(JS_CODEGEN_ARM64)
  masm.SetStackPointer64(PseudoStackPointer64);
#  endif
  CHECK(!masm.oom());

  JitCode* code = nullptr;
  {
    Linker linker(masm);
    code = linker.newCode(cx, CodeKind::Other);
  }
  CHECK(code);

  JS::AutoSuppressGCAnalysis suppress;
  EnterTest test = code->as<EnterTest>();

#  if !defined(XP_DARWIN)
  // Leave the wasm trap signal to WasmTrapHandler so that we also test that it
  // forwards signals for non-wasm code.
  struct sigaction wasmTrapAction;
  CHECK(sigaction(WasmTrapSignal, nullptr, &wasmTrapAction) == 0);
  CHECK(wasmTrapAction.sa_handler != SIG_DFL &&
        wasmTrapAction.sa_handler != SIG_IGN);
#  endif

  pid_t pid = fork();
  CHECK(pid >= 0);
  if (pid == 0) {
    // We're in the child process. Disable core dumps.
    struct rlimit noCoreDump = {0, 0};
    setrlimit(RLIMIT_CORE, &noCoreDump);

    // Fail with SIGALRM after 30 seconds instead of hanging if a handler keeps
    // resuming the trapping instruction.
    alarm(30);

    // Install our signal handler.
    struct sigaction sa = {};
    sa.sa_sigaction = ReturningCrashHandler;
    sa.sa_flags = SA_SIGINFO;
    sigemptyset(&sa.sa_mask);
    sigaction(SIGTRAP, &sa, nullptr);
#  if defined(XP_DARWIN)
    sigaction(SIGILL, &sa, nullptr);
#  endif

    test();
    _exit(0);  // We shouldn't get here.
  }

  // In the parent process, verify the child process terminated with SIGILL or
  // SIGTRAP. ASan's signal handler reports the crash and exits with a non-zero
  // status instead.
  int status = 0;
  CHECK(waitpid(pid, &status, 0) == pid);
#  ifdef MOZ_ASAN
  CHECK(WIFEXITED(status) || WIFSIGNALED(status));
  if (WIFEXITED(status)) {
    CHECK(WEXITSTATUS(status) != 0);
    return true;
  }
#  endif
  CHECK(WIFSIGNALED(status));
  CHECK(WTERMSIG(status) == SIGILL || WTERMSIG(status) == SIGTRAP);
  return true;
}
END_TEST(testJitCrash_isNotResumable)

#endif
