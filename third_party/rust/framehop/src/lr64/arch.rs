use core::fmt::Debug;

use gimli::Register;

use super::unwind_rule::UnwindRuleLr64;
use super::unwindregs::UnwindRegsLr64;
use crate::arch::ArchRules;

/// A 64-bit CPU architecture whose return address is in a register. The rest of the
/// unwinding code is shared between these architectures.
pub trait Lr64Arch: Copy + Debug + Eq + 'static {
    /// The DWARF register number of the return address register.
    const RA: Register;
    /// The DWARF register number of the stack pointer.
    const SP: Register;
    /// The DWARF register number of the frame pointer.
    const FP: Register;
    /// The name of the arch's unwind registers type, for `Debug` output.
    const UNWIND_REGS_NAME: &'static str;
    /// Whether functions with a frame pointer set fp to the CFA and save the
    /// caller's fp and ra at fp - 16 and fp - 8. Only then can unwinding chase
    /// frame pointers through code without CFI.
    const FRAME_POINTER_AT_CFA: bool;
}

impl<A: Lr64Arch> ArchRules for A {
    type UnwindRule = UnwindRuleLr64<A>;
    type UnwindRegs = UnwindRegsLr64<A>;
}
