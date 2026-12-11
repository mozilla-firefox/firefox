use core::fmt::Debug;
use core::marker::PhantomData;

use gimli::Register;

use super::arch::Lr64Arch;
use crate::display_utils::HexNum;

/// The registers used for unwinding. Return addresses only need the return address
/// register `ra`, the stack pointer `sp` and the frame pointer `fp`.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct UnwindRegsLr64<A> {
    ra: u64,
    sp: u64,
    fp: u64,
    _arch: PhantomData<A>,
}

impl<A> UnwindRegsLr64<A> {
    /// Create a set of unwind register values.
    pub fn new(ra: u64, sp: u64, fp: u64) -> Self {
        Self {
            ra,
            sp,
            fp,
            _arch: PhantomData,
        }
    }

    /// Get the return address register value.
    #[inline(always)]
    pub fn ra(&self) -> u64 {
        self.ra
    }

    /// Set the return address register value.
    #[inline(always)]
    pub fn set_ra(&mut self, ra: u64) {
        self.ra = ra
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

    /// Get the frame pointer value.
    #[inline(always)]
    pub fn fp(&self) -> u64 {
        self.fp
    }

    /// Set the frame pointer value.
    #[inline(always)]
    pub fn set_fp(&mut self, fp: u64) {
        self.fp = fp
    }
}

impl<A: Lr64Arch> UnwindRegsLr64<A> {
    /// The value of the register with the DWARF register number `reg`, if it is
    /// one of the tracked registers.
    #[inline]
    pub(crate) fn get_reg(&self, reg: Register) -> Option<u64> {
        if reg == A::RA {
            Some(self.ra)
        } else if reg == A::SP {
            Some(self.sp)
        } else if reg == A::FP {
            Some(self.fp)
        } else {
            None
        }
    }
}

impl<A: Lr64Arch> Debug for UnwindRegsLr64<A> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct(A::UNWIND_REGS_NAME)
            .field("ra", &HexNum(self.ra))
            .field("sp", &HexNum(self.sp))
            .field("fp", &HexNum(self.fp))
            .finish()
    }
}
