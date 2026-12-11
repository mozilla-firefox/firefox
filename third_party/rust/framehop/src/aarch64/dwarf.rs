use gimli::{
    AArch64, CfaRule, Encoding, EvaluationStorage, Reader, ReaderOffset, Register, RegisterRule,
    UnwindContextStorage, UnwindExpression, UnwindSection, UnwindTableRow,
};

use super::{
    arch::ArchAarch64,
    rule_table::{RuleTableAarch64, ValExpressionRuleAarch64},
    unwind_rule::{
        CalleeSavedRuleAarch64, CalleeSavedRulesAarch64, FrameRuleAarch64, UnwindRuleAarch64,
    },
    unwindregs::{UnwindRegsAarch64, CALLEE_SAVED_COUNT, FIRST_CALLEE_SAVED, MAX_VAL_EXPRESSIONS},
};

use crate::error::Error;
use crate::unwind_result::UnwindResult;

use crate::dwarf::{
    eval_cfa_rule, eval_register_rule, ConversionError, DwarfUnwindRegs, DwarfUnwinderError,
    DwarfUnwinding, EvalError,
};

impl DwarfUnwindRegs for UnwindRegsAarch64 {
    fn get(&self, register: Register) -> Result<u64, EvalError> {
        let is_callee_saved = (FIRST_CALLEE_SAVED..FIRST_CALLEE_SAVED + CALLEE_SAVED_COUNT as u16)
            .contains(&register.0);
        match self.get_reg(register.0) {
            Some(value) => Ok(value),
            None if is_callee_saved => Err(EvalError::RegisterValueUnknown),
            None => Err(EvalError::Unsupported),
        }
    }
}

impl DwarfUnwinding for ArchAarch64 {
    const VENDOR: gimli::Vendor = gimli::Vendor::AArch64;

    fn unwind_frame<F, R, UCS, ES>(
        section: &impl UnwindSection<R>,
        unwind_info: &UnwindTableRow<R::Offset, UCS>,
        encoding: Encoding,
        rule_table: &mut RuleTableAarch64,
        regs: &mut Self::UnwindRegs,
        is_first_frame: bool,
        _is_signal_frame: bool,
        read_stack: &mut F,
    ) -> Result<UnwindResult<Self::UnwindRule>, DwarfUnwinderError>
    where
        F: FnMut(u64) -> Result<u64, ()>,
        R: Reader,
        UCS: UnwindContextStorage<R::Offset>,
        ES: EvaluationStorage<R>,
    {
        match translate_into_unwind_rule(section, unwind_info, rule_table) {
            Ok(unwind_rule) => return Ok(UnwindResult::ExecRule(unwind_rule)),
            Err(_err) => {
                // Could not translate into a cacheable unwind rule. Fall back to the generic path.
                // eprintln!("Unwind rule translation failed: {:?}", err);
            }
        }

        match unwind_frame_generic::<F, R, UCS, ES>(
            section,
            unwind_info,
            encoding,
            regs,
            is_first_frame,
            read_stack,
        ) {
            Ok(return_address) => Ok(UnwindResult::Uncacheable(return_address)),
            // Another walk may know the register, so cache nothing. End this walk, as
            // UseDerefedRegister does when its register is unknown: such rules are
            // mostly in ART code, which doesn't keep a frame pointer chain, so the
            // fallback rule would mostly produce bogus frames.
            Err(err) if err.eval_error() == Some(EvalError::RegisterValueUnknown) => {
                Ok(UnwindResult::UncacheableError(Error::RegisterValueUnknown))
            }
            // The caller uses the fallback rule, and caches it unless the failure
            // depends on the walk.
            Err(err) => Err(err),
        }
    }

    fn rule_if_uncovered_by_fde() -> Self::UnwindRule {
        FrameRuleAarch64::NoOpIfFirstFrameOtherwiseFp.into()
    }
}

