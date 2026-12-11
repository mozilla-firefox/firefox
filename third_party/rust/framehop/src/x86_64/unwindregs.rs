use core::fmt::Debug;

use crate::display_utils::HexNum;

/// The register values for unwinding on x86_64.
///
/// Unwinding needs `rip`, `rsp` and `rbp`, which [`UnwindRegsX86_64::new`] takes. You can
/// also supply the other general-purpose registers with [`UnwindRegsX86_64::set`], for
/// the uncommon DWARF CFI expressions that read them. These values only describe the
/// frame they were sampled in: after each step to the caller, a register other than
/// `rsp` and `rbp` stays set only if the unwind information restored it.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct UnwindRegsX86_64 {
    ip: u64,
    regs: [u64; 16],
    valid_regs: u16,
}

/// A general-purpose register of x86_64, for [`UnwindRegsX86_64::get`] and
/// [`UnwindRegsX86_64::set`]. The order is that of the DWARF register numbers.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[repr(u8)]
#[allow(missing_docs)]
pub enum Reg {
    RAX,
    RDX,
    RCX,
    RBX,
    RSI,
    RDI,
    RBP,
    RSP,
    R8,
    R9,
    R10,
    R11,
    R12,
    R13,
    R14,
    R15,
}

impl UnwindRegsX86_64 {
    /// Create a set of unwind register values. The other general-purpose registers are
    /// unknown.
    pub fn new(ip: u64, sp: u64, bp: u64) -> Self {
        let mut r = Self {
            ip,
            regs: Default::default(),
            valid_regs: 0,
        };
        r.set_sp(sp);
        r.set_bp(bp);
        r
    }

    #[inline(always)]
    fn valid_reg_bit(reg: Reg) -> u16 {
        1u16 << (reg as u8)
    }

    /// Get the value of `reg`. Returns `None` if the value is unknown: if it was not
    /// supplied for the sampled frame, or if the unwind information of the stepped
    /// frames did not restore it.
    #[inline(always)]
    pub fn get(&self, reg: Reg) -> Option<u64> {
        if self.valid_regs & Self::valid_reg_bit(reg) != 0 {
            Some(self.get_raw(reg))
        } else {
            None
        }
    }

    /// The stored value of `reg`, even if it is unknown.
    #[inline(always)]
    pub(crate) fn get_raw(&self, reg: Reg) -> u64 {
        self.regs[reg as usize]
    }

    /// Set the value of `reg`.
    #[inline(always)]
    pub fn set(&mut self, reg: Reg, value: u64) {
        self.regs[reg as usize] = value;
        self.valid_regs |= Self::valid_reg_bit(reg);
    }

    #[inline(always)]
    pub(crate) fn clear_unrestored_caller_registers(&mut self) {
        self.valid_regs &= Self::valid_reg_bit(Reg::RBP) | Self::valid_reg_bit(Reg::RSP);
    }

    /// Get the instruction pointer. After an unwind step, this is the return address
    /// of the stepped frame.
    #[inline(always)]
    pub fn ip(&self) -> u64 {
        self.ip
    }

    /// Set the instruction pointer.
    #[inline(always)]
    pub fn set_ip(&mut self, ip: u64) {
        self.ip = ip
    }

    /// Get the stack pointer value (rsp).
    #[inline(always)]
    pub fn sp(&self) -> u64 {
        self.get_raw(Reg::RSP)
    }

    /// Set the stack pointer value (rsp).
    #[inline(always)]
    pub fn set_sp(&mut self, sp: u64) {
        self.set(Reg::RSP, sp)
    }

    /// Get the frame pointer value (rbp).
    #[inline(always)]
    pub fn bp(&self) -> u64 {
        self.get_raw(Reg::RBP)
    }

    /// Set the frame pointer value (rbp).
    #[inline(always)]
    pub fn set_bp(&mut self, bp: u64) {
        self.set(Reg::RBP, bp)
    }
}

impl Debug for UnwindRegsX86_64 {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.debug_struct("UnwindRegsX86_64")
            .field("ip", &HexNum(self.ip()))
            .field("rax", &self.get(Reg::RAX).map(HexNum))
            .field("rdx", &self.get(Reg::RDX).map(HexNum))
            .field("rcx", &self.get(Reg::RCX).map(HexNum))
            .field("rbx", &self.get(Reg::RBX).map(HexNum))
            .field("rsi", &self.get(Reg::RSI).map(HexNum))
            .field("rdi", &self.get(Reg::RDI).map(HexNum))
            .field("rbp", &self.get(Reg::RBP).map(HexNum))
            .field("rsp", &self.get(Reg::RSP).map(HexNum))
            .field("r8", &self.get(Reg::R8).map(HexNum))
            .field("r9", &self.get(Reg::R9).map(HexNum))
            .field("r10", &self.get(Reg::R10).map(HexNum))
            .field("r11", &self.get(Reg::R11).map(HexNum))
            .field("r12", &self.get(Reg::R12).map(HexNum))
            .field("r13", &self.get(Reg::R13).map(HexNum))
            .field("r14", &self.get(Reg::R14).map(HexNum))
            .field("r15", &self.get(Reg::R15).map(HexNum))
            .finish()
    }
}

#[cfg(test)]
mod test {
    use super::*;

    #[test]
    fn clear_unrestored_caller_registers_keeps_frame_registers() {
        let mut regs = UnwindRegsX86_64::new(0x100, 0x200, 0x300);
        regs.set(Reg::RAX, 0x400);
        regs.set(Reg::RBX, 0x500);

        regs.clear_unrestored_caller_registers();

        assert_eq!(regs.ip(), 0x100);
        assert_eq!(regs.get(Reg::RSP), Some(0x200));
        assert_eq!(regs.get(Reg::RBP), Some(0x300));
        assert_eq!(regs.get(Reg::RAX), None);
        assert_eq!(regs.get(Reg::RBX), None);
    }
}
