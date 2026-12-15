use gimli::{Register, RiscV};

use crate::arch::Arch;
use crate::lr64::{Lr64Arch, UnwindRegsLr64};
use crate::{Cache, MayAllocateDuringUnwind, SharedCache, Unwinder};

/// The riscv64 CPU architecture.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ArchRiscv64;

impl Lr64Arch for ArchRiscv64 {
    const RA: Register = RiscV::RA;
    const SP: Register = RiscV::SP;
    const FP: Register = RiscV::S0;
    const UNWIND_REGS_NAME: &'static str = "UnwindRegsRiscv64";
    const FRAME_POINTER_AT_CFA: bool = true;
}

impl Arch for ArchRiscv64 {}

/// The registers used for unwinding on riscv64: `ra` (x1), `sp` (x2) and `fp` (s0, x8).
pub type UnwindRegsRiscv64 = UnwindRegsLr64<ArchRiscv64>;

/// The unwinder for the riscv64 CPU architecture.
///
/// Type arguments:
///
///  - `D`: The type for unwind section data in the modules. See [`Module`](crate::Module).
pub type UnwinderRiscv64<D> = Unwinder<ArchRiscv64, D>;

/// The unwinder cache for the riscv64 CPU architecture.
///
/// Type arguments:
///
///  - `P`: The [`AllocationPolicy`](crate::AllocationPolicy).
pub type CacheRiscv64<P = MayAllocateDuringUnwind> = Cache<ArchRiscv64, P>;

/// The shared rule cache for the riscv64 CPU architecture. See
/// [`SharedCache`].
pub type SharedCacheRiscv64 = SharedCache<ArchRiscv64>;
