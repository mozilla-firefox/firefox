/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#[cfg(any(target_os = "android", target_os = "linux"))]
mod linux;

#[cfg(target_os = "macos")]
mod macos;

#[cfg(target_os = "windows")]
mod windows;

use std::collections::HashMap;

use crate::crash_generation::{make_annotation_u32, make_annotation_usize};
use crash_helper_common::crash_annotations::CrashAnnotation::{
    self, AvailablePageFile, AvailablePhysicalMemory, AvailableSwapMemory, AvailableVirtualMemory,
    PurgeablePhysicalMemory, SystemMemoryUsePercentage, TotalPageFile, TotalPhysicalMemory,
    TotalVirtualMemory,
};
use mozannotation_server::CAnnotation;

#[derive(Default)]
pub(crate) struct MemoryInfo {
    values: HashMap<CrashAnnotation, usize>,
}

impl MemoryInfo {
    fn add_annotation(&mut self, id: CrashAnnotation, value: usize) {
        assert!(matches!(
            id,
            AvailablePageFile
                | AvailablePhysicalMemory
                | AvailableSwapMemory
                | AvailableVirtualMemory
                | PurgeablePhysicalMemory
                | SystemMemoryUsePercentage
                | TotalPageFile
                | TotalPhysicalMemory
                | TotalVirtualMemory
        ));

        self.values.insert(id, value);
    }

    pub(crate) fn into_annotations(self) -> Vec<CAnnotation> {
        self.values
            .into_iter()
            .map(|(id, value)| {
                // TODO: We could change this to be a usize like all the other
                // numbers, but for the time being let's stick with it.
                if id == SystemMemoryUsePercentage {
                    make_annotation_u32(id, value as u32)
                } else {
                    make_annotation_usize(id, value)
                }
            })
            .collect()
    }
}
