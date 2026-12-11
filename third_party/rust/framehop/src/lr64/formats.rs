//! The unwind information formats which these architectures don't use.

use super::arch::Lr64Arch;
use crate::instruction_analysis::InstructionAnalysis;

impl<A: Lr64Arch> InstructionAnalysis for A {
    fn rule_from_prologue_analysis(
        _text_bytes: &[u8],
        _pc_offset: usize,
    ) -> Option<Self::UnwindRule> {
        None
    }

    fn rule_from_epilogue_analysis(
        _text_bytes: &[u8],
        _pc_offset: usize,
    ) -> Option<Self::UnwindRule> {
        None
    }
}

#[cfg(feature = "macho")]
impl<A: Lr64Arch> crate::macho::CompactUnwindInfoUnwinding for A {
    fn unwind_frame(
        _function: macho_unwind_info::Function,
        _is_first_frame: bool,
        _address_offset_within_function: usize,
        _function_bytes: Option<&[u8]>,
    ) -> Result<
        crate::macho::CuiUnwindResult<Self::UnwindRule>,
        crate::macho::CompactUnwindInfoUnwinderError,
    > {
        Err(crate::macho::CompactUnwindInfoUnwinderError::UnsupportedArchitecture)
    }

    fn rule_for_stub_helper(
        _offset: u32,
    ) -> Result<
        crate::macho::CuiUnwindResult<Self::UnwindRule>,
        crate::macho::CompactUnwindInfoUnwinderError,
    > {
        Err(crate::macho::CompactUnwindInfoUnwinderError::UnsupportedArchitecture)
    }
}

#[cfg(feature = "pe")]
impl<A: Lr64Arch> crate::pe::PeUnwinding for A {
    fn unwind_frame<F, D>(
        _sections: crate::pe::PeSections<D>,
        _address: u32,
        _regs: &mut Self::UnwindRegs,
        _is_first_frame: bool,
        _read_stack: &mut F,
    ) -> Result<crate::unwind_result::UnwindResult<Self::UnwindRule>, crate::pe::PeUnwinderError>
    where
        F: FnMut(u64) -> Result<u64, ()>,
        D: core::ops::Deref<Target = [u8]>,
    {
        Err(crate::pe::PeUnwinderError::UnsupportedArchitecture)
    }
}
