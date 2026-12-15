use core::fmt::Debug;
use core::sync::atomic::{AtomicU8, Ordering};

use super::unwindregs::{UnwindRegsAarch64, ValExpressionValue, MAX_VAL_EXPRESSIONS};
use crate::atomic_word::AtomicWord;

/// A `DW_CFA_val_expression` rule of the form `[DW_OP_const4u <tag>; DW_OP_drop;]
/// DW_OP_breg<N> <offset>` (or `DW_OP_bregx <N> <offset>`): the value of `register`
/// is the value of register N plus `offset`, labelled with an optional 32-bit tag.
///
/// The tag doesn't change the value; DWARF consumers which don't know it ignore it.
/// Producers use it to say what the value means, for example Android's ART runtime
/// marks the dex pc of interpreter frames with the tag "DEX1".
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ValExpressionRuleAarch64 {
    /// The DWARF register number which the rule is for.
    pub register: u16,
    /// The constant which the expression pushes and drops before computing the value.
    pub tag: Option<u32>,
    /// The DWARF register number of the register which the value is based on.
    pub source: u16,
    /// The offset to add to the source register.
    pub offset: i64,
}

impl ValExpressionRuleAarch64 {
    /// Evaluate the rule with the register values of the frame which the rule belongs
    /// to. Returns `None` if the source register's value is unknown.
    #[inline]
    pub(crate) fn evaluate(&self, regs: &UnwindRegsAarch64) -> Option<ValExpressionValue> {
        let value = regs.get_reg(self.source)?.checked_add_signed(self.offset)?;
        Some(ValExpressionValue {
            register: self.register,
            tag: self.tag,
            value,
        })
    }
}

/// The val_expression rules of a CFI row, in the order in which the row lists them,
/// with the empty slots last.
pub type ValExpressionRulesAarch64 = [Option<ValExpressionRuleAarch64>; MAX_VAL_EXPRESSIONS];

/// The number of distinct val_expression rule lists a [`RuleTableAarch64`] can hold.
/// Cached rules refer to them with 4 bits, and 0 means "none". A Firefox process on
/// Android needs three: ART's dex pc in two different registers, and the shadow call
/// stack pointer.
const LIST_CAPACITY: usize = 15;

/// A table of the distinct val_expression rule lists which cached rules refer to by
/// index. The lists contain no addresses, so lists from all modules share the table.
///
/// The table has a fixed capacity, so interning never allocates. When it is full,
/// rows with new lists can't be cached, and their CFI rows are evaluated directly.
///
/// Threads intern lists at the same time, and interning never waits. Entries are only
/// added, never changed or removed. Each entry is claimed by one writer, written, and
/// then published as ready. A thread which finds an entry being written skips it, so
/// two threads which intern the same list at the same time can add it twice. This
/// costs capacity, but it never gives a wrong list.
#[derive(Default)]
pub struct RuleTableAarch64 {
    lists: [[[AtomicWord; RULE_WORDS]; MAX_VAL_EXPRESSIONS]; LIST_CAPACITY],
    states: [AtomicU8; LIST_CAPACITY],
}

/// The number of words of a packed `Option<ValExpressionRuleAarch64>`.
const RULE_WORDS: usize = 3;

/// The entry has no list. Entries after it are empty too.
const EMPTY: u8 = 0;
/// A writer claimed the entry and is writing its list.
const WRITING: u8 = 1;
/// The entry holds a list, which never changes again.
const READY: u8 = 2;

/// Pack a rule into words: the flags, register and source; the tag; the offset.
/// `None` packs into zeros.
fn rule_to_words(rule: Option<ValExpressionRuleAarch64>) -> [u64; RULE_WORDS] {
    let Some(rule) = rule else {
        return [0; RULE_WORDS];
    };
    let has_tag = rule.tag.is_some();
    [
        1 | (u64::from(has_tag) << 1)
            | (u64::from(rule.register) << 16)
            | (u64::from(rule.source) << 32),
        u64::from(rule.tag.unwrap_or(0)),
        rule.offset as u64,
    ]
}

/// The inverse of [`rule_to_words`].
fn rule_from_words(words: [u64; RULE_WORDS]) -> Option<ValExpressionRuleAarch64> {
    let [flags, tag, offset] = words;
    if flags & 1 == 0 {
        return None;
    }
    Some(ValExpressionRuleAarch64 {
        register: (flags >> 16) as u16,
        tag: (flags & 2 != 0).then_some(tag as u32),
        source: (flags >> 32) as u16,
        offset: offset as i64,
    })
}

