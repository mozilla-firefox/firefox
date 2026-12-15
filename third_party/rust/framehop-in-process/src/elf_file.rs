//! Mappings of loaded ELF modules' files that stay valid after the module is
//! unloaded.
//!
//! An in-process unwinder on Linux, Android and FreeBSD has to answer two
//! questions. How does it notice that modules were loaded or unloaded, so
//! that it knows when to rescan the module list? And what does it do about a
//! module that is unloaded while a walk reads its unwind info?
//!
//! # Noticing loads and unloads
//!
//! Unlike dyld on macOS, the dynamic linkers don't call back on loads and
//! unloads. glibc's `la_objopen` and `la_objclose` audit hooks only run in a
//! process started with `LD_AUDIT`, and bionic has no such hooks. So the
//! crate polls `dl_iterate_phdr` (see `dynamic_linker`). glibc, and bionic
//! from API level 30, count loads and unloads in `dlpi_adds` and `dlpi_subs`.
//! A scan stops at the first module if these counters haven't changed. The
//! frame header caches of libgcc and LLVM's libunwind use the same counters.
//! Without counters, `scan_loaded_modules` copies the whole list at most
//! every 100 ms. `apply_module_scan` then compares each module's address and
//! program headers with the ones it knows.
//!
//! # Unloading during a walk
//!
//! `dlclose` can unmap a module at any time, even between a scan and the walk
//! that uses it. There are three ways to deal with this.
//!
//! 1. Read the loaded module's memory and assume that it stays mapped. The
//!    argument is that a module whose code is on the stack can't be unloaded
//!    yet. The exception unwinders rely on this: libgcc, LLVM's libunwind and
//!    nongnu libunwind find a frame's module inside a `dl_iterate_phdr`
//!    callback, but read its unwind tables after the callback returns. This
//!    crate can't do that, for two reasons. framehop reads module data
//!    through Rust slices, and unmapping the memory of a slice that is in use
//!    is undefined behavior. And a walk that goes wrong can produce a return
//!    address in a module that was unloaded since the last scan. The walk
//!    then reads that module's unmapped tables.
//! 2. Run the whole walk inside a `dl_iterate_phdr` callback. glibc and
//!    bionic hold the dynamic linker's lock during the callback, and
//!    `dlclose` unmaps under the same lock, so every listed module stays
//!    mapped. This crate doesn't do it, for three reasons. Bionic runs
//!    library constructors under that lock, so the lock must be taken before
//!    any lock that a constructor may take, such as a profiler's thread
//!    registration lock. Taking them in the other order deadlocked Firefox on
//!    a phone. The lock is also recursive, so a walk from inside `dlopen` can
//!    see a half-updated list. That rules out walks of the current thread,
//!    such as a stack recorded in a library constructor. And every walk
//!    blocks `dlopen` and `dlclose` in all other threads.
//! 3. Read each module's read-only segments from a second, read-only mapping
//!    of its file, which only this crate unmaps. This crate does that. A
//!    module that was unloaded since the last scan then gives wrong frames at
//!    worst, never a read of unmapped memory, and a walk takes no lock besides
//!    the one around the unwinder. libunwindstack does the same
//!    (`MapInfo::CreateFileMemory`). Gecko's LUL also reads the file, but
//!    converts the unwind info into its own tables when it adds the module.
//!    The kernel maps the vDSO at exec and doesn't unmap it, so it is read in
//!    place. This assumes that the process doesn't unmap or move the vDSO
//!    itself, as checkpoint/restore tools such as CRIU do. Other modules
//!    without a file are skipped.
//!
//! Option 3 makes walks safe against unloading, but it relies on one
//! assumption that the crate can't check: nothing changes a mapped file while
//! its mapping exists. This is the same assumption that makes
//! `memmap2::Mmap::map` unsafe. On Linux, the unmodified pages of a
//! `MAP_PRIVATE` mapping are shared with the page cache, so a later write to
//! the file shows up in the mapping. That changes memory behind a Rust slice,
//! which is undefined behavior. A file truncated in place makes reads past its
//! new end raise SIGBUS. The checks in "Finding the file" only reject a file
//! that was replaced before it was mapped.
//!
//! The crate accepts this assumption, as libunwindstack does. The dynamic
//! linker maps the same files with `MAP_PRIVATE`, so changing a loaded
//! library in place already corrupts the process's own code. Shared libraries
//! and APKs are replaced, not changed in place, and on Android an app can't
//! write to its APK or to system libraries. One difference remains: walks
//! read pages such as `.eh_frame` that the process itself may never touch.
//! So a truncation that the process would survive can crash it during a walk.
//!
//! # Finding the file
//!
//! The file is found through the process's memory map (`/proc/self/maps` on
//! Linux and Android, `KERN_PROC_VMMAP` on FreeBSD), not `dlpi_name`, because
//! a library loaded from inside an APK starts at an offset in the APK, and
//! `dlpi_name` is empty for the main executable. The opened file must be the
//! one that is mapped, and its program header table must match the loaded
//! module's, so a file replaced on disk is rejected.
//!
//! Crash reporters such as minidump-writer list each mapping of a file at
//! file offset 0 as a module, so a minidump of a process with these mappings
//! lists most modules twice, at different addresses. The extra entries hold
//! no running code, so they don't change how frames are symbolicated.