/// Evaluate the row directly. All rules are evaluated against the register values
/// before the step.
fn unwind_frame_generic<F, R, UCS, ES>(
    section: &impl UnwindSection<R>,
    unwind_info: &UnwindTableRow<R::Offset, UCS>,
    encoding: Encoding,
    regs: &mut UnwindRegsAarch64,
    is_first_frame: bool,
    read_stack: &mut F,
) -> Result<u64, DwarfUnwinderError>
where
    F: FnMut(u64) -> Result<u64, ()>,
    R: Reader,
    UCS: UnwindContextStorage<R::Offset>,
    ES: EvaluationStorage<R>,
{
    let cfa_rule = unwind_info.cfa();
    let fp_rule = unwind_info.register(AArch64::X29);
    let lr_rule = unwind_info.register(AArch64::X30);

    let cfa_is_sp_relative = matches!(
        cfa_rule,
        CfaRule::RegisterAndOffset {
            register: AArch64::SP,
            ..
        }
    );
    if let (
        CfaRule::RegisterAndOffset {
            register: AArch64::SP,
            offset,
        },
        Some(RegisterRule::Offset(fp_cfa_offset)),
    ) = (cfa_rule, &fp_rule)
    {
        if let Some(fp_storage_offset) = offset.checked_add(*fp_cfa_offset) {
            regs.anchor_sp_on_frame_record(fp_storage_offset);
        }
    }
    let new_sp_is_estimate = cfa_is_sp_relative && regs.sp_is_estimate();

    let cfa = eval_cfa_rule::<R, F, _, ES>(section, cfa_rule, encoding, regs, read_stack)
        .map_err(DwarfUnwinderError::CouldNotRecoverCfa)?;

    let lr = regs.lr();
    let fp = regs.fp();
    let sp = regs.sp();

    let (fp, lr) = if !is_first_frame {
        if cfa <= sp {
            return Err(DwarfUnwinderError::StackPointerMovedBackwards);
        }
        let fp = eval_register_rule::<R, F, _, ES>(
            section, fp_rule, cfa, encoding, fp, regs, read_stack,
        )
        .map_err(DwarfUnwinderError::CouldNotRecoverFramePointer)?;
        let lr = eval_register_rule::<R, F, _, ES>(
            section, lr_rule, cfa, encoding, lr, regs, read_stack,
        )
        .map_err(DwarfUnwinderError::CouldNotRecoverReturnAddress)?;
        (fp, lr)
    } else {
        // For the first frame, be more lenient when encountering errors.
        // TODO: Find evidence of what this gives us. I think on macOS the prologue often has Unknown register rules
        // and we only encounter prologues for the first frame.
        let fp = eval_register_rule::<R, F, _, ES>(
            section, fp_rule, cfa, encoding, fp, regs, read_stack,
        )
        .unwrap_or(fp);
        let lr = eval_register_rule::<R, F, _, ES>(
            section, lr_rule, cfa, encoding, lr, regs, read_stack,
        )
        .unwrap_or(lr);
        (fp, lr)
    };

    let mut callee_saved = [None; CALLEE_SAVED_COUNT];
    for (i, value) in callee_saved.iter_mut().enumerate() {
        let reg = FIRST_CALLEE_SAVED + i as u16;
        let old_value = regs.callee_saved(reg);
        *value = match unwind_info.register(Register(reg)) {
            None | Some(RegisterRule::SameValue) => old_value,
            rule @ Some(_) => eval_register_rule::<R, F, _, ES>(
                section,
                rule,
                cfa,
                encoding,
                old_value.unwrap_or_default(),
                regs,
                read_stack,
            )
            .ok(),
        };
    }
    let mut val_expressions = [None; MAX_VAL_EXPRESSIONS];
    let rules = unwind_info
        .registers()
        .filter_map(|(register, rule)| match rule {
            RegisterRule::ValExpression(expr) => parse_val_expression(section, register.0, expr),
            _ => None,
        });
    for (value, rule) in val_expressions.iter_mut().zip(rules) {
        *value = rule.evaluate(regs);
    }
    for (i, value) in callee_saved.into_iter().enumerate() {
        regs.set_callee_saved(FIRST_CALLEE_SAVED + i as u16, value);
    }
    regs.set_val_expressions(val_expressions);

    regs.set_fp(fp);
    regs.set_sp(cfa);
    regs.set_lr(lr);
    regs.set_sp_is_estimate(new_sp_is_estimate);

    Ok(lr)
}

