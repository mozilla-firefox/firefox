use alloc::boxed::Box;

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

/// The unwinder cache. This needs to be created upfront before unwinding. During
/// unwinding, the unwinder needs exclusive access to this cache.
///
/// A single unwinder cache can be used with multiple unwinders alternatingly. Unwinders
/// which have clones of the same [`Module`](crate::Module) share the cached rules for
/// that module's addresses.
///
/// The cache stores unwind rules for addresses it has seen before, and it stores the
/// unwind context which gimli needs for DWARF CFI evaluation. The rule cache has
/// 16381 slots, of 24 bytes each on x86_64 and 32 bytes each on aarch64: 384 KiB and
/// 512 KiB in total.
///
/// Type arguments:
///
///  - `A`: The CPU [`Arch`].
///  - `P`: The [`AllocationPolicy`].
pub struct Cache<A: Arch, P: AllocationPolicy = MayAllocateDuringUnwind> {
    pub(crate) gimli_unwind_context:
        Box<gimli::UnwindContext<usize, P::GimliUnwindContextStorage<usize>>>,
    pub(crate) rule_cache: RuleCache<A::UnwindRule>,
    pub(crate) rule_table: RuleTable<A>,
}

impl<A: Arch> Cache<A, MayAllocateDuringUnwind> {
    /// Create a new cache which may allocate during unwinding. For a cache with
    /// another [`AllocationPolicy`], use [`Default::default`].
    pub fn new() -> Self {
        Self::default()
    }
}

impl<A: Arch, P: AllocationPolicy> Default for Cache<A, P> {
    fn default() -> Self {
        Self {
            gimli_unwind_context: Box::new(gimli::UnwindContext::new_in()),
            rule_cache: RuleCache::new(),
            rule_table: Default::default(),
        }
    }
}

impl<A: Arch, P: AllocationPolicy> Cache<A, P> {
    /// Returns a snapshot of the cache usage statistics.
    pub fn stats(&self) -> CacheStats {
        self.rule_cache.stats()
    }
}
