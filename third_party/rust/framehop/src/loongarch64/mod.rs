use gimli::{LoongArch, Register};

use crate::arch::Arch;
use crate::lr64::{Lr64Arch, UnwindRegsLr64};
use crate::{Cache, MayAllocateDuringUnwind, SharedCache, Unwinder};

/// The loongarch64 CPU architecture.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ArchLoongArch64;

impl Lr64Arch for ArchLoongArch64 {
    const RA: Register = LoongArch::RA;
    const SP: Register = LoongArch::SP;
    const FP: Register = LoongArch::FP;
    const UNWIND_REGS_NAME: &'static str = "UnwindRegsLoongArch64";
    const FRAME_POINTER_AT_CFA: bool = true;
}

impl Arch for ArchLoongArch64 {}

/// The registers used for unwinding on loongarch64: `ra` ($r1), `sp` ($r3) and `fp`
/// ($r22).
pub type UnwindRegsLoongArch64 = UnwindRegsLr64<ArchLoongArch64>;

/// The unwinder for the loongarch64 CPU architecture.
///
/// Type arguments:
///
///  - `D`: The type for unwind section data in the modules. See [`Module`](crate::Module).
pub type UnwinderLoongArch64<D> = Unwinder<ArchLoongArch64, D>;

/// The unwinder cache for the loongarch64 CPU architecture.
///
/// Type arguments:
///
///  - `P`: The [`AllocationPolicy`](crate::AllocationPolicy).
pub type CacheLoongArch64<P = MayAllocateDuringUnwind> = Cache<ArchLoongArch64, P>;

/// The shared rule cache for the loongarch64 CPU architecture. See
/// [`SharedCache`].
pub type SharedCacheLoongArch64 = SharedCache<ArchLoongArch64>;