/// Recognize the val_expression `[DW_OP_const4u <tag>; DW_OP_drop;] DW_OP_breg<N>
/// <offset>` (or `DW_OP_bregx <N> <offset>`) for the DWARF register `register`.
fn parse_val_expression<R: Reader>(
    section: &impl UnwindSection<R>,
    register: u16,
    expr: &UnwindExpression<R::Offset>,
) -> Option<ValExpressionRuleAarch64> {
    const DW_OP_CONST4U: u8 = 0x0c;
    const DW_OP_DROP: u8 = 0x13;
    const DW_OP_BREG0: u8 = 0x70;
    const DW_OP_BREG31: u8 = 0x8f;
    const DW_OP_BREGX: u8 = 0x92;

    let mut r = expr.get(section).ok()?.0;
    let mut op = r.read_u8().ok()?;
    let tag = if op == DW_OP_CONST4U {
        let tag = r.read_u32().ok()?;
        if r.read_u8().ok()? != DW_OP_DROP {
            return None;
        }
        op = r.read_u8().ok()?;
        Some(tag)
    } else {
        None
    };
    let source = match op {
        DW_OP_BREG0..=DW_OP_BREG31 => u16::from(op - DW_OP_BREG0),
        DW_OP_BREGX => u16::try_from(r.read_uleb128().ok()?).ok()?,
        _ => return None,
    };
    let offset = r.read_sleb128().ok()?;
    if !r.is_empty() {
        return None;
    }
    Some(ValExpressionRuleAarch64 {
        register,
        tag,
        source,
        offset,
    })
}

/// Recognize the CFA expression `DW_OP_breg<N>/DW_OP_bregx <reg> <offset>; DW_OP_deref;
/// [DW_OP_plus_uconst <cfa offset>]`. Returns (reg, offset, cfa offset).
fn parse_deref_register_cfa_expression<R: Reader>(
    section: &impl UnwindSection<R>,
    expr: &UnwindExpression<R::Offset>,
) -> Option<(u16, i64, u64)> {
    const DW_OP_DEREF: u8 = 0x06;
    const DW_OP_PLUS_UCONST: u8 = 0x23;
    const DW_OP_BREG0: u8 = 0x70;
    const DW_OP_BREG31: u8 = 0x8f;
    const DW_OP_BREGX: u8 = 0x92;

    let mut r = expr.get(section).ok()?.0;
    let reg = match r.read_u8().ok()? {
        op @ DW_OP_BREG0..=DW_OP_BREG31 => u16::from(op - DW_OP_BREG0),
        DW_OP_BREGX => u16::try_from(r.read_uleb128().ok()?).ok()?,
        _ => return None,
    };
    let offset = r.read_sleb128().ok()?;
    if r.read_u8().ok()? != DW_OP_DEREF {
        return None;
    }
    let cfa_offset = if r.is_empty() {
        0
    } else {
        if r.read_u8().ok()? != DW_OP_PLUS_UCONST {
            return None;
        }
        r.read_uleb128().ok()?
    };
    if !r.is_empty() {
        return None;
    }
    Some((reg, offset, cfa_offset))
}

fn register_rule_to_cfa_offset<RO: ReaderOffset>(
    rule: Option<&RegisterRule<RO>>,
) -> Result<Option<i64>, ConversionError> {
    let Some(rule) = rule else { return Ok(None) };
    match *rule {
        RegisterRule::Undefined | RegisterRule::SameValue => Ok(None),
        RegisterRule::Offset(offset) => Ok(Some(offset)),
        _ => Err(ConversionError::RegisterNotStoredRelativeToCfa),
    }
}