use std::ffi::c_void;
use std::fs::File;
use std::io::ErrorKind;
use std::ops::Range;
use std::os::fd::AsRawFd;
use std::os::unix::fs::{FileExt, MetadataExt};
use std::sync::Arc;

use object::LittleEndian;
use object::elf::{PF_W, PT_LOAD, ProgramHeader64};
use object::pod::bytes_of_slice;

use super::module_data::RawModuleData;

unsafe extern "C" {
    fn mmap(addr: *mut c_void, len: usize, prot: i32, flags: i32, fd: i32, off: i64)
    -> *mut c_void;
    fn munmap(addr: *mut c_void, len: usize) -> i32;
    #[cfg(any(target_os = "linux", target_os = "android"))]
    fn getauxval(kind: u64) -> u64;
}

const PROT_READ: i32 = 1;
const MAP_PRIVATE: i32 = 2;
const MAP_FAILED: *mut c_void = !0usize as *mut c_void;

#[cfg(any(target_os = "linux", target_os = "android"))]
fn page_size() -> u64 {
    const AT_PAGESZ: u64 = 6;
    unsafe { getauxval(AT_PAGESZ) }
}

#[cfg(target_os = "freebsd")]
fn page_size() -> u64 {
    let mut page_size: std::ffi::c_int = 0;
    let size = std::ffi::c_int::try_from(size_of_val(&page_size)).unwrap();
    let result = unsafe { libc::elf_aux_info(libc::AT_PAGESZ, (&raw mut page_size).cast(), size) };
    if result == 0 {
        u64::try_from(page_size).unwrap_or(0)
    } else {
        0
    }
}

/// The address of the vDSO's ELF header, if the kernel provides a vDSO.
#[cfg(all(test, any(target_os = "linux", target_os = "android")))]
pub fn vdso_address() -> Option<u64> {
    const AT_SYSINFO_EHDR: u64 = 33;
    Some(unsafe { getauxval(AT_SYSINFO_EHDR) }).filter(|&addr| addr != 0)
}

/// The address of the vDSO's ELF header, if the kernel provides a vDSO.
///
/// This reads the auxiliary vector with `sysctl(KERN_PROC_AUXV)`, because
/// `elf_aux_info(3)` doesn't return `AT_KPRELOAD`.
#[cfg(target_os = "freebsd")]
pub fn vdso_address() -> Option<u64> {
    /// `Elf64_Auxinfo`.
    #[derive(Clone, Copy)]
    #[repr(C)]
    struct AuxInfo {
        kind: u64,
        value: u64,
    }
    // From FreeBSD's <sys/elf_common.h>. libc doesn't define it.
    const AT_KPRELOAD: u64 = 34;

    let mib = [
        libc::CTL_KERN,
        libc::KERN_PROC,
        libc::KERN_PROC_AUXV,
        unsafe { libc::getpid() },
    ];
    let mut auxv = vec![AuxInfo { kind: 0, value: 0 }; 256];
    let mut len = size_of_val(auxv.as_slice());
    let result = unsafe {
        libc::sysctl(
            mib.as_ptr(),
            4,
            auxv.as_mut_ptr().cast(),
            &raw mut len,
            std::ptr::null(),
            0,
        )
    };
    if result != 0 {
        return None;
    }
    auxv[..len / size_of::<AuxInfo>()]
        .iter()
        .find(|entry| entry.kind == AT_KPRELOAD)
        .map(|entry| entry.value)
        .filter(|&addr| addr != 0)
}

