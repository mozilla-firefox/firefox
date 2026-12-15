mod arch;
mod dwarf;
mod instruction_analysis;
#[cfg(feature = "macho")]
mod macho;
#[cfg(feature = "pe")]
mod pe;
mod rule_table;
pub(crate) mod unwind_rule;
mod unwindregs;

pub use arch::*;
pub use unwindregs::*;

use crate::{Cache, MayAllocateDuringUnwind, SharedCache, Unwinder};

/// The unwinder for the Aarch64 CPU architecture.
///
/// Type arguments:
///
///  - `D`: The type for unwind section data in the modules. See [`Module`](crate::Module).
pub type UnwinderAarch64<D> = Unwinder<ArchAarch64, D>;

/// The unwinder cache for the Aarch64 CPU architecture.
///
/// Type arguments:
///
///  - `P`: The [`AllocationPolicy`](crate::AllocationPolicy).
pub type CacheAarch64<P = MayAllocateDuringUnwind> = Cache<ArchAarch64, P>;

/// The shared rule cache for the Aarch64 CPU architecture. See
/// [`SharedCache`].
pub type SharedCacheAarch64 = SharedCache<ArchAarch64>;
