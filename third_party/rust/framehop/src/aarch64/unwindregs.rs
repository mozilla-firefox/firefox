use core::fmt::Debug;

use crate::add_signed::checked_add_signed;
use crate::display_utils::HexNum;

/// The registers used for unwinding on Aarch64. Return addresses only need lr (x30),
/// sp (x31), and fp (x29).
///
/// The callee-saved registers x19 - x28 are tracked as well, each with a value or as
/// unknown. They start out as unknown; see
/// [`set_callee_saved_from_sample`](UnwindRegsAarch64::set_callee_saved_from_sample).
/// Each unwind step restores them for the caller frame, using the CFI of the stepped
/// frame. A register becomes unknown if the frame was unwound without CFI (e.g. with
/// frame pointer unwinding), because the callee may have clobbered it.
///
/// These registers are needed for unwinding through code whose CFI refers to them,
/// for example the Android ART nterp interpreter, and for computing the values of
/// `DW_CFA_val_expression` rules ([`UnwindRegsAarch64::val_expression_values`]), which
/// ART uses to mark the dex pc of interpreter frames. Supplying their sampled values
/// is optional: the CFI of inner frames often restores them.
///
/// We also have a [`PtrAuthMask`] which allows stripping off the pointer authentication
/// hash bits from the return address when unwinding through libraries which use pointer
/// authentication, e.g. in system libraries on macOS.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct UnwindRegsAarch64 {
    lr_mask: PtrAuthMask,
    lr: u64,
    sp: u64,
    fp: u64,
    /// Values of x19 - x28. Entries whose bit is not set in `callee_saved_known` are zero.
    callee_saved: [u64; CALLEE_SAVED_COUNT],
    /// Bit i is set if the value of x(19 + i) is known.
    callee_saved_known: u16,
    val_expressions: [Option<ValExpressionValue>; MAX_VAL_EXPRESSIONS],
    /// Whether `sp` is a lower bound rather than the exact value. See
    /// [`anchor_sp_on_frame_record`](UnwindRegsAarch64::anchor_sp_on_frame_record).
    sp_is_estimate: bool,
}

/// The value of a `DW_CFA_val_expression` rule in the CFI of an unwound frame; see
/// [`UnwindRegsAarch64::val_expression_values`].
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ValExpressionValue {
    /// The DWARF register number which the rule is for.
    pub register: u16,
    /// The constant which the expression pushes and drops before computing the value,
    /// if it has one. For example, Android's ART runtime uses the tag "DEX1"
    /// (0x31584544) for the dex pc of interpreter frames.
    pub tag: Option<u32>,
    /// The value which the expression computes.
    pub value: u64,
}

/// The most val_expression values which are reported for one frame. Further rules
/// are ignored.
pub const MAX_VAL_EXPRESSIONS: usize = 2;

/// The DWARF register number of the first tracked callee-saved register, x19.
pub(crate) const FIRST_CALLEE_SAVED: u16 = 19;
/// The number of tracked callee-saved registers, x19 - x28.
pub(crate) const CALLEE_SAVED_COUNT: usize = 10;

/// Aarch64 CPUs support special instructions which interpret pointers as pair
/// of the pointer address and an encrypted hash: The address is stored in the
/// lower bits and the hash in the high bits. These are called "authenticated"
/// pointers. Special instructions exist to verify pointers before dereferencing
/// them.
///
/// Return address can be such authenticated pointers. To return to an
/// authenticated return address, the "retab" instruction is used instead of
/// the regular "ret" instruction.
///
/// Stack walkers need to strip the encrypted hash from return addresses because
/// they need the raw code address.
///
/// On macOS arm64, system libraries compiled with the arm64e target use pointer
/// pointer authentication for return addresses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct PtrAuthMask(pub u64);

impl PtrAuthMask {
    /// Create a no-op mask which treats all bits of the pointer as address bits,
    /// so no bits are stripped.
    pub fn new_no_strip() -> Self {
        Self(u64::MAX)
    }

    /// Create a mask for 24 bits hash + 40 bits pointer. This appears to be
    /// what macOS arm64e uses. It is unclear whether we can rely on this or
    /// whether it can change.
    ///
    /// On macOS arm64, this mask can be applied to both authenticated pointers
    /// and to non-authenticated pointers without data loss; non-authenticated
    /// don't appear to use the top 24 bits (they're always zero).
    pub fn new_24_40() -> Self {
        Self(u64::MAX >> 24)
    }

    /// Deduce a mask based on the highest known address. The leading zero bits
    /// in this address will be reserved for the hash.
    pub fn from_max_known_address(address: u64) -> Self {
        Self(u64::MAX >> address.leading_zeros())
    }

    /// Apply the mask to the given pointer.
    #[inline(always)]
    pub fn strip_ptr_auth(&self, ptr: u64) -> u64 {
        ptr & self.0
    }
}

