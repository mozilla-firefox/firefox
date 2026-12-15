#![doc = include_str!("../Readme.md")]
#![cfg_attr(not(feature = "std"), no_std)]
#![warn(missing_docs)]

extern crate alloc;

mod add_signed;
mod arch;
mod atomic_word;
mod cache;
mod code_address;
mod display_utils;
mod dwarf;
mod error;
mod instruction_analysis;
mod lr64;
#[cfg(feature = "macho")]
mod macho;
#[cfg(feature = "pe")]
mod pe;
mod rule_cache;
mod unwind_result;
mod unwind_rule;
mod unwinder;

/// Types for unwinding on the aarch64 CPU architecture.
pub mod aarch64;
/// Types for unwinding on the loongarch64 CPU architecture.
pub mod loongarch64;
/// Types for unwinding on the little-endian mips64 CPU architecture.
pub mod mips64;
/// Types for unwinding on the riscv64 CPU architecture.
pub mod riscv64;
/// Types for unwinding on the x86_64 CPU architecture.
pub mod x86_64;

pub use arch::Arch;
pub use cache::{
    AllocationPolicy, Cache, MayAllocateDuringUnwind, MustNotAllocateDuringUnwind, SharedCache,
};
pub use code_address::FrameAddress;
pub use error::Error;
pub use rule_cache::CacheStats;
pub use unwinder::{
    ExplicitModuleSectionInfo, Module, ModuleSectionInfo, UnwindIterator, Unwinder,
};

/// The native CPU architecture.
#[cfg(target_arch = "aarch64")]
pub type ArchNative = aarch64::ArchAarch64;
/// The unwind registers type for the native CPU architecture.
#[cfg(target_arch = "aarch64")]
pub type UnwindRegsNative = aarch64::UnwindRegsAarch64;

/// The native CPU architecture.
#[cfg(target_arch = "x86_64")]
pub type ArchNative = x86_64::ArchX86_64;
/// The unwind registers type for the native CPU architecture.
#[cfg(target_arch = "x86_64")]
pub type UnwindRegsNative = x86_64::UnwindRegsX86_64;

/// The native CPU architecture.
#[cfg(target_arch = "riscv64")]
pub type ArchNative = riscv64::ArchRiscv64;
/// The unwind registers type for the native CPU architecture.
#[cfg(target_arch = "riscv64")]
pub type UnwindRegsNative = riscv64::UnwindRegsRiscv64;

/// The native CPU architecture.
#[cfg(target_arch = "loongarch64")]
pub type ArchNative = loongarch64::ArchLoongArch64;
/// The unwind registers type for the native CPU architecture.
#[cfg(target_arch = "loongarch64")]
pub type UnwindRegsNative = loongarch64::UnwindRegsLoongArch64;

/// The native CPU architecture.
#[cfg(all(target_arch = "mips64", target_endian = "little"))]
pub type ArchNative = mips64::ArchMips64;
/// The unwind registers type for the native CPU architecture.
#[cfg(all(target_arch = "mips64", target_endian = "little"))]
pub type UnwindRegsNative = mips64::UnwindRegsMips64;

/// The unwinder cache for the native CPU architecture.
#[cfg(any(
    target_arch = "aarch64",
    target_arch = "x86_64",
    target_arch = "riscv64",
    target_arch = "loongarch64",
    all(target_arch = "mips64", target_endian = "little")
))]
pub type CacheNative<P = MayAllocateDuringUnwind> = Cache<ArchNative, P>;
/// The shared rule cache type for the native CPU architecture.
#[cfg(any(
    target_arch = "aarch64",
    target_arch = "x86_64",
    target_arch = "riscv64",
    target_arch = "loongarch64",
    all(target_arch = "mips64", target_endian = "little")
))]
pub type SharedCacheNative = SharedCache<ArchNative>;
/// The unwinder type for the native CPU architecture.
#[cfg(any(
    target_arch = "aarch64",
    target_arch = "x86_64",
    target_arch = "riscv64",
    target_arch = "loongarch64",
    all(target_arch = "mips64", target_endian = "little")
))]
pub type UnwinderNative<D> = Unwinder<ArchNative, D>;
