#![doc = include_str!("../README.md")]
// This crate is empty on targets that it doesn't support, so that depending
// on it doesn't break the build there.
#![cfg(all(
    any(
        target_os = "macos",
        target_os = "linux",
        target_os = "android",
        target_os = "freebsd"
    ),
    any(
        target_arch = "aarch64",
        target_arch = "x86_64",
        target_arch = "riscv64",
        target_arch = "loongarch64",
        all(target_arch = "mips64", target_endian = "little")
    )
))]
// Inline assembly on mips64 is unstable. Only the tests use it.
#![cfg_attr(all(test, target_arch = "mips64"), feature(asm_experimental_arch))]
#![warn(missing_debug_implementations)]

#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
mod dynamic_linker;
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
mod elf;
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
mod elf_file;
#[cfg(target_os = "macos")]
mod macho;
mod module_data;
mod unwinder;

#[cfg(target_os = "macos")]
pub use unwinder::AddModuleError;
pub use unwinder::{Regs, Unwinder, Walker};