impl UnwindRegsAarch64 {
    /// Create a set of unwind register values and do not apply any pointer
    /// authentication stripping. The callee-saved registers are unknown.
    pub fn new(lr: u64, sp: u64, fp: u64) -> Self {
        Self::new_with_ptr_auth_mask(PtrAuthMask::new_no_strip(), lr, sp, fp)
    }

    /// Create a set of unwind register values with the given mask for return
    /// address pointer authentication stripping. The callee-saved registers are
    /// unknown.
    pub fn new_with_ptr_auth_mask(
        code_ptr_auth_mask: PtrAuthMask,
        lr: u64,
        sp: u64,
        fp: u64,
    ) -> Self {
        Self {
            lr_mask: code_ptr_auth_mask,
            lr: code_ptr_auth_mask.strip_ptr_auth(lr),
            sp,
            fp,
            callee_saved: [0; CALLEE_SAVED_COUNT],
            callee_saved_known: 0,
            val_expressions: [None; MAX_VAL_EXPRESSIONS],
            sp_is_estimate: false,
        }
    }

    /// Set all of x19 - x28 to the given values, e.g. from the registers of a perf
    /// sample. `values[0]` is x19.
    pub fn set_callee_saved_from_sample(&mut self, values: [u64; 10]) {
        self.callee_saved = values;
        self.callee_saved_known = (1 << CALLEE_SAVED_COUNT) - 1;
    }

    /// Get the value of the callee-saved register x`reg`, for `reg` in 19..=28.
    /// Returns `None` if the value is unknown or if `reg` is outside that range.
    #[inline]
    pub fn callee_saved(&self, reg: u16) -> Option<u64> {
        let i = usize::from(reg.checked_sub(FIRST_CALLEE_SAVED)?);
        if i < CALLEE_SAVED_COUNT && self.callee_saved_known & (1 << i) != 0 {
            Some(self.callee_saved[i])
        } else {
            None
        }
    }

    /// Set the value of the callee-saved register x`reg`, for `reg` in 19..=28.
    /// `None` marks it as unknown. Values for other registers are ignored.
    #[inline]
    pub fn set_callee_saved(&mut self, reg: u16, value: Option<u64>) {
        let Some(i) = reg.checked_sub(FIRST_CALLEE_SAVED).map(usize::from) else {
            return;
        };
        if i < CALLEE_SAVED_COUNT {
            self.set_callee_saved_by_index(i, value);
        }
    }

    /// Get a register by its DWARF register number. Returns `None` for registers
    /// which are not tracked or whose value is unknown.
    #[inline]
    pub(crate) fn get_reg(&self, reg: u16) -> Option<u64> {
        match reg {
            29 => Some(self.fp),
            30 => Some(self.lr),
            31 => Some(self.sp),
            _ => self.callee_saved(reg),
        }
    }

    /// Set x(19 + i). `i` must be less than `CALLEE_SAVED_COUNT`.
    #[inline(always)]
    pub(crate) fn set_callee_saved_by_index(&mut self, i: usize, value: Option<u64>) {
        match value {
            Some(v) => {
                self.callee_saved[i] = v;
                self.callee_saved_known |= 1 << i;
            }
            None => {
                self.callee_saved[i] = 0;
                self.callee_saved_known &= !(1 << i);
            }
        }
    }

    /// Mark all callee-saved registers as unknown.
    #[inline]
    pub(crate) fn clear_callee_saved(&mut self) {
        self.callee_saved = [0; CALLEE_SAVED_COUNT];
        self.callee_saved_known = 0;
    }