fn translate_into_unwind_rule<R, UCS>(
    section: &impl UnwindSection<R>,
    unwind_info: &UnwindTableRow<R::Offset, UCS>,
    rule_table: &mut RuleTableAarch64,
) -> Result<UnwindRuleAarch64, ConversionError>
where
    R: Reader,
    UCS: UnwindContextStorage<R::Offset>,
{
    let mut callee_saved = CalleeSavedRulesAarch64::ALL_UNCHANGED;
    let mut val_expressions = [None; MAX_VAL_EXPRESSIONS];
    for (register, rule) in unwind_info.registers() {
        let reg = register.0;
        let is_callee_saved =
            (FIRST_CALLEE_SAVED..FIRST_CALLEE_SAVED + CALLEE_SAVED_COUNT as u16).contains(&reg);
        if let RegisterRule::ValExpression(expr) = rule {
            if let Some(val_expression) = parse_val_expression(section, reg, expr) {
                let slot = val_expressions
                    .iter_mut()
                    .find(|slot| slot.is_none())
                    .ok_or(ConversionError::TooManyValExpressions)?;
                *slot = Some(val_expression);
                if is_callee_saved {
                    // Cannot fail: reg is in range.
                    let _ = callee_saved.set(reg, CalleeSavedRuleAarch64::Unknown);
                }
                continue;
            }
        }
        if !is_callee_saved {
            continue;
        }
        let callee_saved_rule = match *rule {
            RegisterRule::SameValue => CalleeSavedRuleAarch64::Unchanged,
            RegisterRule::Undefined => CalleeSavedRuleAarch64::Unknown,
            RegisterRule::Offset(offset) => CalleeSavedRuleAarch64::SavedAtCfaOffset(
                i16::try_from(offset).map_err(|_| ConversionError::CalleeSavedRuleDoesNotFit)?,
            ),
            _ => return Err(ConversionError::CalleeSavedRuleNotCacheable),
        };
        if !callee_saved.set(reg, callee_saved_rule) {
            return Err(ConversionError::CalleeSavedRuleDoesNotFit);
        }
    }

    let fp_rule = unwind_info.register(AArch64::X29);
    let lr_rule = unwind_info.register(AArch64::X30);
    let frame = translate_into_frame_rule(
        section,
        unwind_info.cfa(),
        fp_rule.as_ref(),
        lr_rule.as_ref(),
    )?;
    let val_expressions = rule_table
        .intern(&val_expressions)
        .ok_or(ConversionError::RuleTableFull)?;
    Ok(UnwindRuleAarch64::new(frame, callee_saved, val_expressions))
}

