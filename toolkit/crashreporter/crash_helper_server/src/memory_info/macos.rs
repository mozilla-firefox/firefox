/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

use std::{
    ffi::{c_int, c_uint},
    mem::MaybeUninit,
    ptr::null_mut,
};

use anyhow::{bail, Result};
use crash_helper_common::crash_annotations::CrashAnnotation::{
    AvailablePhysicalMemory, AvailableSwapMemory, PurgeablePhysicalMemory, TotalPhysicalMemory,
};
use mach2::{
    kern_return::KERN_SUCCESS, mach_init::mach_host_self, mach_port::mach_port_deallocate,
    traps::mach_task_self, vm_page_size::vm_page_size, vm_statistics::vm_statistics64_data_t,
};
use nix::libc::{
    sysctl, xsw_usage, CTL_HW, CTL_VM, HOST_VM_INFO64, HOST_VM_INFO64_COUNT, HW_MEMSIZE,
    VM_SWAPUSAGE,
};

use crate::memory_info::MemoryInfo;

impl MemoryInfo {
    pub(crate) fn collect() -> MemoryInfo {
        let mut info = MemoryInfo::default();

        if let Ok(physical_memory_size) = sysctl_call::<usize>(CTL_HW, HW_MEMSIZE) {
            info.add_annotation(TotalPhysicalMemory, physical_memory_size);
        }

        if let Ok(stats) = host_statistics64() {
            // SAFETY: `vm_page_size` is read-only, this is always safe.
            let page_size = unsafe { vm_page_size };

            if let Some(res) = (stats.free_count as usize).checked_mul(page_size) {
                info.add_annotation(AvailablePhysicalMemory, res);
            }

            if let Some(res) = (stats.purgeable_count as usize).checked_mul(page_size) {
                info.add_annotation(PurgeablePhysicalMemory, res);
            }
        };

        if let Ok(swap_usage) = sysctl_call::<xsw_usage>(CTL_VM, VM_SWAPUSAGE) {
            info.add_annotation(AvailableSwapMemory, swap_usage.xsu_avail as usize);
        }

        info
    }
}

fn sysctl_call<T>(name1: c_int, name2: c_int) -> Result<T>
where
    T: Sized,
{
    let mut name = [name1, name2];
    let mut object = MaybeUninit::<T>::uninit();
    let mut object_len: usize = size_of_val(&object);

    // SAFETY: The `name` and `T`-typed objects are allocated on the stack and
    // alive for the entire duration of the `sysctl()` call. The `T`-typed
    // object is marked as correctly initialized only after having verified
    // that the call returned successfully.
    unsafe {
        let res = sysctl(
            name.as_mut_ptr(),
            name.len() as c_uint,
            object.as_mut_ptr().cast(),
            &mut object_len,
            null_mut(),
            0,
        );

        if res == 0 {
            Ok(object.assume_init())
        } else {
            bail!("sysctl() failed");
        }
    }
}

fn host_statistics64() -> Result<vm_statistics64_data_t> {
    let mut stats = MaybeUninit::<vm_statistics64_data_t>::uninit();
    let mut count = HOST_VM_INFO64_COUNT;

    // SAFETY: Calling `mach_host_self()` is always safe. The `stats` object and
    // `count` variable are allocated on the stack and alive for the entire
    // duration of the `host_statistics64()` call. The `stats` object is marked
    // as correctly initialized only after having verified that the call
    // returned successfully.
    unsafe {
        let host = mach_host_self();
        let res = nix::libc::host_statistics64(
            host,
            HOST_VM_INFO64,
            stats.as_mut_ptr().cast(),
            &mut count,
        );

        if mach_port_deallocate(mach_task_self(), host) != KERN_SUCCESS {
            log::error!("Could not deallocate right returned by mach_host_self()");
        }

        if res == KERN_SUCCESS {
            Ok(stats.assume_init())
        } else {
            bail!("host_statistics64() failed");
        }
    }
}
