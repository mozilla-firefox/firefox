use self::reader::ProcfsAuxvIter;
use super::Pid;
use super::process_inspection::{self, ProcessInspector};
use crate::serializers::*;
use error_graph::WriteErrorList;
use failspot::failspot;
use libc::c_ulong;
use std::io::{self, BufReader};
use thiserror::Error;

mod reader;

/// Kernel constants for various auxv fields
///
/// As is customary, some platforms expose these kernel constants in their libc and some don't.
/// We just define them here ourselves for consistency.
///
/// https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/tree/include/uapi/linux/auxvec.h?h=v7.3.8
/// https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/tree/arch/arm/include/uapi/asm/auxvec.h?h=v7.3.8
/// https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/tree/arch/arm64/include/uapi/asm/auxvec.h?h=v7.3.8
/// https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/tree/arch/x86/include/uapi/asm/auxvec.h?h=v7.3.8
mod auxv_key {
    use libc::c_ulong;
    pub const AT_NULL: c_ulong = 0;
    pub const AT_PHDR: c_ulong = 3;
    pub const AT_PHNUM: c_ulong = 5;
    pub const AT_ENTRY: c_ulong = 9;
    pub const AT_SYSINFO_EHDR: c_ulong = 33;
}

/// An auxv key-value pair.
#[derive(Debug, PartialEq, Eq)]
struct AuxvPair {
    pub key: c_ulong,
    pub value: c_ulong,
}

/// Auxv info that can be passed from crashing process
///
/// Since `/proc/{pid}/auxv` can sometimes be inaccessible, the calling process should prefer to transfer this
/// information directly using the Linux `getauxval()` call (if possible).
///
/// Any field that is set to `0` will be considered unset. In that case, minidump-writer might try other techniques
/// to obtain it (like reading `/proc/{pid}/auxv`).
#[repr(C)]
#[derive(Clone, Debug, Default)]
pub struct DirectAuxvDumpInfo {
    /// The value of `getauxval(AT_PHNUM)`
    pub program_header_count: usize,
    /// The value of `getauxval(AT_PHDR)`
    pub program_header_address: usize,
    /// The value of `getauxval(AT_SYSINFO_EHDR)`
    pub linux_gate_address: usize,
    /// The value of `getauxval(AT_ENTRY)`
    pub entry_address: usize,
}

impl From<DirectAuxvDumpInfo> for AuxvDumpInfo {
    fn from(f: DirectAuxvDumpInfo) -> AuxvDumpInfo {
        AuxvDumpInfo {
            program_header_count: (f.program_header_count > 0).then_some(f.program_header_count),
            program_header_address: (f.program_header_address > 0)
                .then_some(f.program_header_address),
            linux_gate_address: (f.linux_gate_address > 0).then_some(f.linux_gate_address),
            entry_address: (f.entry_address > 0).then_some(f.entry_address),
        }
    }
}

#[derive(Debug, Default)]
pub struct AuxvDumpInfo {
    program_header_count: Option<usize>,
    program_header_address: Option<usize>,
    linux_gate_address: Option<usize>,
    entry_address: Option<usize>,
}

impl AuxvDumpInfo {
    pub fn try_filling_missing_info(
        &mut self,
        process_inspector: &dyn ProcessInspector,
        pid: Pid,
        mut soft_errors: impl WriteErrorList<AuxvError>,
    ) -> Result<(), AuxvError> {
        if self.is_complete() {
            return Ok(());
        }

        let auxv_path = format!("/proc/{pid}/auxv");
        let auxv_file = process_inspector
            .read_file(auxv_path.clone().into())
            .map_err(|e| AuxvError::OpenError(auxv_path, e))?;

        for pair_result in ProcfsAuxvIter::new(BufReader::new(auxv_file)) {
            let AuxvPair { key, value } = match pair_result {
                Ok(pair) => pair,
                Err(e) => {
                    soft_errors.push(e);
                    continue;
                }
            };
            let dest_field = match key {
                auxv_key::AT_PHNUM => &mut self.program_header_count,
                auxv_key::AT_PHDR => &mut self.program_header_address,
                auxv_key::AT_SYSINFO_EHDR => &mut self.linux_gate_address,
                auxv_key::AT_ENTRY => &mut self.entry_address,
                _ => continue,
            };
            dest_field.get_or_insert(value.try_into().unwrap());
        }

        failspot!(
            FillMissingAuxvInfo
            soft_errors.push(AuxvError::IOError(io::Error::other("failspot requested error")))
        );

        Ok(())
    }
    pub fn get_program_header_count(&self) -> Option<usize> {
        self.program_header_count
    }
    pub fn get_program_header_address(&self) -> Option<usize> {
        self.program_header_address
    }
    pub fn get_linux_gate_address(&self) -> Option<usize> {
        self.linux_gate_address
    }
    pub fn get_entry_address(&self) -> Option<usize> {
        self.entry_address
    }
    pub fn is_complete(&self) -> bool {
        self.program_header_count.is_some()
            && self.program_header_address.is_some()
            && self.linux_gate_address.is_some()
            && self.entry_address.is_some()
    }
}

#[derive(Debug, Error, serde::Serialize)]
pub enum AuxvError {
    #[error("Failed to open file {0}")]
    OpenError(String, #[source] process_inspection::Error),
    #[error("IO Error")]
    IOError(#[serde(serialize_with = "serialize_io_error")] io::Error),
}
