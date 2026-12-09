/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

use super::MemoryInfo;
use crash_helper_common::crash_annotations::CrashAnnotation::{
    AvailablePageFile, AvailablePhysicalMemory, AvailableSwapMemory, AvailableVirtualMemory,
    TotalPageFile, TotalPhysicalMemory,
};
use procfs_core::{FromRead, Meminfo};

impl MemoryInfo {
    pub(crate) fn collect() -> MemoryInfo {
        let mut info = MemoryInfo::default();

        let Ok(proc_meminfo) = Meminfo::from_file("/proc/meminfo") else {
            // TODO: It's fine for this function to fail but we should be
            // returning some soft errors to record what went wrong.
            return info;
        };

        let commit_limit = proc_meminfo.commit_limit.unwrap_or(0) as usize;
        info.add_annotation(
            AvailablePageFile,
            commit_limit.saturating_sub(proc_meminfo.committed_as as usize),
        );

        info.add_annotation(AvailablePhysicalMemory, proc_meminfo.mem_free as usize);
        info.add_annotation(AvailableSwapMemory, proc_meminfo.swap_free as usize);

        if let Some(mem_available) = proc_meminfo.mem_available {
            info.add_annotation(AvailableVirtualMemory, mem_available as usize)
        }

        info.add_annotation(
            TotalPageFile,
            (proc_meminfo.mem_total as usize).saturating_add(proc_meminfo.swap_total as usize),
        );
        info.add_annotation(TotalPhysicalMemory, proc_meminfo.mem_total as usize);

        info
    }
}