impl RuleTableAarch64 {
    /// Returns the index of `list`, adding it if necessary: 0 for an empty list,
    /// otherwise 1 to 15. Returns `None` if the table is full.
    pub(crate) fn intern(&self, list: &ValExpressionRulesAarch64) -> Option<u8> {
        if list.iter().all(Option::is_none) {
            return Some(0);
        }
        for i in 0..LIST_CAPACITY {
            let mut state = self.states[i].load(Ordering::Acquire);
            if state == EMPTY {
                match self.states[i].compare_exchange(
                    EMPTY,
                    WRITING,
                    Ordering::Relaxed,
                    Ordering::Acquire,
                ) {
                    Ok(_) => {
                        self.store_list(i, list);
                        // Publish the list: readers which see READY with Acquire also
                        // see its words.
                        self.states[i].store(READY, Ordering::Release);
                        return Some(i as u8 + 1);
                    }
                    Err(current) => state = current,
                }
            }
            if state == READY && self.load_list(i) == *list {
                return Some(i as u8 + 1);
            }
            // WRITING: another thread is writing this entry, maybe with this same list.
            // Waiting for it could deadlock if it was interrupted or suspended, so skip it.
        }
        None
    }

    /// The list for an index which [`intern`](Self::intern) returned, other than 0.
    #[inline]
    pub(crate) fn get(&self, index: u8) -> ValExpressionRulesAarch64 {
        let i = usize::from(index) - 1;
        // The index is from `intern`, so the entry is READY. Loading the state with
        // Acquire orders the list's words after it, also on a thread which got the
        // index from a rule that another thread cached.
        if self.states[i].load(Ordering::Acquire) != READY {
            debug_assert!(false, "rule table entry {index} is not ready");
            return [None; MAX_VAL_EXPRESSIONS];
        }
        self.load_list(i)
    }

    fn store_list(&self, i: usize, list: &ValExpressionRulesAarch64) {
        for (rule, atomics) in list.iter().zip(&self.lists[i]) {
            for (word, atomic) in rule_to_words(*rule).into_iter().zip(atomics) {
                atomic.store(word);
            }
        }
    }

    /// Callers must have seen the entry as READY with Acquire ordering.
    fn load_list(&self, i: usize) -> ValExpressionRulesAarch64 {
        self.lists[i].each_ref().map(|atomics| {
            let words = atomics.each_ref().map(AtomicWord::load);
            rule_from_words(words)
        })
    }

    /// The number of lists in the table.
    #[cfg(test)]
    fn len(&self) -> usize {
        self.states
            .iter()
            .filter(|s| s.load(Ordering::Acquire) == READY)
            .count()
    }
}

impl Debug for RuleTableAarch64 {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        let mut list = f.debug_list();
        for i in 0..LIST_CAPACITY {
            if self.states[i].load(Ordering::Acquire) == READY {
                list.entry(&self.load_list(i));
            }
        }
        list.finish()
    }
}

#[cfg(test)]
mod test {
    use super::*;

    fn list(source: u16) -> ValExpressionRulesAarch64 {
        [
            Some(ValExpressionRuleAarch64 {
                register: 0,
                tag: Some(0x31584544),
                source,
                offset: 0,
            }),
            None,
        ]
    }

    #[test]
    fn test_rule_words_round_trip() {
        let rules = [
            None,
            Some(ValExpressionRuleAarch64 {
                register: u16::MAX,
                tag: Some(u32::MAX),
                source: u16::MAX,
                offset: i64::MIN,
            }),
            Some(ValExpressionRuleAarch64 {
                register: 0,
                tag: None,
                source: 0,
                offset: 0,
            }),
            Some(ValExpressionRuleAarch64 {
                register: 18,
                tag: Some(0),
                source: 31,
                offset: -8,
            }),
        ];
        for rule in rules {
            assert_eq!(rule_from_words(rule_to_words(rule)), rule);
        }
    }

    #[test]
    fn test_intern() {
        let table = RuleTableAarch64::default();
        assert_eq!(table.intern(&[None; MAX_VAL_EXPRESSIONS]), Some(0));
        assert_eq!(table.len(), 0);
        assert_eq!(table.intern(&list(22)), Some(1));
        assert_eq!(table.intern(&list(19)), Some(2));
        assert_eq!(table.intern(&list(22)), Some(1));
        assert_eq!(table.get(2), list(19));
        assert_eq!(table.len(), 2);
        for source in 0..13 {
            assert_eq!(table.intern(&list(100 + source)), Some(3 + source as u8));
        }
        assert_eq!(table.intern(&list(200)), None);
        // Lists which are already in the table can still be found.
        assert_eq!(table.intern(&list(19)), Some(2));
        assert_eq!(table.len(), LIST_CAPACITY);
    }
}
