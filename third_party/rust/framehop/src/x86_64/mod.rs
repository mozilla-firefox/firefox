mod arch;
mod dwarf;
mod instruction_analysis;
#[cfg(feature = "macho")]
mod macho;
#[cfg(feature = "pe")]
mod pe;
mod register_ordering;
pub(crate) mod unwind_rule;
mod unwindregs;

pub use arch::*;
pub use unwindregs::*;

use crate::{Cache, MayAllocateDuringUnwind, SharedCache, Unwinder};

/// The unwinder for the X86_64 CPU architecture.
///
/// Type arguments:
///
///  - `D`: The type for unwind section data in the modules. See [`Module`](crate::Module).
pub type UnwinderX86_64<D> = Unwinder<ArchX86_64, D>;

/// The unwinder cache for the X86_64 CPU architecture.
///
/// Type arguments:
///
///  - `P`: The [`AllocationPolicy`](crate::AllocationPolicy).
pub type CacheX86_64<P = MayAllocateDuringUnwind> = Cache<ArchX86_64, P>;

/// The shared rule cache for the X86_64 CPU architecture. See
/// [`SharedCache`].
pub type SharedCacheX86_64 = SharedCache<ArchX86_64>;
