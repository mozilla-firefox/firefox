# framehop-in-process

This crate lets you do "in-process" stack walking, i.e. it helps you collect the
native stacks of threads that run in the same process as the unwinder. It was
created for use in the Gecko profiler (the built-in profiler in Firefox).

It is a wrapper around [framehop](https://crates.io/crates/framehop).
Framehop needs a list of modules and unwind information, and a function
that reads stack memory. This crate provides the right APIs to safely do this
for the in-process case.

## Supported targets

At the moment, framehop-in-process supports `aarch64` and `x86_64` on macOS,
Linux, Android and FreeBSD. It also supports `riscv64`, `loongarch64` and
little-endian `mips64` on Linux. These three are built but never tested. 32-bit targets and Windows are not
supported.

## Functionality

- Keeping track of modules: We need to list the loaded modules, and notice
  when the list changes. On macOS, you pass in the images from dyld's add and
  remove callbacks. On Linux, Android and FreeBSD, the crate copies the dynamic
  linker's module list. It notices loads and unloads cheaply: with glibc, on
  FreeBSD, and with bionic from Android 11 (API level 30), it compares the
  dynamic linker's load counters. Without them, it rescans at most every 100 ms.
- Safe stackwalking while a library is being unloaded: On Linux, Android and FreeBSD, `dlclose`
  can unmap a library at any time, and there is no notification. So walks never
  read a loaded library's memory. The crate reads unwind information from its
  own read-only mapping of each library's file, and keeps that mapping until
  the next module scan has seen the library disappear. An unloaded library can give
  wrong frames, but never a crash.
- No allocation and no locks during a walk: The suspended thread may hold
  the malloc lock or any other lock. A walk only reads the module list and
  the stack you pass in, and updates its own cache.
- Walks and module list changes on any thread: All methods take
  `&Unwinder`. Each walker uses the module list as it was when the walker was
  made, so changes don't wait for walks, and walks don't wait for changes.
- JIT code: You can add code ranges that aren't part of a module, together with
  unwinding information for them in the `.eh_frame` format.

Unlike the `backtrace` crate, this crate walks the stacks of other threads, and
the walk can run while the thread is suspended at any instruction.

No symbol resolution: This crate only reports addresses, no strings. If you
record the module list, with each module's path, address range and
build ID, then you can look up the addresses later, for example with the `wholesym`
crate.

## Example

A sampler thread on Linux, Android or FreeBSD takes a sample like this. Suspending the
thread and reading its registers is up to you. A common way is to send the
thread a signal, and to have the signal handler copy the registers out of its
`ucontext_t` and wait until the sampler is done.

```rust,ignore
use std::sync::LazyLock;

use framehop_in_process::{Regs, Unwinder};

static UNWINDER: LazyLock<Unwinder> = LazyLock::new(Unwinder::new);

/// Takes one sample of `thread`. Runs on the sampler thread.
fn sample(thread: &SampledThread, pcs: &mut [usize], sps: &mut [usize]) -> usize {
    // 1. Pick up the libraries that were loaded or unloaded since the last
    //    sample. This takes the dynamic linker's lock and allocates, so
    //    don't do it while a thread is suspended.
    // SAFETY: the sampler thread is never inside dlopen or dlclose.
    unsafe { UNWINDER.refresh_modules() };

    // 2. Make the walker before suspending the thread. This may allocate.
    let mut walker = UNWINDER.walker();
    let suspended = thread.suspend(); // Your code.
    let regs = Regs::new(suspended.pc, suspended.lr, suspended.sp, suspended.fp);
    // The stack from the thread's stack pointer to its stack base.
    let stack: std::ops::Range<*const usize> = suspended.stack();

    // 3. Walk. This doesn't allocate, free or take locks.
    // SAFETY: the thread's stack stays mapped while the thread is suspended.
    let count = unsafe { walker.walk_stack_and_collect(&regs, stack, pcs, sps) };
    thread.resume();

    // 4. Drop the walker after resuming the thread.
    drop(walker);
    count
}
```

`pcs[0]` is the thread's instruction pointer, and the other entries are return
addresses, from the innermost frame to the outermost.

On `x86_64`, `Regs::new` takes the instruction pointer, the stack pointer and the
frame pointer. On `riscv64`, `loongarch64` and `mips64`, it takes the same registers as on
`aarch64`: the program counter, the return address register `ra`, the stack
pointer and the frame pointer.

## Walking on several threads at the same time

Any thread can make a walker and walk, also while other threads walk or
change the module list. Each walker has its own cache, which holds about
25 KiB of scratch memory. The cached unwind rules, of 512 KiB or more, are
shared by all walkers of an unwinder. The unwinder keeps 4 caches, so making
a walker only allocates if more than 4 walkers exist at the same time.

To walk the current thread's stack, for example to capture a backtrace, make
a walker, walk and drop it. No other thread needs to be stopped.

## macOS

On macOS, register callbacks with `_dyld_register_func_for_add_image` and
`_dyld_register_func_for_remove_image`, and call
`Unwinder::add_module_macho` and `Unwinder::remove_module_macho` from them.
Walks read unwind information from the loaded images. So
`remove_module_macho` waits until the walkers that were made before it are
dropped. Don't hold a walker while waiting for a thread that may be unloading
an image. There is no module refresh on macOS, so skip step 1 of the example.

## JIT code

`Unwinder::add_code_range_with_eh_frame` adds a range of generated code, with
an `.eh_frame` section that describes how to unwind it. One set of unwind rules
can cover the whole range, if all the generated code uses the same frame
layout. `Unwinder::remove_code_range` removes the range again.

## Running the tests

`cargo test` runs the tests. The tests that load and unload a library need a
library to load. `scripts/test.sh` builds it and runs all tests:

```sh
scripts/test.sh
```

## License

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE) or
  <http://www.apache.org/licenses/LICENSE-2.0>)
- MIT license ([LICENSE-MIT](LICENSE-MIT) or <http://opensource.org/licenses/MIT>)

at your option.

Unless you explicitly state otherwise, any contribution intentionally submitted
for inclusion in the work by you, as defined in the Apache-2.0 license, shall
be dual licensed as above, without any additional terms or conditions.
