use gimli::{Register, MIPS};

use crate::arch::Arch;
use crate::lr64::{Lr64Arch, UnwindRegsLr64};
use crate::{Cache, MayAllocateDuringUnwind, SharedCache, Unwinder};

/// The mips64 CPU architecture, with the n64 ABI.
///
/// Only little-endian unwind information is supported.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ArchMips64;

impl Lr64Arch for ArchMips64 {
    const RA: Register = MIPS::RA;
    const SP: Register = MIPS::SP;
    const FP: Register = MIPS::FP;
    const UNWIND_REGS_NAME: &'static str = "UnwindRegsMips64";
    const FRAME_POINTER_AT_CFA: bool = false;
}

impl Arch for ArchMips64 {}

/// The registers used for unwinding on mips64: `ra` ($31), `sp` ($29) and `fp`
/// ($30).
pub type UnwindRegsMips64 = UnwindRegsLr64<ArchMips64>;

/// The unwinder for the mips64 CPU architecture.
///
/// Type arguments:
///
///  - `D`: The type for unwind section data in the modules. See [`Module`](crate::Module).
pub type UnwinderMips64<D> = Unwinder<ArchMips64, D>;

/// The unwinder cache for the mips64 CPU architecture.
///
/// Type arguments:
///
///  - `P`: The [`AllocationPolicy`](crate::AllocationPolicy).
pub type CacheMips64<P = MayAllocateDuringUnwind> = Cache<ArchMips64, P>;

/// The shared rule cache for the mips64 CPU architecture. See
/// [`SharedCache`].
pub type SharedCacheMips64 = SharedCache<ArchMips64>;
