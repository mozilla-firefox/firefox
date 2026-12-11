use crate::unwind_rule::UnwindRule;
use crate::unwinder::Unwinding;

/// The types which the unwinding code of an architecture works with.
pub trait ArchRules {
    type UnwindRegs;
    type UnwindRule: UnwindRule<UnwindRegs = Self::UnwindRegs>;
}

/// A CPU architecture which framehop can unwind. This is the `A` parameter of
/// [`Unwinder`](crate::Unwinder) and [`Cache`](crate::Cache).
///
/// The implementations are [`ArchAarch64`](crate::aarch64::ArchAarch64),
/// [`ArchX86_64`](crate::x86_64::ArchX86_64),
/// [`ArchRiscv64`](crate::riscv64::ArchRiscv64),
/// [`ArchLoongArch64`](crate::loongarch64::ArchLoongArch64) and
/// [`ArchMips64`](crate::mips64::ArchMips64). `A::UnwindRegs` is the type of the
/// architecture's register values, for example
/// [`UnwindRegsAarch64`](crate::aarch64::UnwindRegsAarch64).
///
/// This trait is sealed: it cannot be implemented outside of this crate.
pub trait Arch: Unwinding {}