/// A read-only `PT_LOAD` segment and where its file bytes start in the
/// module's `RawModuleData`.
pub struct LoadSegment {
    pub svma: Range<u64>,
    pub data_offset: usize,
}

/// The file behind a module, from the process's memory map.
pub struct ModuleFile {
    pub path: String,
    /// The file offset of the ELF header.
    pub elf_offset: u64,
    /// The `st_dev` and `st_ino` of the file.
    dev: u64,
    inode: u64,
}

/// The error type for `map_module_file`.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum MapError {
    /// Another try may work, for example after running out of file
    /// descriptors or address space.
    Transient,
    /// The module can't be mapped while it stays loaded, for example because
    /// its file was replaced.
    Unsupported,
}

fn io_error(error: &std::io::Error) -> MapError {
    match error.kind() {
        ErrorKind::NotFound | ErrorKind::PermissionDenied | ErrorKind::UnexpectedEof => {
            MapError::Unsupported
        }
        _ => MapError::Transient,
    }
}

/// Where a module's bytes come from.
pub enum ModuleSource {
    File(ModuleFile),
    Vdso,
}

/// One mapping in the process's memory map.
struct Mapping {
    range: Range<u64>,
    /// The file offset of `range.start`.
    offset: u64,
    kind: MappingKind,
}

enum MappingKind {
    Vdso,
    /// A mapping of a file that is still at `path`.
    File {
        path: String,
        dev: u64,
        inode: u64,
    },
    Other,
}

/// A Linux `dev_t` from its major and minor numbers, as in glibc's and
/// bionic's `makedev`.
#[cfg(any(target_os = "linux", target_os = "android"))]
fn makedev(major: u64, minor: u64) -> u64 {
    ((major & 0xffff_f000) << 32)
        | ((major & 0xfff) << 8)
        | ((minor & 0xffff_ff00) << 12)
        | (minor & 0xff)
}

/// Parses a line of `/proc/self/maps`: `start-end perms offset dev inode
/// [path]`.
#[cfg(any(target_os = "linux", target_os = "android"))]
fn parse_maps_line(line: &str) -> Option<Mapping> {
    let mut fields = line.split_ascii_whitespace();
    let range = fields.next()?;
    let _perms = fields.next()?;
    let offset = u64::from_str_radix(fields.next()?, 16).ok()?;
    let dev = fields.next()?;
    let inode = fields.next()?;
    let path = fields.collect::<Vec<_>>().join(" ");
    let (start, end) = range.split_once('-')?;
    let range = u64::from_str_radix(start, 16).ok()?..u64::from_str_radix(end, 16).ok()?;
    let kind = if path == "[vdso]" {
        MappingKind::Vdso
    } else if inode != "0" && path.starts_with('/') && !path.ends_with(" (deleted)") {
        let (major, minor) = dev.split_once(':')?;
        MappingKind::File {
            path,
            dev: makedev(
                u64::from_str_radix(major, 16).ok()?,
                u64::from_str_radix(minor, 16).ok()?,
            ),
            inode: inode.parse().ok()?,
        }
    } else {
        MappingKind::Other
    };
    Some(Mapping {
        range,
        offset,
        kind,
    })
}

#[cfg(any(target_os = "linux", target_os = "android"))]
fn memory_map() -> Result<Vec<Mapping>, ()> {
    let maps = std::fs::read_to_string("/proc/self/maps").map_err(|_| ())?;
    Ok(maps.lines().filter_map(parse_maps_line).collect())
}

