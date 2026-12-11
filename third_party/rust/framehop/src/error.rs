use crate::dwarf::DwarfUnwinderError;
#[cfg(feature = "macho")]
use crate::macho::CompactUnwindInfoUnwinderError;
#[cfg(feature = "pe")]
use crate::pe::PeUnwinderError;

/// The error type used in this crate.
///
/// An error ends the unwinding of a stack. The frames that were found before the error
/// are still valid.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub enum Error {
    /// The `read_stack` callback failed for this address.
    CouldNotReadStack(u64),
    /// Neither the code address nor the stack pointer changed, so unwinding the
    /// caller would produce the same frame again.
    DidNotAdvance,
    /// Frame pointer unwinding found a caller frame pointer which is not above the
    /// current one, or which is not aligned.
    FramepointerUnwindingMovedBackwards,
    /// An address computation overflowed.
    IntegerOverflow,
    /// The unwind rule produced a return address of zero.
    ReturnAddressIsNull,
    /// The unwind rule needed the value of a register which was not known, for example
    /// a callee-saved register which was neither sampled nor restored by the CFI of an
    /// inner frame.
    RegisterValueUnknown,
    /// The caller's stack pointer would be lower than the callee's, which means that
    /// the frame pointer or the unwind information is bad.
    StackPointerMovedBackwards,
    /// The stack has more frames which were interrupted by a signal than
    /// [`UnwindIterator`](crate::UnwindIterator) allows. The stack pointer does not
    /// have to increase across a signal frame, so this limit is what ends a walk that
    /// goes in circles.
    TooManyInterruptedFrames,
}

impl core::fmt::Display for Error {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::CouldNotReadStack(addr) => write!(f, "Could not read stack memory at 0x{addr:x}"),
            Self::DidNotAdvance => write!(
                f,
                "Neither the code address nor the stack pointer changed, would loop"
            ),
            Self::FramepointerUnwindingMovedBackwards => {
                write!(f, "Frame pointer unwinding moved backwards")
            }
            Self::IntegerOverflow => write!(f, "Unwinding caused integer overflow"),
            Self::ReturnAddressIsNull => write!(f, "Return address is null"),
            Self::RegisterValueUnknown => {
                write!(
                    f,
                    "The unwind rule needed a register whose value is unknown"
                )
            }
            Self::StackPointerMovedBackwards => write!(f, "Stack pointer moved backwards"),
            Self::TooManyInterruptedFrames => {
                write!(f, "Too many frames which were interrupted by a signal")
            }
        }
    }
}

#[cfg(feature = "std")]
impl std::error::Error for Error {}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnwinderError {
    #[cfg(feature = "macho")]
    CompactUnwindInfo(CompactUnwindInfoUnwinderError),
    Dwarf(DwarfUnwinderError),
    #[cfg(feature = "pe")]
    Pe(PeUnwinderError),
    #[cfg(feature = "macho")]
    NoDwarfData,
    NoModuleUnwindData,
    EhFrameHdrCouldNotFindAddress,
    DwarfCfiIndexCouldNotFindAddress,
}

impl UnwinderError {
    /// Whether the failure can depend on the registers or the stack of this walk, so that
    /// another walk at the same address may succeed.
    pub(crate) fn depends_on_walk(&self) -> bool {
        match self {
            Self::Dwarf(err) => err.depends_on_walk(),
            #[cfg(feature = "pe")]
            Self::Pe(PeUnwinderError::MissingStackData(_)) => true,
            _ => false,
        }
    }
}

impl core::fmt::Display for UnwinderError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            #[cfg(feature = "macho")]
            Self::CompactUnwindInfo(err) => {
                write!(f, "Compact Unwind Info unwinding failed: {err}")
            }
            Self::Dwarf(err) => write!(f, "DWARF unwinding failed: {err}"),
            #[cfg(feature = "pe")]
            Self::Pe(err) => write!(f, "PE unwinding failed: {err}"),
            #[cfg(feature = "macho")]
            Self::NoDwarfData => write!(
                f,
                "__unwind_info referred to DWARF FDE but we do not have __eh_frame data"
            ),
            Self::NoModuleUnwindData => {
                write!(f, "No unwind data for the module containing the address")
            }
            Self::EhFrameHdrCouldNotFindAddress => write!(
                f,
                ".eh_frame_hdr was not successful in looking up the address in the table"
            ),
            Self::DwarfCfiIndexCouldNotFindAddress => write!(
                f,
                "Failed to look up the address in the DwarfCfiIndex search table"
            ),
        }
    }
}

impl From<DwarfUnwinderError> for UnwinderError {
    fn from(e: DwarfUnwinderError) -> Self {
        Self::Dwarf(e)
    }
}

#[cfg(feature = "pe")]
impl From<PeUnwinderError> for UnwinderError {
    fn from(e: PeUnwinderError) -> Self {
        Self::Pe(e)
    }
}

#[cfg(feature = "macho")]
impl From<CompactUnwindInfoUnwinderError> for UnwinderError {
    fn from(e: CompactUnwindInfoUnwinderError) -> Self {
        match e {
            CompactUnwindInfoUnwinderError::BadDwarfUnwinding(e) => UnwinderError::Dwarf(e),
            e => UnwinderError::CompactUnwindInfo(e),
        }
    }
}

#[cfg(feature = "std")]
impl std::error::Error for UnwinderError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            #[cfg(feature = "macho")]
            Self::CompactUnwindInfo(e) => Some(e),
            Self::Dwarf(e) => Some(e),
            #[cfg(feature = "pe")]
            Self::Pe(e) => Some(e),
            _ => None,
        }
    }
}
