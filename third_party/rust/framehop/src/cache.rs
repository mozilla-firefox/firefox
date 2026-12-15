use alloc::boxed::Box;
use alloc::sync::Arc;

use crate::arch::Arch;
use crate::dwarf::RuleTable;
use crate::rule_cache::RuleCache;

pub use crate::rule_cache::CacheStats;

/// A trait which lets you opt into allocation-free unwinding. The two implementations of
/// this trait are [`MustNotAllocateDuringUnwind`] and [`MayAllocateDuringUnwind`].
///
/// This trait is sealed: it cannot be implemented outside of this crate.
pub trait AllocationPolicy: sealed::AllocationPolicySealed {}

pub(crate) mod sealed {
    /// The storage which DWARF CFI evaluation uses. This is a separate trait so that
    /// gimli's types are not part of the public API.
    pub trait AllocationPolicySealed {
        type GimliUnwindContextStorage<R: gimli::ReaderOffset>: gimli::UnwindContextStorage<R>;
        type GimliEvaluationStorage<R: gimli::Reader>: gimli::EvaluationStorage<R>;
    }
}

/// Require allocation-free unwinding. This is one of the two [`AllocationPolicy`]
/// implementations.
///
/// Using this means that the unwinder cache takes up more memory, because it preallocates
/// space for DWARF CFI unwind table row evaluation and for DWARF CFI expression evaluation.
/// And because those preallocations are of a fixed size, it is possible that this fixed
/// size is not large enough for certain DWARF unwinding tasks.
pub struct MustNotAllocateDuringUnwind;

/// The gimli storage of [`MustNotAllocateDuringUnwind`].
pub struct StoreOnStack;

impl<RO: gimli::ReaderOffset> gimli::UnwindContextStorage<RO> for StoreOnStack {
    type Rules = [(gimli::Register, gimli::RegisterRule<RO>); 192];
    type Stack = [gimli::UnwindTableRow<RO, Self>; 4];
}

impl<R: gimli::Reader> gimli::EvaluationStorage<R> for StoreOnStack {
    type Stack = [gimli::Value; 64];
    type ExpressionStack = [(R, R); 4];
    type Result = [gimli::Piece<R>; 1];
}

impl AllocationPolicy for MustNotAllocateDuringUnwind {}
impl sealed::AllocationPolicySealed for MustNotAllocateDuringUnwind {
    type GimliUnwindContextStorage<R: gimli::ReaderOffset> = StoreOnStack;
    type GimliEvaluationStorage<R: gimli::Reader> = StoreOnStack;
}

/// Allow allocation during unwinding. This is one of the two [`AllocationPolicy`]
/// implementations.
///
/// This is the preferred policy because it saves memory and places no limitations on
/// DWARF CFI evaluation.
pub struct MayAllocateDuringUnwind;
impl AllocationPolicy for MayAllocateDuringUnwind {}
impl sealed::AllocationPolicySealed for MayAllocateDuringUnwind {
    type GimliUnwindContextStorage<R: gimli::ReaderOffset> = gimli::StoreOnHeap;
    type GimliEvaluationStorage<R: gimli::Reader> = gimli::StoreOnHeap;
}

/// The rules which unwinding derives from unwind information, shared by any number of
/// [`Cache`]s, also on different threads at the same time.
///
/// It holds a lossy cache of the unwind rule for each address seen before, and a table
/// of the parts of rules which don't fit into a rule. Using it never waits for another
/// thread: a lookup which overlaps an insert into the same slot is a miss, and an
/// insert which overlaps another insert into that slot is dropped. This makes it usable
/// from signal handlers and from threads which have suspended other threads.
///
/// The rule cache has 16381 slots, of 32 bytes each on x86_64, riscv64, loongarch64
/// and mips64, and 40 bytes each on aarch64: 512 KiB and 640 KiB in total.
pub struct SharedCache<A: Arch> {
    pub(crate) rule_cache: RuleCache<A::UnwindRule>,
    pub(crate) rule_table: RuleTable<A>,
}

impl<A: Arch> SharedCache<A> {
    /// Create an empty shared cache.
    pub fn new() -> Self {
        Self {
            rule_cache: RuleCache::new(),
            rule_table: Default::default(),
        }
    }
}

impl<A: Arch> Default for SharedCache<A> {
    fn default() -> Self {
        Self::new()
    }
}

/// The parts of a [`Cache`] which only its own unwinding uses and writes to.
///
/// It is aligned to 128 bytes, so that it fills whole cache lines. The statistics are
/// written on every lookup, and caches which are used on different threads, and whose
/// memory is next to each other, would otherwise write to the same cache line.
#[repr(align(128))]
pub(crate) struct LocalCache<P: AllocationPolicy> {
    pub(crate) stats: CacheStats,
    pub(crate) gimli_unwind_context:
        gimli::UnwindContext<usize, P::GimliUnwindContextStorage<usize>>,
}

/// The unwinder cache. This needs to be created upfront before unwinding. During
/// unwinding, the unwinder needs exclusive access to this cache.
///
/// A single unwinder cache can be used with multiple unwinders alternatingly. Unwinders
/// which have clones of the same [`Module`](crate::Module) share the cached rules for
/// that module's addresses.
///
/// The cache holds the unwind context which gimli needs for DWARF CFI evaluation, and
/// a reference to a [`SharedCache`] with the rules for addresses seen before. Caches
/// which are made with [`with_shared`](Self::with_shared) share those rules with each
/// other, so that unwinding on several threads at the same time needs only one copy.
///
/// Type arguments:
///
///  - `A`: The CPU [`Arch`].
///  - `P`: The [`AllocationPolicy`].
pub struct Cache<A: Arch, P: AllocationPolicy = MayAllocateDuringUnwind> {
    pub(crate) local: Box<LocalCache<P>>,
    pub(crate) shared: Arc<SharedCache<A>>,
}

impl<A: Arch> Cache<A, MayAllocateDuringUnwind> {
    /// Create a new cache which may allocate during unwinding. For a cache with
    /// another [`AllocationPolicy`], use [`Default::default`].
    pub fn new() -> Self {
        Self::default()
    }
}

impl<A: Arch, P: AllocationPolicy> Default for Cache<A, P> {
    /// Create a cache with its own [`SharedCache`].
    fn default() -> Self {
        Self::with_shared(Arc::new(SharedCache::new()))
    }
}

impl<A: Arch, P: AllocationPolicy> Cache<A, P> {
    /// Create a cache which uses, and adds to, the rules in `shared`.
    pub fn with_shared(shared: Arc<SharedCache<A>>) -> Self {
        Self {
            local: Box::new(LocalCache {
                stats: CacheStats::new(),
                gimli_unwind_context: gimli::UnwindContext::new_in(),
            }),
            shared,
        }
    }

    /// The shared rules which this cache uses.
    pub fn shared(&self) -> &Arc<SharedCache<A>> {
        &self.shared
    }

    /// Returns a snapshot of the usage statistics of the lookups through this cache.
    pub fn stats(&self) -> CacheStats {
        self.local.stats
    }
}