/// The memory map from `sysctl(KERN_PROC_VMMAP)`, which is what
/// `kinfo_getvmmap(3)` reads.
#[cfg(target_os = "freebsd")]
fn memory_map() -> Result<Vec<Mapping>, ()> {
    use std::ptr::{null, null_mut};

    let mib = [
        libc::CTL_KERN,
        libc::KERN_PROC,
        libc::KERN_PROC_VMMAP,
        unsafe { libc::getpid() },
    ];
    let mut buf = Vec::<u8>::new();
    loop {
        let mut len = 0;
        if unsafe { libc::sysctl(mib.as_ptr(), 4, null_mut(), &raw mut len, null(), 0) } != 0 {
            return Err(());
        }
        // The map can grow before the second call.
        len = len * 4 / 3;
        buf.resize(len, 0);
        let result = unsafe {
            libc::sysctl(
                mib.as_ptr(),
                4,
                buf.as_mut_ptr().cast(),
                &raw mut len,
                null(),
                0,
            )
        };
        if result == 0 {
            buf.truncate(len);
            break;
        }
        if std::io::Error::last_os_error().raw_os_error() != Some(libc::ENOMEM) {
            return Err(());
        }
    }

    let vdso = vdso_address();
    let mut mappings = Vec::new();
    let mut rest = &buf[..];
    // Each record is a `kinfo_vmentry` that ends after its path.
    while let Some(size) = rest.get(..4) {
        let Ok(size) = usize::try_from(i32::from_ne_bytes(size.try_into().unwrap())) else {
            break;
        };
        if size < std::mem::offset_of!(libc::kinfo_vmentry, kve_path) || size > rest.len() {
            break;
        }
        let mut entry: libc::kinfo_vmentry = unsafe { std::mem::zeroed() };
        let copied = size.min(size_of::<libc::kinfo_vmentry>());
        unsafe {
            std::ptr::copy_nonoverlapping(rest.as_ptr(), (&raw mut entry).cast::<u8>(), copied);
        }
        rest = &rest[size..];

        let range = entry.kve_start..entry.kve_end;
        let path_bytes: &[u8] = unsafe {
            std::slice::from_raw_parts(entry.kve_path.as_ptr().cast(), size_of_val(&entry.kve_path))
        };
        let path = std::ffi::CStr::from_bytes_until_nul(path_bytes)
            .ok()
            .and_then(|path| path.to_str().ok())
            .unwrap_or("");
        let kind = if vdso.is_some_and(|vdso| range.contains(&vdso)) {
            MappingKind::Vdso
        } else if entry.kve_type == libc::KVME_TYPE_VNODE && path.starts_with('/') {
            MappingKind::File {
                path: path.to_owned(),
                dev: entry.kve_vn_fsid,
                inode: entry.kve_vn_fileid,
            }
        } else {
            MappingKind::Other
        };
        mappings.push(Mapping {
            range,
            offset: entry.kve_offset,
            kind,
        });
    }
    Ok(mappings)
}

/// Finds the source of each module, given the address of the first byte of
/// its first `PT_LOAD` and that segment's `p_offset`. The source is `None`
/// for an address without a file-backed or vDSO mapping. Fails if the
/// process's memory map can't be read.
pub fn find_module_sources(modules: &[(u64, u64)]) -> Result<Vec<Option<ModuleSource>>, ()> {
    let mut sources: Vec<Option<ModuleSource>> = modules.iter().map(|_| None).collect();
    for mapping in memory_map()? {
        for (source, &(addr, first_load_offset)) in sources.iter_mut().zip(modules) {
            if source.is_some() || !mapping.range.contains(&addr) {
                continue;
            }
            match &mapping.kind {
                MappingKind::Vdso => *source = Some(ModuleSource::Vdso),
                MappingKind::File { path, dev, inode } => {
                    let Some(elf_offset) = (mapping.offset + (addr - mapping.range.start))
                        .checked_sub(first_load_offset)
                    else {
                        continue;
                    };
                    *source = Some(ModuleSource::File(ModuleFile {
                        path: path.clone(),
                        elf_offset,
                        dev: *dev,
                        inode: *inode,
                    }));
                }
                MappingKind::Other => {}
            }
        }
    }
    Ok(sources)
}

fn read_only_loads(
    phdrs: &[ProgramHeader64<LittleEndian>],
) -> impl Iterator<Item = (u64, u64, u64)> {
    let endian = LittleEndian;
    phdrs.iter().filter_map(move |phdr| {
        let filesz = phdr.p_filesz.get(endian);
        (phdr.p_type.get(endian) == PT_LOAD
            && phdr.p_flags.get(endian).0 & PF_W.0 == 0
            && filesz > 0)
            .then(|| (phdr.p_vaddr.get(endian), phdr.p_offset.get(endian), filesz))
    })
}