    /// The values of the `DW_CFA_val_expression` rules in the CFI of the frame that
    /// was stepped by the most recent unwind step.
    ///
    /// Only rules of the form `[DW_OP_const4u <tag>; DW_OP_drop;] DW_OP_breg<N>
    /// <offset>` (or `DW_OP_bregx`) are evaluated, and at most
    /// [`MAX_VAL_EXPRESSIONS`] per frame. A value is missing if register N is unknown.
    /// The values are computed from the stepped frame's own registers, i.e. before
    /// the step. Unless that frame is the innermost frame, register N must have been
    /// restored through the CFI of the inner frames.
    ///
    /// Android's ART runtime uses such a rule with the tag "DEX1" (0x31584544) in its
    /// interpreters (nterp's `ExecuteNterpImpl` and the switch interpreter's
    /// `ExecuteSwitchImplAsm`). Its value is the dex pc: the address of the current
    /// dex instruction in nterp, and of the method's first instruction in the switch
    /// interpreter.
    ///
    /// This is reset at the start of every unwind step, and it is empty for registers
    /// which have not been stepped yet. With an [`UnwindIterator`](crate::UnwindIterator),
    /// after `next()` has returned frame `n + 1`, `iter.regs().val_expression_values()`
    /// returns the values of frame `n`.
    pub fn val_expression_values(&self) -> impl Iterator<Item = ValExpressionValue> + '_ {
        self.val_expressions.iter().flatten().copied()
    }

    #[inline(always)]
    pub(crate) fn set_val_expressions(
        &mut self,
        values: [Option<ValExpressionValue>; MAX_VAL_EXPRESSIONS],
    ) {
        self.val_expressions = values;
    }

    #[inline(always)]
    pub(crate) fn sp_is_estimate(&self) -> bool {
        self.sp_is_estimate
    }

    #[inline(always)]
    pub(crate) fn set_sp_is_estimate(&mut self, sp_is_estimate: bool) {
        self.sp_is_estimate = sp_is_estimate;
    }

    /// Correct an estimated `sp` before applying the CFI of a frame which saves the
    /// caller's fp at `sp + fp_storage_offset`.
    ///
    /// Frame pointer unwinding without CFI sets the caller's sp to `fp + 16`. This is
    /// only exact if the frame record is at the top of the callee's frame, as on Apple
    /// platforms. GCC and Clang on other platforms usually put it at the bottom of the
    /// callee-saved registers, so the caller's real sp is higher. An sp-relative rule
    /// would then read the caller's return address from the wrong place.
    ///
    /// If the caller sets up x29 as its frame pointer, fp points to the slot in which
    /// the caller saved the fp of its own caller, i.e. to `sp + fp_storage_offset`. So we
    /// move sp to `fp - fp_storage_offset`. We only move it up, because `fp + 16` is a
    /// lower bound, and only to 16-byte aligned values, because sp is always aligned.
    /// If the caller uses x29 as a general-purpose register, the result can still
    /// be wrong.
    pub(crate) fn anchor_sp_on_frame_record(&mut self, fp_storage_offset: i64) {
        if !self.sp_is_estimate {
            return;
        }
        let Some(sp) = checked_add_signed(self.fp, -fp_storage_offset) else {
            return;
        };
        if sp >= self.sp && sp % 16 == 0 {
            self.sp = sp;
            self.sp_is_estimate = false;
        }
    }

    /// Get the [`PtrAuthMask`] which we apply to the `lr` value.
    #[inline(always)]
    pub fn lr_mask(&self) -> PtrAuthMask {
        self.lr_mask
    }

    /// Get the stack pointer value.
    #[inline(always)]
    pub fn sp(&self) -> u64 {
        self.sp
    }

    /// Set the stack pointer value.
    #[inline(always)]
    pub fn set_sp(&mut self, sp: u64) {
        self.sp = sp
    }

    /// Get the frame pointer value (x29).
    #[inline(always)]
    pub fn fp(&self) -> u64 {
        self.fp
    }

    /// Set the frame pointer value (x29).
    #[inline(always)]
    pub fn set_fp(&mut self, fp: u64) {
        self.fp = fp
    }

    /// Get the lr register value.
    #[inline(always)]
    pub fn lr(&self) -> u64 {
        self.lr
    }

    /// Set the lr register value.
    #[inline(always)]
    pub fn set_lr(&mut self, lr: u64) {
        self.lr = self.lr_mask.strip_ptr_auth(lr)
    }
}

impl Debug for UnwindRegsAarch64 {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        let mut s = f.debug_struct("UnwindRegsAarch64");
        s.field("lr", &HexNum(self.lr))
            .field("sp", &HexNum(self.sp))
            .field("fp", &HexNum(self.fp));
        if self.sp_is_estimate {
            s.field("sp_is_estimate", &true);
        }
        if self.callee_saved_known != 0 {
            const NAMES: [&str; CALLEE_SAVED_COUNT] = [
                "x19", "x20", "x21", "x22", "x23", "x24", "x25", "x26", "x27", "x28",
            ];
            for (i, name) in NAMES.iter().enumerate() {
                s.field(
                    name,
                    &self.callee_saved(FIRST_CALLEE_SAVED + i as u16).map(HexNum),
                );
            }
        }
        for value in self.val_expression_values() {
            s.field("val_expression", &value);
        }
        s.finish()
    }
}

#[cfg(test)]
mod test {
    use crate::aarch64::PtrAuthMask;

    #[test]
    fn test() {
        assert_eq!(PtrAuthMask::new_24_40().0, u64::MAX >> 24);
        assert_eq!(PtrAuthMask::new_24_40().0, (1 << 40) - 1);
        assert_eq!(
            PtrAuthMask::from_max_known_address(0x0000aaaab54f7000).0,
            0x0000ffffffffffff
        );
        assert_eq!(
            PtrAuthMask::from_max_known_address(0x0000ffffa3206000).0,
            0x0000ffffffffffff
        );
        assert_eq!(
            PtrAuthMask::from_max_known_address(0xffffffffc05a9000).0,
            0xffffffffffffffff
        );
        assert_eq!(
            PtrAuthMask::from_max_known_address(0x000055ba9f07e000).0,
            0x00007fffffffffff
        );
        assert_eq!(
            PtrAuthMask::from_max_known_address(0x00007f76b8019000).0,
            0x00007fffffffffff
        );
        assert_eq!(
            PtrAuthMask::from_max_known_address(0x000000022a3ccff7).0,
            0x00000003ffffffff
        );
    }
}
