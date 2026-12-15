use std::ops::Deref;
use std::sync::Arc;

/// Bytes that unwind info is read from: memory that stays mapped for as long
/// as the module is in the unwinder, or a mapping of the module's file that
/// this crate owns.
#[derive(Debug)]
pub struct RawModuleData {
    base_ptr: *const u8,
    pub(crate) byte_len: usize,
    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    backing: Backing,
}

#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
#[derive(Debug)]
enum Backing {
    /// Memory owned by someone else, such as a loaded module's image.
    Borrowed,
    /// A read-only mapping that this crate created and unmaps on drop.
    Mapping,
}

impl RawModuleData {
    /// # Safety
    ///
    /// - `base_ptr` must be a valid pointer to initialized data of length `byte_len`
    /// - The `RawModuleData` object must not outlive this data. It must be dropped
    ///   before the module is unloaded.
    pub unsafe fn new(base_ptr: *const u8, byte_len: usize) -> Self {
        Self {
            base_ptr,
            byte_len,
            #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
            backing: Backing::Borrowed,
        }
    }

    /// Takes ownership of a mapping created with `mmap`, which is unmapped
    /// when this is dropped.
    ///
    /// # Safety
    ///
    /// `addr..addr + len` must be a readable mapping that nothing else
    /// unmaps, and whose contents nothing changes.
    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    pub unsafe fn from_mapping(addr: *const u8, len: usize) -> Self {
        Self {
            base_ptr: addr,
            byte_len: len,
            backing: Backing::Mapping,
        }
    }

    pub fn slice(
        self: &Arc<Self>,
        start_byte_offset: usize,
        byte_len: usize,
    ) -> Option<ModuleDataSlice> {
        if start_byte_offset > self.byte_len {
            return None;
        }
        let end_byte_offset = start_byte_offset.checked_add(byte_len)?;
        if end_byte_offset > self.byte_len {
            return None;
        }
        Some(ModuleDataSlice::Mapped {
            module_data: Arc::clone(self),
            start_byte_offset,
            byte_len,
        })
    }

    /// # Safety
    ///
    /// The passed offsets must describe a range within `0..self.byte_len`.
    unsafe fn make_u8_slice(&self, start_byte_offset: usize, byte_len: usize) -> &[u8] {
        let start_ptr = unsafe { self.base_ptr.byte_add(start_byte_offset) };
        unsafe { std::slice::from_raw_parts(start_ptr, byte_len) }
    }
}

#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
impl Drop for RawModuleData {
    fn drop(&mut self) {
        if let Backing::Mapping = self.backing {
            unsafe { crate::elf_file::unmap(self.base_ptr, self.byte_len) };
        }
    }
}

unsafe impl Send for RawModuleData {}
unsafe impl Sync for RawModuleData {}

/// Section data for a framehop module: either a slice of a loaded module's
/// memory, or data that the unwinder owns, such as the `.eh_frame` of a JIT
/// code range.
#[derive(Debug)]
pub enum ModuleDataSlice {
    Mapped {
        module_data: Arc<RawModuleData>,
        start_byte_offset: usize,
        byte_len: usize,
    },
    Owned(Arc<[u8]>),
}

impl Deref for ModuleDataSlice {
    type Target = [u8];

    fn deref(&self) -> &[u8] {
        match self {
            // Safety: validated range during construction
            Self::Mapped {
                module_data,
                start_byte_offset,
                byte_len,
            } => unsafe { module_data.make_u8_slice(*start_byte_offset, *byte_len) },
            Self::Owned(data) => data,
        }
    }
}