/// Maps the read-only segments of `file` and checks that its program header
/// table equals `phdrs`.
pub fn map_module_file(
    file: &ModuleFile,
    phdrs: &[ProgramHeader64<LittleEndian>],
) -> Result<(Arc<RawModuleData>, Vec<LoadSegment>), MapError> {
    use MapError::{Transient, Unsupported};

    let f = File::open(&file.path).map_err(|e| io_error(&e))?;
    let metadata = f.metadata().map_err(|e| io_error(&e))?;
    if metadata.ino() != file.inode || metadata.dev() != file.dev {
        return Err(Unsupported);
    }
    let file_len = metadata.len();

    let mut ehdr = [0u8; 64];
    f.read_exact_at(&mut ehdr, file.elf_offset)
        .map_err(|e| io_error(&e))?;
    // e_ident: ELF magic, ELFCLASS64, ELFDATA2LSB.
    if ehdr[0..6] != *b"\x7fELF\x02\x01" {
        return Err(Unsupported);
    }
    let e_phoff = u64::from_le_bytes(ehdr[32..40].try_into().unwrap());
    let e_phentsize = u16::from_le_bytes(ehdr[54..56].try_into().unwrap());
    let e_phnum = u16::from_le_bytes(ehdr[56..58].try_into().unwrap());
    let expected = bytes_of_slice(phdrs);
    if usize::from(e_phentsize) != size_of::<ProgramHeader64<LittleEndian>>()
        || usize::from(e_phnum) != phdrs.len()
    {
        return Err(Unsupported);
    }
    let mut file_phdrs = vec![0u8; expected.len()];
    let phdrs_offset = file.elf_offset.checked_add(e_phoff).ok_or(Unsupported)?;
    f.read_exact_at(&mut file_phdrs, phdrs_offset)
        .map_err(|e| io_error(&e))?;
    if file_phdrs != expected {
        return Err(Unsupported);
    }

    // The program headers equal the loaded module's, so these sums can only
    // overflow for a module that the dynamic linker couldn't have loaded.
    let lo = read_only_loads(phdrs)
        .map(|(_, off, _)| off)
        .min()
        .ok_or(Unsupported)?;
    let hi = read_only_loads(phdrs)
        .map(|(_, off, size)| off.checked_add(size))
        .try_fold(0, |max, end| end.map(|end| max.max(end)))
        .ok_or(Unsupported)?;
    let page_size = page_size().max(4096);
    let map_start = file.elf_offset.checked_add(lo).ok_or(Unsupported)? & !(page_size - 1);
    let map_end = file.elf_offset.checked_add(hi).ok_or(Unsupported)?;
    if map_end > file_len {
        return Err(Unsupported);
    }
    let map_len = usize::try_from(map_end - map_start).map_err(|_| Unsupported)?;
    let map_offset = i64::try_from(map_start).map_err(|_| Unsupported)?;
    let addr = unsafe {
        mmap(
            std::ptr::null_mut(),
            map_len,
            PROT_READ,
            MAP_PRIVATE,
            f.as_raw_fd(),
            map_offset,
        )
    };
    if addr == MAP_FAILED {
        return Err(Transient);
    }
    let data = Arc::new(unsafe { RawModuleData::from_mapping(addr.cast(), map_len) });
    let loads = read_only_loads(phdrs)
        .map(|(vaddr, off, size)| LoadSegment {
            svma: vaddr..vaddr + size,
            data_offset: (file.elf_offset + off - map_start) as usize,
        })
        .collect();
    Ok((data, loads))
}

/// Describes the vDSO's read-only segments in place. The kernel maps the
/// vDSO at exec and never unmaps it, so unlike a library it can be read
/// directly.
///
/// # Safety
///
/// `base_avma` and `phdrs` must describe the vDSO.
pub unsafe fn borrow_vdso(
    base_avma: u64,
    phdrs: &[ProgramHeader64<LittleEndian>],
) -> Result<(Arc<RawModuleData>, Vec<LoadSegment>), ()> {
    let lo = read_only_loads(phdrs)
        .map(|(vaddr, _, _)| vaddr)
        .min()
        .ok_or(())?;
    let hi = read_only_loads(phdrs)
        .map(|(vaddr, _, size)| vaddr + size)
        .max()
        .ok_or(())?;
    // Only the segments themselves are read: `get_module_elf` keeps every
    // slice inside one of `loads`, so gaps between them are never touched.
    let data = unsafe { RawModuleData::new((base_avma + lo) as *const u8, (hi - lo) as usize) };
    let loads = read_only_loads(phdrs)
        .map(|(vaddr, _, size)| LoadSegment {
            svma: vaddr..vaddr + size,
            data_offset: (vaddr - lo) as usize,
        })
        .collect();
    Ok((Arc::new(data), loads))
}

/// # Safety
///
/// `addr..addr + len` must be a mapping that `map_module_file` created and
/// that nothing reads anymore.
pub unsafe fn unmap(addr: *const u8, len: usize) {
    unsafe { munmap(addr.cast_mut().cast(), len) };
}
