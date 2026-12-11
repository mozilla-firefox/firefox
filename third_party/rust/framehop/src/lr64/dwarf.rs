use gimli::{
    CfaRule, Encoding, EvaluationStorage, Reader, ReaderOffset, Register, RegisterRule,
    UnwindContextStorage, UnwindSection, UnwindTableRow,
};

use super::arch::Lr64Arch;
use super::unwind_rule::{FrameRuleLr64, UnwindRuleLr64};
use super::unwindregs::UnwindRegsLr64;

use crate::dwarf::{
    eval_cfa_rule, eval_register_rule, ConversionError, DwarfUnwindRegs, DwarfUnwinderError,
    DwarfUnwinding, EvalError,
};
use crate::unwind_result::UnwindResult;

impl<A: Lr64Arch> DwarfUnwindRegs for UnwindRegsLr64<A> {
    fn get(&self, register: Register) -> Result<u64, EvalError> {
        // Only ra, sp and fp are tracked, and their values are always known.
        self.get_reg(register).ok_or(EvalError::Unsupported)
    }
}

impl<A: Lr64Arch> DwarfUnwinding for A {
    fn unwind_frame<F, R, UCS, ES>(
        section: &impl UnwindSection<R>,
        unwind_info: &UnwindTableRow<R::Offset, UCS>,
        encoding: Encoding,
        _rule_table: &mut (),
        regs: &mut UnwindRegsLr64<A>,
        is_first_frame: bool,
        _is_signal_frame: bool,
        read_stack: &mut F,
    ) -> Result<UnwindResult<UnwindRuleLr64<A>>, DwarfUnwinderError>
    where
        F: FnMut(u64) -> Result<u64, ()>,
        R: Reader,
        UCS: UnwindContextStorage<R::Offset>,
        ES: EvaluationStorage<R>,
    {
        let cfa_rule = unwind_info.cfa();
        let fp_rule = unwind_info.register(A::FP);
        let ra_rule = unwind_info.register(A::RA);

        if let Ok(rule) = translate_into_frame_rule::<A, R::Offset>(cfa_rule, &fp_rule, &ra_rule) {
            return Ok(UnwindResult::ExecRule(rule.into()));
        }

        // The row can't be expressed as a cacheable rule. Evaluate it directly. Only
        // ra, sp and fp are known, so a rule which needs any other register fails
        // for every walk, and the caller caches the fallback rule for this address.
        // It doesn't cache it for failures which depend on the walk.
        let cfa = eval_cfa_rule::<R, F, _, ES>(section, cfa_rule, encoding, regs, read_stack)
            .map_err(DwarfUnwinderError::CouldNotRecoverCfa)?;

        let ra = regs.ra();
        let fp = regs.fp();
        let sp = regs.sp();

        let (fp, ra) = if !is_first_frame {
            if cfa <= sp {
                return Err(DwarfUnwinderError::StackPointerMovedBackwards);
            }
            let fp = eval_register_rule::<R, F, _, ES>(
                section, fp_rule, cfa, encoding, fp, regs, read_stack,
            )
            .map_err(DwarfUnwinderError::CouldNotRecoverFramePointer)?;
            let ra = eval_register_rule::<R, F, _, ES>(
                section, ra_rule, cfa, encoding, ra, regs, read_stack,
            )
            .map_err(DwarfUnwinderError::CouldNotRecoverReturnAddress)?;
            (fp, ra)
        } else {
            // For the first frame, be lenient, as on aarch64.
            let fp = eval_register_rule::<R, F, _, ES>(
                section, fp_rule, cfa, encoding, fp, regs, read_stack,
            )
            .unwrap_or(fp);
            let ra = eval_register_rule::<R, F, _, ES>(
                section, ra_rule, cfa, encoding, ra, regs, read_stack,
            )
            .unwrap_or(ra);
            (fp, ra)
        };

        regs.set_fp(fp);
        regs.set_sp(cfa);
        regs.set_ra(ra);

        Ok(UnwindResult::Uncacheable(ra))
    }

    fn rule_if_uncovered_by_fde() -> UnwindRuleLr64<A> {
        if A::FRAME_POINTER_AT_CFA {
            FrameRuleLr64::NoOpIfFirstFrameOtherwiseChaseFramePointer.into()
        } else {
            FrameRuleLr64::NoOp.into()
        }
    }
}

