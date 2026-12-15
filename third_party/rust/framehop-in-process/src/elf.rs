//! Building a framehop module for a loaded ELF module.
//!
//! Only the program headers (as reported by `dl_iterate_phdr(3)`) are used.
//! The bytes come from this crate's mapping of the module's file (see
//! `elf_file`), and every slice lies inside one of the read-only `PT_LOAD`
//! segments. The section headers are usually at the end of the file, outside
//! of the mapping. They could be read from the file, but they can be
//! stripped, and the vDSO has no file. So `.text`, `.got` and `.eh_frame`
//! aren't looked up by name. Instead, this module recovers what it can from
//! the program headers and from the `.eh_frame_hdr` that `PT_GNU_EH_FRAME`
//! points to. libunwind's in-process path does the same, in
//! `dwarf/Gfind_proc_info-lsb.c`.
//!
//! # Consequences of the program-headers-only approach
//!
//! - **`.text` bounds are approximate.** We hand framehop the whole
//!   executable `PT_LOAD` as `text_svma`, which typically also contains
//!   `.plt`, `.plt.got`, `.init`, `.fini`, and similar code sections. This
//!   only affects framehop's instruction-analysis fallback (used when DWARF
//!   CFI is missing); DWARF is consulted first so wrong unwinds are rare.
//! - **`.eh_frame` length is over-estimated.** We bound it to the end of
//!   the `PT_LOAD` that contains it. gimli walks entries until it hits the
//!   zero-length CIE terminator, which GCC/Clang/LLD always emit; overshoot
//!   is harmless. The bound can't extend past that segment: every slice must
//!   lie inside one of the read-only segments in `loads`. For the vDSO, which
//!   is read in place, the gaps between segments may be unmapped.
//! - **No `.got`.** Prevents resolving `DW_EH_PE_datarel` pointers. Only
//!   matters for personality/LSDA lookups (C++ exception dispatch), not for
//!   stack walking. Could be recovered from `PT_DYNAMIC`/`DT_PLTGOT` if
//!   ever needed.
//! - **No `.debug_frame`.** No `PT_LOAD` covers it. Fine on Linux:
//!   `.eh_frame` is always emitted for C/C++/Rust.
//! - **`.eh_frame_hdr` encoding restriction.** Only
//!   `DW_EH_PE_pcrel | DW_EH_PE_sdata4` is decoded. GNU ld and LLD emit
//!   this encoding on all the architectures this crate supports. Other
//!   encodings mean the module silently gets no `.eh_frame` and framehop
//!   can't unwind through it.
//! - **Upside: works on section-stripped binaries.** Section headers can
//!   legally be stripped (some Android AOSP builds do this). Program
//!   headers must stay for the loader to work, so we're unaffected.

use std::ops::Range;
use std::sync::Arc;

use object::LittleEndian;
use object::elf::{PF_W, PF_X, PT_GNU_EH_FRAME, PT_LOAD, ProgramHeader64};

use framehop::{ExplicitModuleSectionInfo, Module};

use super::elf_file::LoadSegment;
use super::module_data::{ModuleDataSlice, RawModuleData};