fn translate_into_frame_rule<R: Reader>(
    section: &impl UnwindSection<R>,
    cfa_rule: &CfaRule<R::Offset>,
    fp_rule: Option<&RegisterRule<R::Offset>>,
    lr_rule: Option<&RegisterRule<R::Offset>>,
) -> Result<FrameRuleAarch64, ConversionError> {
    match cfa_rule {
        CfaRule::RegisterAndOffset { register, offset } => match *register {
            AArch64::SP => {
                let sp_offset_by_16 =
                    u16::try_from(offset / 16).map_err(|_| ConversionError::SpOffsetDoesNotFit)?;
                let lr_cfa_offset = register_rule_to_cfa_offset(lr_rule)?;
                let fp_cfa_offset = register_rule_to_cfa_offset(fp_rule)?;
                match (lr_cfa_offset, fp_cfa_offset) {
                    (None, Some(_)) => Err(ConversionError::RestoringFpButNotLr),
                    (None, None) => {
                        match lr_rule {
                            None => {
                                // The column for the return address register was omitted from the DWARF CFI table.
                                // Per spec (at least as of DWARF >= 3), this means that it should be treated
                                // as undefined. However, in practice, it seems that compilers often omit the rule
                                // to say "same value", see https://github.com/gimli-rs/gimli/issues/857 .
                                Ok(FrameRuleAarch64::OffsetSp { sp_offset_by_16 })
                            }
                            Some(RegisterRule::Undefined) => {
                                // The column for the return address was manually set to "undefined"
                                // using DW_CFA_undefined. This usually means that the function never returns
                                // and can be treated as the root of the stack.
                                Ok(
                                    FrameRuleAarch64::OffsetSpIfFirstFrameOtherwiseStackEndsHere {
                                        sp_offset_by_16,
                                    },
                                )
                            }
                            _ => Ok(FrameRuleAarch64::OffsetSp { sp_offset_by_16 }),
                        }
                    }
                    (Some(lr_cfa_offset), None) => {
                        let lr_storage_offset_from_sp_by_8 =
                            i16::try_from((offset + lr_cfa_offset) / 8)
                                .map_err(|_| ConversionError::LrStorageOffsetDoesNotFit)?;
                        Ok(FrameRuleAarch64::OffsetSpAndRestoreLr {
                            sp_offset_by_16,
                            lr_storage_offset_from_sp_by_8,
                        })
                    }
                    (Some(lr_cfa_offset), Some(fp_cfa_offset)) => {
                        let lr_storage_offset_from_sp_by_8 =
                            i16::try_from((offset + lr_cfa_offset) / 8)
                                .map_err(|_| ConversionError::LrStorageOffsetDoesNotFit)?;
                        let fp_storage_offset_from_sp_by_8 =
                            i16::try_from((offset + fp_cfa_offset) / 8)
                                .map_err(|_| ConversionError::FpStorageOffsetDoesNotFit)?;
                        Ok(FrameRuleAarch64::OffsetSpAndRestoreFpAndLr {
                            sp_offset_by_16,
                            fp_storage_offset_from_sp_by_8,
                            lr_storage_offset_from_sp_by_8,
                        })
                    }
                }
            }
            AArch64::X29 => {
                let lr_cfa_offset = register_rule_to_cfa_offset(lr_rule)?
                    .ok_or(ConversionError::FramePointerRuleDoesNotRestoreLr)?;
                let fp_cfa_offset = register_rule_to_cfa_offset(fp_rule)?
                    .ok_or(ConversionError::FramePointerRuleDoesNotRestoreFp)?;
                if *offset == 16 && fp_cfa_offset == -16 && lr_cfa_offset == -8 {
                    Ok(FrameRuleAarch64::UseFramePointer)
                } else {
                    let sp_offset_from_fp_by_8 = u16::try_from(offset / 8)
                        .map_err(|_| ConversionError::SpOffsetFromFpDoesNotFit)?;
                    let lr_storage_offset_from_fp_by_8 =
                        i16::try_from((offset + lr_cfa_offset) / 8)
                            .map_err(|_| ConversionError::LrStorageOffsetDoesNotFit)?;
                    let fp_storage_offset_from_fp_by_8 =
                        i16::try_from((offset + fp_cfa_offset) / 8)
                            .map_err(|_| ConversionError::FpStorageOffsetDoesNotFit)?;
                    Ok(FrameRuleAarch64::UseFramepointerWithOffsets {
                        sp_offset_from_fp_by_8,
                        fp_storage_offset_from_fp_by_8,
                        lr_storage_offset_from_fp_by_8,
                    })
                }
            }
            _ => Err(ConversionError::CfaIsOffsetFromUnknownRegister),
        },
        CfaRule::Expression(expr) => {
            let (reg, reg_offset, cfa_offset) = parse_deref_register_cfa_expression(section, expr)
                .ok_or(ConversionError::CfaIsExpression)?;
            if !(FIRST_CALLEE_SAVED..=31).contains(&reg) {
                return Err(ConversionError::CfaIsExpression);
            }
            let lr_cfa_offset = register_rule_to_cfa_offset(lr_rule)?
                .ok_or(ConversionError::CfaExpressionRuleDoesNotRestoreLrAndFp)?;
            let fp_cfa_offset = register_rule_to_cfa_offset(fp_rule)?
                .ok_or(ConversionError::CfaExpressionRuleDoesNotRestoreLrAndFp)?;
            let by_8_i8 = |offset: i64| -> Result<i8, ConversionError> {
                if offset % 8 != 0 {
                    return Err(ConversionError::CfaExpressionOffsetDoesNotFit);
                }
                i8::try_from(offset / 8).map_err(|_| ConversionError::CfaExpressionOffsetDoesNotFit)
            };
            if cfa_offset % 8 != 0 {
                return Err(ConversionError::CfaExpressionOffsetDoesNotFit);
            }
            Ok(FrameRuleAarch64::UseDerefedRegister {
                reg: reg as u8,
                reg_offset_by_8: by_8_i8(reg_offset)?,
                cfa_offset_by_8: u16::try_from(cfa_offset / 8)
                    .map_err(|_| ConversionError::CfaExpressionOffsetDoesNotFit)?,
                fp_storage_offset_from_cfa_by_8: by_8_i8(fp_cfa_offset)?,
                lr_storage_offset_from_cfa_by_8: by_8_i8(lr_cfa_offset)?,
            })
        }
    }
}
