use crate::error::Error;
use crate::rule_cache::RuleWords;

pub trait UnwindRule: Copy + core::fmt::Debug {
    type UnwindRegs;

    /// Storage for the parts of cached rules which don't fit into the rules. It
    /// lives in the [`SharedCache`](crate::cache::SharedCache) and is allocated with
    /// it, so unwinding doesn't need to allocate. Threads add to it at the same time,
    /// so adding must not wait.
    type RuleTable: Default + Send + Sync;

    /// The 64-bit words which the rule cache stores the rule in.
    type Words: RuleWords;

    /// Pack the rule into words, which [`from_words`](Self::from_words) turns back
    /// into the same rule.
    fn to_words(self) -> Self::Words;

    /// Unpack words which [`to_words`](Self::to_words) returned. Returns `None` for
    /// words which no rule packs into.
    fn from_words(words: Self::Words) -> Option<Self>;

    fn exec<F>(
        self,
        table: &Self::RuleTable,
        is_first_frame: bool,
        regs: &mut Self::UnwindRegs,
        read_stack: &mut F,
    ) -> Result<Option<u64>, Error>
    where
        F: FnMut(u64) -> Result<u64, ()>;

    fn rule_for_stub_functions() -> Self;
    fn rule_for_function_start() -> Self;
    fn fallback_rule() -> Self;
}

/// Packs the variant tag and up to three 16-bit fields of a rule enum into a word,
/// for [`UnwindRule::to_words`].
#[inline(always)]
pub(crate) fn pack_fields(tag: u16, fields: [u16; 3]) -> u64 {
    u64::from(tag)
        | (u64::from(fields[0]) << 16)
        | (u64::from(fields[1]) << 32)
        | (u64::from(fields[2]) << 48)
}

/// The inverse of [`pack_fields`].
#[inline(always)]
pub(crate) fn unpack_fields(word: u64) -> (u16, [u16; 3]) {
    (
        word as u16,
        [
            (word >> 16) as u16,
            (word >> 32) as u16,
            (word >> 48) as u16,
        ],
    )
}

/// Packs two bytes into one 16-bit field.
#[inline(always)]
pub(crate) fn pack_bytes(low: u8, high: u8) -> u16 {
    u16::from(low) | (u16::from(high) << 8)
}

/// The inverse of [`pack_bytes`].
#[inline(always)]
pub(crate) fn unpack_bytes(field: u16) -> (u8, u8) {
    (field as u8, (field >> 8) as u8)
}