/// The offset from the CFA at which the register is saved, or `None` if the register
/// keeps its value or is undefined.
fn register_rule_to_cfa_offset<RO: ReaderOffset>(
    rule: &Option<RegisterRule<RO>>,
) -> Result<Option<i64>, ConversionError> {
    match *rule {
        None | Some(RegisterRule::Undefined) | Some(RegisterRule::SameValue) => Ok(None),
        Some(RegisterRule::Offset(offset)) => Ok(Some(offset)),
        Some(_) => Err(ConversionError::RegisterNotStoredRelativeToCfa),
    }
}

/// `offset / 8`, if `offset` is a multiple of 8 which fits into an i16.
fn by_8(offset: i64, err: ConversionError) -> Result<i16, ConversionError> {
    if offset % 8 != 0 {
        return Err(err);
    }
    i16::try_from(offset / 8).map_err(|_| err)
}

fn translate_into_frame_rule<A: Lr64Arch, RO: ReaderOffset>(
    cfa_rule: &CfaRule<RO>,
    fp_rule: &Option<RegisterRule<RO>>,
    ra_rule: &Option<RegisterRule<RO>>,
) -> Result<FrameRuleLr64, ConversionError> {
    let CfaRule::RegisterAndOffset { register, offset } = *cfa_rule else {
        return Err(ConversionError::CfaIsExpression);
    };
    let ra_cfa_offset = register_rule_to_cfa_offset(ra_rule)?;
    let fp_cfa_offset = register_rule_to_cfa_offset(fp_rule)?;

    if register == A::SP {
        if offset % 16 != 0 {
            return Err(ConversionError::SpOffsetDoesNotFit);
        }
        let sp_offset_by_16 =
            u16::try_from(offset / 16).map_err(|_| ConversionError::SpOffsetDoesNotFit)?;
        return match (ra_cfa_offset, fp_cfa_offset) {
            (None, Some(fp_cfa_offset)) => Ok(FrameRuleLr64::OffsetSpAndRestoreFp {
                sp_offset_by_16,
                fp_storage_offset_from_sp_by_8: by_8(
                    offset + fp_cfa_offset,
                    ConversionError::FpStorageOffsetDoesNotFit,
                )?,
            }),
            (None, None) => match ra_rule {
                // DW_CFA_undefined for the return address usually means that the
                // function never returns and is the root of the stack.
                Some(RegisterRule::Undefined) => {
                    Ok(FrameRuleLr64::OffsetSpIfFirstFrameOtherwiseStackEndsHere {
                        sp_offset_by_16,
                    })
                }
                // An omitted rule for the return address register is "undefined" per
                // spec, but compilers use it to mean "same value"; see
                // https://github.com/gimli-rs/gimli/issues/857 .
                _ => Ok(FrameRuleLr64::OffsetSp { sp_offset_by_16 }),
            },
            (Some(ra_cfa_offset), None) => Ok(FrameRuleLr64::OffsetSpAndRestoreRa {
                sp_offset_by_16,
                ra_storage_offset_from_sp_by_8: by_8(
                    offset + ra_cfa_offset,
                    ConversionError::LrStorageOffsetDoesNotFit,
                )?,
            }),
            (Some(ra_cfa_offset), Some(fp_cfa_offset)) => {
                Ok(FrameRuleLr64::OffsetSpAndRestoreFpAndRa {
                    sp_offset_by_16,
                    fp_storage_offset_from_sp_by_8: by_8(
                        offset + fp_cfa_offset,
                        ConversionError::FpStorageOffsetDoesNotFit,
                    )?,
                    ra_storage_offset_from_sp_by_8: by_8(
                        offset + ra_cfa_offset,
                        ConversionError::LrStorageOffsetDoesNotFit,
                    )?,
                })
            }
        };
    }

    if register == A::FP {
        let ra_cfa_offset =
            ra_cfa_offset.ok_or(ConversionError::FramePointerRuleDoesNotRestoreLr)?;
        let fp_cfa_offset =
            fp_cfa_offset.ok_or(ConversionError::FramePointerRuleDoesNotRestoreFp)?;
        let sp_offset_from_fp_by_8 =
            u16::try_from(by_8(offset, ConversionError::SpOffsetFromFpDoesNotFit)?)
                .map_err(|_| ConversionError::SpOffsetFromFpDoesNotFit)?;
        return Ok(FrameRuleLr64::UseFramePointer {
            sp_offset_from_fp_by_8,
            fp_storage_offset_from_fp_by_8: by_8(
                offset + fp_cfa_offset,
                ConversionError::FpStorageOffsetDoesNotFit,
            )?,
            ra_storage_offset_from_fp_by_8: by_8(
                offset + ra_cfa_offset,
                ConversionError::LrStorageOffsetDoesNotFit,
            )?,
        });
    }

    Err(ConversionError::CfaIsOffsetFromUnknownRegister)
}