/// Produce a framehop `Module` for the module with load bias `base_avma` and
/// program header table `phdrs`, reading its read-only segments from `data`
/// at the offsets that `loads` gives.
pub fn get_module_elf(
    base_avma: u64,
    phdrs: &[ProgramHeader64<LittleEndian>],
    module_data: &Arc<RawModuleData>,
    loads: &[LoadSegment],
) -> Result<Module<ModuleDataSlice>, ()> {
    let endian = LittleEndian;

    let mut min_vaddr = u64::MAX;
    let mut max_vaddr = 0u64;
    let mut text_svma: Option<Range<u64>> = None;
    let mut eh_frame_hdr_svma: Option<Range<u64>> = None;

    for phdr in phdrs {
        let p_type = phdr.p_type.get(endian);
        let p_vaddr = phdr.p_vaddr.get(endian);
        let p_memsz = phdr.p_memsz.get(endian);
        let p_flags = phdr.p_flags.get(endian);
        match p_type {
            PT_LOAD => {
                min_vaddr = min_vaddr.min(p_vaddr);
                max_vaddr = max_vaddr.max(p_vaddr + p_memsz);
                if p_flags.0 & PF_X.0 != 0 && p_flags.0 & PF_W.0 == 0 {
                    // First executable PT_LOAD wins; there's usually only one.
                    text_svma.get_or_insert(p_vaddr..p_vaddr + phdr.p_filesz.get(endian));
                }
            }
            PT_GNU_EH_FRAME => {
                eh_frame_hdr_svma = Some(p_vaddr..p_vaddr + p_memsz);
            }
            _ => {}
        }
    }

    if min_vaddr == u64::MAX {
        return Err(()); // no PT_LOAD
    }
    let text_svma = text_svma.ok_or(())?;

    // Runtime range of everything mapped for this module.
    let module_start_avma = base_avma + min_vaddr;
    let module_end_avma = base_avma + max_vaddr;

    // Each slice must fall inside a single read-only segment from `loads`.
    let containing_load =
        |svma: u64| -> Option<&LoadSegment> { loads.iter().find(|load| load.svma.contains(&svma)) };

    let svma_to_slice = |svma_range: &Range<u64>| -> Option<ModuleDataSlice> {
        let load = containing_load(svma_range.start)?;
        if svma_range.end > load.svma.end {
            return None;
        }
        let start_offset = load.data_offset + (svma_range.start - load.svma.start) as usize;
        let byte_len = svma_range.end.checked_sub(svma_range.start)? as usize;
        module_data.slice(start_offset, byte_len)
    };

    // Decode PT_GNU_EH_FRAME to recover .eh_frame's SVMA. Mirrors
    // libunwind's dwarf_callback() in Gfind_proc_info-lsb.c.
    let (eh_frame_svma, eh_frame_slice, eh_frame_hdr_slice) =
        if let Some(hdr_range) = eh_frame_hdr_svma.as_ref() {
            let hdr_slice = svma_to_slice(hdr_range);
            let (eh_frame_range, eh_frame_bytes) = hdr_slice
                .as_ref()
                .and_then(|hdr| {
                    decode_eh_frame_ptr(hdr, hdr_range.start).and_then(|eh_frame_start_svma| {
                        // Without section headers we don't know where .eh_frame
                        // ends, so use the end of its segment. gimli stops at the
                        // zero-length CIE terminator inside .eh_frame itself.
                        let load = containing_load(eh_frame_start_svma)?;
                        let range = eh_frame_start_svma..load.svma.end;
                        let slice = svma_to_slice(&range);
                        Some((range, slice))
                    })
                })
                .map_or((None, None), |(range, slice)| (Some(range), slice));
            (eh_frame_range, eh_frame_bytes, hdr_slice)
        } else {
            (None, None, None)
        };

    let section_info = ExplicitModuleSectionInfo {
        base_svma: 0,
        text_svma: Some(text_svma.clone()),
        text: svma_to_slice(&text_svma),
        stubs_svma: None,
        stub_helper_svma: None,
        got_svma: None,
        unwind_info: None,
        eh_frame_svma,
        eh_frame: eh_frame_slice,
        eh_frame_hdr_svma,
        eh_frame_hdr: eh_frame_hdr_slice,
        debug_frame: None,
        text_segment_svma: None,
        text_segment: None,
        pdata: None,
        rdata_svma: None,
        rdata: None,
        xdata_svma: None,
        xdata: None,
    };

    // framehop keeps the name only for debugging. Each change to the module
    // list copies all modules, so leave it empty.
    let module = Module::new(
        String::new(),
        module_start_avma..module_end_avma,
        base_avma,
        section_info,
    );

    Ok(module)
}

/// Decode the `eh_frame_ptr` field in an `.eh_frame_hdr` and return the
/// SVMA of `.eh_frame`. Returns `None` if the header uses an encoding we
/// don't handle.
///
/// The `.eh_frame_hdr` layout (LSB Core Spec) is:
///
/// ```text
///   u8   version           // must be 1
///   u8   eh_frame_ptr_enc
///   u8   fde_count_enc
///   u8   table_enc
///   ...  eh_frame_ptr      // encoded per eh_frame_ptr_enc, at offset 4
/// ```
///
/// In practice the pointer is `DW_EH_PE_pcrel | DW_EH_PE_sdata4`: a
/// 4-byte signed offset from the field's own address to `.eh_frame`.
fn decode_eh_frame_ptr(hdr_bytes: &[u8], hdr_svma_start: u64) -> Option<u64> {
    // DW_EH_PE_* constants from LSB DWARF exception header encoding.
    const DW_EH_PE_PCREL: u8 = 0x10;
    const DW_EH_PE_SDATA4: u8 = 0x0b;

    if hdr_bytes.len() < 8 {
        return None;
    }
    if hdr_bytes[0] != 1 {
        // Unknown version.
        return None;
    }
    let eh_frame_ptr_enc = hdr_bytes[1];
    if eh_frame_ptr_enc != (DW_EH_PE_PCREL | DW_EH_PE_SDATA4) {
        // Only the common LSB encoding is handled. GNU ld and LLD always
        // emit it.
        return None;
    }

    let raw = i32::from_le_bytes(hdr_bytes[4..8].try_into().ok()?);
    // PC-relative from the address of the eh_frame_ptr field itself.
    let field_svma = hdr_svma_start + 4;
    let eh_frame_svma = field_svma.wrapping_add_signed(i64::from(raw));
    Some(eh_frame_svma)
}
