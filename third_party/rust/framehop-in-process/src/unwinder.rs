use std::cell::UnsafeCell;
use std::collections::{HashMap, HashSet};
#[cfg(target_os = "macos")]
use std::ffi::c_void;
use std::ops::Range;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use framehop::{
    CacheNative, ExplicitModuleSectionInfo, FrameAddress, Module, MustNotAllocateDuringUnwind,
    SharedCacheNative, UnwindRegsNative, UnwinderNative,
};

#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
use crate::dynamic_linker::{self, LoadCounters, LoadedModule as ListedModule};
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
use crate::elf::get_module_elf;
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
use crate::elf_file::{MapError, ModuleSource, borrow_vdso, find_module_sources, map_module_file};
#[cfg(target_os = "macos")]
use crate::macho::get_module_macho;
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
use object::LittleEndian;
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
use object::elf::ProgramHeader64;

use super::module_data::{ModuleDataSlice, RawModuleData};

/// Unwinds the native stacks of threads in the current process.
///
/// It knows the process's modules and their unwind information. Keep it up
/// to date with `add_module_macho` and `remove_module_macho` on macOS, and
/// with `refresh_modules` on Linux, Android and FreeBSD.
///
/// # Threads
///
/// All methods take `&self`, and any thread can call them, also at the same
/// time as other threads.
///
/// To walk a stack, make a [`Walker`] with [`walker`](Self::walker). A walker
/// uses the module list as it was when the walker was made. Its walks don't
/// allocate, free or wait for other threads, so it can walk a suspended
/// thread whatever locks that thread holds. Make the walker before you
/// suspend the thread, and drop it after you resume the thread.
///
/// A change to the module list copies the list, changes the copy and
/// publishes it for the walkers that are made afterwards. The change never
/// waits for walkers, except in `remove_module_macho`. It frees the copies
/// that no walker uses anymore. Walkers never free them.
///
/// Changes allocate and take a mutex, which walkers never take. So a walk
/// can run at any time, also on a thread that is in the middle of a change,
/// for example from a malloc hook.
///
/// # macOS
///
/// Walks read unwind information directly from the loaded images. So
/// `remove_module_macho` waits until all walkers that were made before it
/// are dropped. The image can be unmapped once it returns.
///
/// # Linux, Android and FreeBSD
///
/// There are no notifications for module loads and unloads, and `dlclose`
/// can unmap a module at any time. So walks never read a loaded module's
/// memory: each module's read-only segments come from this crate's own
/// read-only mapping of the module's file. The mapping stays until
/// `refresh_modules` has removed the module and no walker uses a module list
/// with it anymore. A module that was unloaded since the last refresh gives
/// wrong frames at worst, never a read of unmapped memory.
pub struct Unwinder {
    /// The module list for new walkers.
    current: SnapshotCell,
    state: Mutex<State>,
    /// Serializes `refresh_modules`. It is taken before `state` and before
    /// the dynamic linker's lock.
    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    refresh: Mutex<()>,
    caches: CachePool,
}

/// One version of the module list.
struct Snapshot {
    framehop: UnwinderNative<ModuleDataSlice>,
}

/// What the methods that change the module list share, behind
/// `Unwinder::state`.
struct State {
    /// The newest module list. Each change publishes a copy of it.
    framehop: UnwinderNative<ModuleDataSlice>,
    all_modules: HashMap<usize, LoadedModule>,
    /// The start addresses of the ranges added with
    /// `add_code_range_with_eh_frame`.
    code_ranges: HashSet<u64>,
    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    elf: ElfModuleList,
    /// Module lists that were replaced, until no walker uses them anymore.
    /// Holding them here means that walkers never drop the last reference.
    retired: Vec<Arc<Snapshot>>,
}

struct LoadedModule {
    /// The module's data. Only macOS reads it, to check that removing the
    /// module released all other references.
    #[cfg_attr(not(any(test, target_os = "macos")), allow(dead_code))]
    data: Arc<RawModuleData>,
    /// The start of the module's address range, which framehop's
    /// `remove_module` takes. It differs from the base AVMA for an ELF
    /// module whose first `PT_LOAD` has a nonzero `p_vaddr`.
    framehop_key: u64,
    #[cfg(all(
        test,
        any(target_os = "linux", target_os = "android", target_os = "freebsd")
    ))]
    name: String,
}

/// The module list for new walkers. A walker clones the `Arc`, and a change
/// replaces it. Both happen under a spin lock that is held for nothing else,
/// and neither allocates or frees, so taking a walker never waits for long.
struct SnapshotCell {
    locked: AtomicBool,
    snapshot: UnsafeCell<Arc<Snapshot>>,
}

// SAFETY: `snapshot` is only accessed while `locked` is held.
unsafe impl Sync for SnapshotCell {}

struct SpinGuard<'a>(&'a AtomicBool);

impl Drop for SpinGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

impl SnapshotCell {
    fn new(snapshot: Arc<Snapshot>) -> Self {
        Self {
            locked: AtomicBool::new(false),
            snapshot: UnsafeCell::new(snapshot),
        }
    }

    fn lock(&self) -> SpinGuard<'_> {
        let mut spins = 0u32;
        while self
            .locked
            .compare_exchange_weak(false, true, Ordering::Acquire, Ordering::Relaxed)
            .is_err()
        {
            // The holder may have been preempted, or suspended by a sampler.
            spins += 1;
            if spins < 64 {
                std::hint::spin_loop();
            } else {
                std::thread::yield_now();
            }
        }
        SpinGuard(&self.locked)
    }

    fn load(&self) -> Arc<Snapshot> {
        let _guard = self.lock();
        // SAFETY: the lock is held.
        unsafe { (*self.snapshot.get()).clone() }
    }

    fn replace(&self, snapshot: Arc<Snapshot>) -> Arc<Snapshot> {
        let _guard = self.lock();
        // SAFETY: the lock is held.
        unsafe { std::mem::replace(&mut *self.snapshot.get(), snapshot) }
    }
}

/// The number of caches that walkers use without allocating. More walkers
/// than this at the same time allocate a cache each.
const CACHE_POOL_SIZE: usize = 4;

type Cache = CacheNative<MustNotAllocateDuringUnwind>;

/// Scratch memory for walks. All caches share one set of cached unwind
/// rules, which takes up 512 KiB, or 640 KiB on aarch64. Each cache adds
/// about 25 KiB of scratch memory for DWARF CFI evaluation.
struct CachePool {
    shared: Arc<SharedCacheNative>,
    slots: Box<[CacheSlot]>,
}

struct CacheSlot {
    in_use: AtomicBool,
    cache: UnsafeCell<Cache>,
}

// SAFETY: `cache` is only accessed by the walker that set `in_use`.
unsafe impl Sync for CacheSlot {}

impl CachePool {
    fn new() -> Self {
        let shared = Arc::new(SharedCacheNative::new());
        let slots = (0..CACHE_POOL_SIZE)
            .map(|_| CacheSlot {
                in_use: AtomicBool::new(false),
                cache: UnsafeCell::new(Cache::with_shared(shared.clone())),
            })
            .collect();
        Self { shared, slots }
    }

    fn take(&self) -> WalkerCache<'_> {
        for slot in &self.slots {
            if slot
                .in_use
                .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
                .is_ok()
            {
                return WalkerCache::Pooled(slot);
            }
        }
        WalkerCache::Owned(Box::new(Cache::with_shared(self.shared.clone())))
    }
}

enum WalkerCache<'a> {
    Pooled(&'a CacheSlot),
    Owned(Box<Cache>),
}

/// Walks stacks with the module list that an [`Unwinder`] had when the
/// walker was made. Make it with [`Unwinder::walker`].
///
/// A walker has a cache of its own, so several walkers can walk at the same
/// time.
pub struct Walker<'a> {
    snapshot: Arc<Snapshot>,
    cache: WalkerCache<'a>,
}

impl std::fmt::Debug for Walker<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Walker").finish_non_exhaustive()
    }
}

impl Drop for Walker<'_> {
    fn drop(&mut self) {
        if let WalkerCache::Pooled(slot) = self.cache {
            slot.in_use.store(false, Ordering::Release);
        }
    }
}

impl Walker<'_> {
    /// Walks the stack of an interrupted thread, starting from `init_regs`.
    ///
    /// Writes one entry per frame to `pcs` and `sps`, from the innermost frame
    /// to the outermost, and returns the number of entries written. The first
    /// entry is the instruction pointer of `init_regs`; the others are return
    /// addresses. `sps` gets the stack pointer at each entry. The walk stops
    /// when unwinding fails or one of the buffers is full.
    ///
    /// `stack` is the thread's stack: it usually starts at the stack pointer
    /// of `init_regs` and ends at or before the thread's stack base. Reads
    /// outside of it fail, which ends the walk. So do reads of the memory of
    /// `pcs` and `sps`, which the walk writes. They can lie in `stack` when
    /// the thread walks its own stack.
    ///
    /// The walk reads `stack` word by word with volatile reads and never
    /// creates a reference to it, so the stack can change while the walk
    /// reads it. A write by another thread to a word that the walk reads at
    /// the same time is still a data race in Rust's memory model, such as an
    /// atomic flag on the stack of a suspended thread. No stable Rust
    /// operation avoids that. In practice the read gives an old or new value,
    /// and so possibly a wrong frame.
    ///
    /// This doesn't allocate, free or take locks, so it can run while the
    /// thread is suspended, whatever locks that thread holds.
    ///
    /// # Safety
    ///
    /// All of `stack` must stay mapped and readable until this returns.
    #[allow(clippy::similar_names)] // init_sp / init_ip are the natural names here
    pub unsafe fn walk_stack_and_collect(
        &mut self,
        init_regs: &Regs,
        stack: Range<*const usize>,
        pcs: &mut [usize],
        sps: &mut [usize],
    ) -> usize {
        let max_count = pcs.len().min(sps.len());
        if max_count == 0 {
            return 0;
        }
        let cache: &mut Cache = match &mut self.cache {
            // SAFETY: this walker set the slot's `in_use`.
            WalkerCache::Pooled(slot) => unsafe { &mut *slot.cache.get() },
            WalkerCache::Owned(cache) => cache,
        };
        let framehop = &self.snapshot.framehop;
        let init_sp = init_regs.sp();
        let init_ip = init_regs.ip();
        let mut regs = init_regs.to_framehop_regs();

        let address_range = |start: *const u8, len: usize| {
            let start = start as u64;
            start..start.saturating_add(len as u64)
        };
        let written = [
            address_range(pcs.as_ptr().cast(), size_of_val(pcs)),
            address_range(sps.as_ptr().cast(), size_of_val(sps)),
        ];
        let stack_start = stack.start as u64;
        let stack_end = stack.end as u64;
        let word_size = size_of::<usize>() as u64;
        let mut read_stack = |addr: u64| {
            let word_end = addr.checked_add(word_size).ok_or(())?;
            if addr < stack_start
                || word_end > stack_end
                || !addr.is_multiple_of(align_of::<usize>() as u64)
                || written
                    .iter()
                    .any(|range| addr < range.end && word_end > range.start)
            {
                return Err(());
            }
            let offset = usize::try_from(addr - stack_start).map_err(|_| ())?;
            // SAFETY: the word is aligned and inside `stack`, which the caller
            // guarantees is readable, and it isn't part of the memory that
            // `pcs` or `sps` refer to. The cache is on the heap.
            let value = unsafe { stack.start.byte_add(offset).read_volatile() };
            Ok(value as u64)
        };

        pcs[0] = init_ip as usize;
        sps[0] = init_sp as usize;

        let mut count = 1;
        let mut address = FrameAddress::InstructionPointer(init_ip);
        while count < max_count {
            let result = framehop.unwind_frame(address, &mut regs, cache, &mut read_stack);
            let Ok(Some(next_address)) = result else {
                break;
            };
            pcs[count] = next_address.address() as usize;
            sps[count] = regs.sp() as usize;
            count += 1;

            address = next_address;
        }

        count
    }
}

/// What a module scan needs to know about the ELF modules, keyed by
/// `dlpi_addr` like `State::all_modules`.
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
#[derive(Default)]
struct ElfModuleList {
    identities: HashMap<usize, ElfModuleIdentity>,
    /// The load counters of the last applied scan, if the C library has them.
    applied_counters: Option<LoadCounters>,
    /// When the last applied scan was taken, from `scan_clock`; 0 if never.
    applied_scan_time: u64,
    /// Whether the last applied scan had a module that may be added on
    /// another try.
    retry_pending: bool,
}

/// Identifies a loaded ELF module: a module loaded at the same address as an
/// unloaded one has a different program header table, or one at a different
/// address, unless it is the same file.
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
struct ElfModuleIdentity {
    phdrs_ptr: usize,
    phdrs: Vec<ProgramHeader64<LittleEndian>>,
    /// False for modules that can't be added while they stay loaded, such
    /// as modules without a file. Remembering them avoids retrying them on
    /// every scan. Modules that may work on another try aren't remembered.
    in_unwinder: bool,
    seen_in_scan: bool,
}

#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
impl ElfModuleIdentity {
    fn matches(&self, module: &ListedModule) -> bool {
        self.phdrs_ptr == module.phdrs_ptr
            && object::pod::bytes_of_slice(self.phdrs.as_slice())
                == object::pod::bytes_of_slice(module.phdrs.as_slice())
    }
}

/// The version of the module list that an [`Unwinder`] has applied. Pass it
/// to [`scan_loaded_modules`].
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
#[derive(Clone, Copy, Debug)]
struct ModuleListVersion {
    has_counters: u64,
    adds: u64,
    subs: u64,
    scan_time: u64,
}

#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
impl ModuleListVersion {
    fn new(counters: Option<LoadCounters>, scan_time: u64) -> Self {
        match counters {
            Some(counters) => Self {
                has_counters: 1,
                adds: counters.adds,
                subs: counters.subs,
                scan_time,
            },
            None => Self {
                has_counters: 0,
                adds: 0,
                subs: 0,
                scan_time,
            },
        }
    }

    fn counters(self) -> Option<LoadCounters> {
        (self.has_counters != 0).then_some(LoadCounters {
            adds: self.adds,
            subs: self.subs,
        })
    }
}

/// A copy of the dynamic linker's module list, from [`scan_loaded_modules`].
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
struct ElfModuleScan {
    scan: dynamic_linker::ModuleScan,
    time: u64,
}

#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
impl std::fmt::Debug for ElfModuleScan {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ElfModuleScan")
            .field("modules", &self.scan.modules.len())
            .finish_non_exhaustive()
    }
}

/// How long `scan_loaded_modules` waits between scans when it can't tell
/// whether the module list changed. A full scan takes 0.1-0.3 ms on a phone
/// with 300 modules, too long to repeat for every sample. Waiting is safe:
/// a module that was unloaded in between gives wrong frames at worst.
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
const RESCAN_INTERVAL: std::time::Duration = std::time::Duration::from_millis(100);

/// Nanoseconds on a monotonic clock, never 0.
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
fn scan_clock() -> u64 {
    static START: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
    let nanos = START
        .get_or_init(std::time::Instant::now)
        .elapsed()
        .as_nanos();
    u64::try_from(nanos).unwrap_or(u64::MAX - 1) + 1
}

/// Copies the dynamic linker's module list. Returns `None` if nothing was
/// loaded or unloaded since `since`. Without load counters, which Android
/// has only from API level 30, it can't tell, and instead returns `None` if
/// `since` is less than 100 ms old.
///
/// # Safety
///
/// See [`Unwinder::refresh_modules`].
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
#[must_use]
unsafe fn scan_loaded_modules(since: ModuleListVersion) -> Option<ElfModuleScan> {
    let time = scan_clock();
    let counters = since.counters();
    if counters.is_none()
        && since.scan_time != 0
        && time.saturating_sub(since.scan_time) < RESCAN_INTERVAL.as_nanos() as u64
    {
        return None;
    }
    unsafe { dynamic_linker::scan(counters) }.map(|scan| ElfModuleScan { scan, time })
}

/// The register values of the thread whose stack is walked, at the moment it
/// was interrupted.
///
/// Get them from the signal handler's `ucontext_t` on Linux, Android and
/// FreeBSD, or
/// from `thread_get_state` on macOS.
#[cfg(target_arch = "aarch64")]
#[derive(Debug, Clone)]
pub struct Regs {
    pc: u64,
    lr: u64,
    sp: u64,
    fp: u64,
}

#[cfg(target_arch = "aarch64")]
impl Regs {
    /// Creates the register set from the program counter, the link register
    /// (x30), the stack pointer and the frame pointer (x29).
    #[must_use]
    pub fn new(pc: u64, lr: u64, sp: u64, fp: u64) -> Self {
        Self { pc, lr, sp, fp }
    }

    fn ip(&self) -> u64 {
        self.pc
    }
    fn sp(&self) -> u64 {
        self.sp
    }
    fn to_framehop_regs(&self) -> UnwindRegsNative {
        UnwindRegsNative::new(self.lr, self.sp, self.fp)
    }
}

/// The register values of the thread whose stack is walked, at the moment it
/// was interrupted.
///
/// Get them from the signal handler's `ucontext_t` on Linux, Android and
/// FreeBSD, or
/// from `thread_get_state` on macOS.
#[cfg(target_arch = "x86_64")]
#[derive(Debug, Clone)]
pub struct Regs {
    ip: u64,
    sp: u64,
    bp: u64,
}

#[cfg(target_arch = "x86_64")]
impl Regs {
    /// Creates the register set from the instruction pointer (rip), the stack
    /// pointer (rsp) and the frame pointer (rbp).
    #[must_use]
    pub fn new(ip: u64, sp: u64, bp: u64) -> Self {
        Self { ip, sp, bp }
    }

    fn ip(&self) -> u64 {
        self.ip
    }
    fn sp(&self) -> u64 {
        self.sp
    }
    fn to_framehop_regs(&self) -> UnwindRegsNative {
        UnwindRegsNative::new(self.ip, self.sp, self.bp)
    }
}

/// The register values of the thread whose stack is walked, at the moment it
/// was interrupted.
///
/// Get them from the signal handler's `ucontext_t`.
#[cfg(any(
    target_arch = "riscv64",
    target_arch = "loongarch64",
    target_arch = "mips64"
))]
#[derive(Debug, Clone)]
pub struct Regs {
    pc: u64,
    ra: u64,
    sp: u64,
    fp: u64,
}

#[cfg(any(
    target_arch = "riscv64",
    target_arch = "loongarch64",
    target_arch = "mips64"
))]
impl Regs {
    /// Creates the register set from the program counter, the return address
    /// register (`ra`), the stack pointer and the frame pointer (`s0` on
    /// riscv64, `$fp` on loongarch64 and mips64).
    #[must_use]
    pub fn new(pc: u64, ra: u64, sp: u64, fp: u64) -> Self {
        Self { pc, ra, sp, fp }
    }

    fn ip(&self) -> u64 {
        self.pc
    }
    fn sp(&self) -> u64 {
        self.sp
    }
    fn to_framehop_regs(&self) -> UnwindRegsNative {
        UnwindRegsNative::new(self.ra, self.sp, self.fp)
    }
}

/// The error type for [`Unwinder::add_module_macho`].
#[cfg(target_os = "macos")]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub enum AddModuleError {
    /// The image's Mach-O header or load commands can't be parsed.
    InvalidMachO,
    /// An image at this address was added before and not removed.
    AlreadyAdded,
}

#[cfg(target_os = "macos")]
impl std::fmt::Display for AddModuleError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::InvalidMachO => f.write_str("the Mach-O image can't be parsed"),
            Self::AlreadyAdded => f.write_str("an image at this address was added already"),
        }
    }
}

#[cfg(target_os = "macos")]
impl std::error::Error for AddModuleError {}

/// The address of the first byte of the module's lowest `PT_LOAD`, and that
/// segment's file offset.
#[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
fn first_load(module: &ListedModule) -> Option<(u64, u64)> {
    let endian = LittleEndian;
    module
        .phdrs
        .iter()
        .filter(|phdr| phdr.p_type.get(endian) == object::elf::PT_LOAD)
        .min_by_key(|phdr| phdr.p_vaddr.get(endian))
        .map(|phdr| {
            (
                module.addr + phdr.p_vaddr.get(endian),
                phdr.p_offset.get(endian),
            )
        })
}

impl std::fmt::Debug for Unwinder {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let state = self.state();
        f.debug_struct("Unwinder")
            .field("modules", &state.all_modules.len())
            .field("code_ranges", &state.code_ranges.len())
            .finish_non_exhaustive()
    }
}

impl Default for Unwinder {
    fn default() -> Self {
        Self::new()
    }
}

impl Unwinder {
    /// Creates an unwinder without modules. This allocates the caches for
    /// the walkers.
    #[must_use]
    pub fn new() -> Self {
        Self {
            current: SnapshotCell::new(Arc::new(Snapshot {
                framehop: UnwinderNative::new(),
            })),
            state: Mutex::new(State {
                framehop: UnwinderNative::new(),
                all_modules: HashMap::new(),
                code_ranges: HashSet::new(),
                #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
                elf: ElfModuleList::default(),
                retired: Vec::new(),
            }),
            #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
            refresh: Mutex::new(()),
            caches: CachePool::new(),
        }
    }

    /// Makes a walker that uses the current module list until it is dropped.
    ///
    /// This doesn't allocate unless more than 4 walkers exist at the same
    /// time. It never waits for long: it takes a spin lock that is held only
    /// to copy or replace a pointer.
    ///
    /// On macOS, don't hold a walker while you wait for a thread that may be
    /// in `remove_module_macho`, or while you call it: it waits for the
    /// walkers that exist.
    #[must_use]
    pub fn walker(&self) -> Walker<'_> {
        let cache = self.caches.take();
        Walker {
            snapshot: self.current.load(),
            cache,
        }
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Publishes a copy of `state.framehop` for new walkers.
    fn publish(&self, state: &mut State) {
        let snapshot = Arc::new(Snapshot {
            framehop: state.framehop.clone(),
        });
        let old = self.current.replace(snapshot);
        state.retired.push(old);
        state.release_unused();
    }

    /// Brings the module list up to date with the modules that are loaded
    /// now: removes the modules that were unloaded, and maps the files of the
    /// modules that are new. Returns whether it looked at the dynamic
    /// linker's module list.
    ///
    /// It finds out cheaply whether anything was loaded or unloaded since the
    /// last refresh: with glibc, on FreeBSD and from Android API level 30 it
    /// compares the dynamic linker's load counters. Without them, it can't
    /// tell, and copies the list at most every 100 ms.
    ///
    /// This takes the dynamic linker's lock, reads the process's memory map,
    /// opens files and allocates. So don't call it while a thread that may
    /// hold a lock inside those is suspended. It doesn't hold any lock of the
    /// unwinder while it holds the dynamic linker's lock, so a library
    /// constructor can walk a stack.
    ///
    /// # Safety
    ///
    /// The current thread must not be inside `dlopen` or `dlclose`, for example
    /// in a malloc hook or a signal handler, because the dynamic linker's list
    /// can then contain a module that is not mapped. A sampler thread that never
    /// loads modules itself is fine.
    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    pub unsafe fn refresh_modules(&self) -> bool {
        let _refresh = self.refresh.lock().unwrap_or_else(PoisonError::into_inner);
        let version = {
            let mut state = self.state();
            state.release_unused();
            state.module_list_version()
        };
        let Some(scan) = (unsafe { scan_loaded_modules(version) }) else {
            return false;
        };
        let mut state = self.state();
        state.apply_module_scan(scan);
        self.publish(&mut state);
        true
    }

    /// Adds a loaded Mach-O image. Call it from the callback that you
    /// register with `_dyld_register_func_for_add_image`, which also runs
    /// for the images that are loaded already.
    ///
    /// This allocates.
    ///
    /// # Errors
    ///
    /// Fails if the image's Mach-O header can't be parsed, or if an image at
    /// this address was added before and not removed.
    ///
    /// # Safety
    ///
    /// - `base_ptr` must be a (correctly-aligned) pointer to a `mach_header_64`.
    ///   In practice this comes from a dyld add-image callback, which guarantees
    ///   a valid mach header for a currently-loaded image.
    /// - The library must remain loaded until the matching call to
    ///   `remove_module_macho` has returned.
    #[cfg(target_os = "macos")]
    pub unsafe fn add_module_macho(&self, base_ptr: *const c_void) -> Result<(), AddModuleError> {
        let mut state = self.state();
        if state.all_modules.contains_key(&(base_ptr as usize)) {
            return Err(AddModuleError::AlreadyAdded);
        }
        let (module_data, module) =
            get_module_macho(base_ptr).map_err(|()| AddModuleError::InvalidMachO)?;
        state.add_module(module_data, module);
        self.publish(&mut state);
        Ok(())
    }

    /// Removes an image that [`add_module_macho`](Self::add_module_macho)
    /// added. Call it from the callback that you register with
    /// `_dyld_register_func_for_remove_image`. Does nothing if no image was
    /// added at `base_ptr`.
    ///
    /// Walks read the image's memory, so this waits until every [`Walker`]
    /// that was made before this call is dropped. Once it returns, no walker
    /// reads the image anymore.
    ///
    /// # Safety
    ///
    /// - `base_ptr` must be the same pointer that was previously passed to
    ///   `add_module_macho`.
    /// - The library must still be loaded at the point of this call.
    ///
    /// # Panics
    ///
    /// Panics if the internal `Arc` for the module's data still has other
    /// owners once no walker uses an older module list. This means that a
    /// reference leaked, or that framehop's `remove_module` did not find the
    /// module under the key that was stored when it was added.
    ///
    /// The panic must abort the process rather than unwind, because the
    /// caller unmaps the module after this returns. Calls through an
    /// `extern "C"` function abort on panic, and so does a `panic = "abort"`
    /// build.
    #[cfg(target_os = "macos")]
    pub unsafe fn remove_module_macho(&self, base_ptr: *const c_void) {
        let mut state = self.state();
        let Some(LoadedModule {
            data: module_data,
            framehop_key,
            ..
        }) = state.all_modules.remove(&(base_ptr as usize))
        else {
            // Incorrect call?
            return;
        };
        state.framehop.remove_module(framehop_key);
        self.publish(&mut state);
        // The walkers that were made before may still read the image. Walkers
        // never wait for this thread, so waiting for them can't deadlock.
        while !state.retired.is_empty() {
            std::thread::yield_now();
            state.release_unused();
        }
        // Now module_data should be the last owner of the Arc.
        let Some(inner_module_data) = Arc::into_inner(module_data) else {
            panic!(
                "Module data is still referenced after removing the module from framehop. \
                Either a reference leaked or remove_module did not find the module. \
                We cannot allow this because the module is about to be unloaded."
            );
        };
        let _ = inner_module_data;
    }

    /// Adds a range of code that is not part of a loaded module, such as the
    /// memory that a JIT allocates its code in, with unwind info from
    /// `eh_frame`.
    ///
    /// `eh_frame` is an `.eh_frame` section whose addresses are offsets from
    /// `avma_range.start`. Use absolute pointer encodings: the section isn't
    /// in memory next to the code, so PC-relative pointers would resolve
    /// wrongly. The range stays in the unwinder until
    /// [`remove_code_range`](Self::remove_code_range) removes it, or until
    /// another range with the same start replaces it.
    ///
    /// Returns `false`, and adds nothing, if the range is empty or larger
    /// than 4 GiB.
    ///
    /// This allocates.
    #[must_use]
    pub fn add_code_range_with_eh_frame(
        &self,
        name: String,
        avma_range: std::ops::Range<u64>,
        eh_frame: Vec<u8>,
    ) -> bool {
        let Some(len) = avma_range.end.checked_sub(avma_range.start) else {
            return false;
        };
        if len == 0 || len > u64::from(u32::MAX) {
            return false;
        }
        let mut state = self.state();
        let _ = state.remove_code_range(avma_range.start);
        let eh_frame_len = eh_frame.len() as u64;
        let section_info = ExplicitModuleSectionInfo {
            base_svma: 0,
            text_svma: Some(0..len),
            eh_frame_svma: Some(len..len + eh_frame_len),
            eh_frame: Some(ModuleDataSlice::Owned(eh_frame.into())),
            text: None,
            stubs_svma: None,
            stub_helper_svma: None,
            got_svma: None,
            unwind_info: None,
            eh_frame_hdr_svma: None,
            eh_frame_hdr: None,
            debug_frame: None,
            text_segment_svma: None,
            text_segment: None,
            pdata: None,
            rdata_svma: None,
            rdata: None,
            xdata_svma: None,
            xdata: None,
        };
        let base_avma = avma_range.start;
        state.code_ranges.insert(base_avma);
        state
            .framehop
            .add_module(Module::new(name, avma_range, base_avma, section_info));
        self.publish(&mut state);
        true
    }

    /// Removes the code range that starts at `start`, which
    /// [`add_code_range_with_eh_frame`](Self::add_code_range_with_eh_frame)
    /// added. Returns whether there was one.
    ///
    /// Walkers that were made before still use the range.
    #[must_use]
    pub fn remove_code_range(&self, start: u64) -> bool {
        let mut state = self.state();
        if !state.remove_code_range(start) {
            return false;
        }
        self.publish(&mut state);
        true
    }
}

impl State {
    /// Drops the replaced module lists that no walker uses anymore. A walker
    /// can't start using one again, because only `Unwinder::current` hands
    /// them out.
    fn release_unused(&mut self) {
        self.retired
            .retain(|snapshot| Arc::strong_count(snapshot) > 1);
    }

    fn remove_code_range(&mut self, start: u64) -> bool {
        if !self.code_ranges.remove(&start) {
            return false;
        }
        self.framehop.remove_module(start);
        true
    }

    fn add_module(&mut self, module_data: Arc<RawModuleData>, module: Module<ModuleDataSlice>) {
        let base_addr = module.base_avma() as usize;
        let loaded = LoadedModule {
            data: module_data,
            framehop_key: module.avma_range().start,
            #[cfg(all(
                test,
                any(target_os = "linux", target_os = "android", target_os = "freebsd")
            ))]
            name: String::new(),
        };
        let prev_val = self.all_modules.insert(base_addr, loaded);
        assert!(
            prev_val.is_none(),
            "The module at this address was added twice without being removed"
        );

        self.framehop.add_module(module);
    }

    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    fn module_list_version(&self) -> ModuleListVersion {
        // A pending retry needs a scan even if the counters are unchanged.
        let counters = if self.elf.retry_pending {
            None
        } else {
            self.elf.applied_counters
        };
        ModuleListVersion::new(counters, self.elf.applied_scan_time)
    }

    /// Brings the module list in line with `scan`.
    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    fn apply_module_scan(&mut self, scan: ElfModuleScan) {
        let ElfModuleScan { scan, time } = scan;
        for identity in self.elf.identities.values_mut() {
            identity.seen_in_scan = false;
        }
        let mut new_modules = Vec::new();
        let mut new_bases = std::collections::HashSet::new();
        for module in scan.modules {
            let base = module.addr as usize;
            if new_bases.contains(&base) {
                // Two modules at the same address. Only the first is used.
                continue;
            }
            if let Some(identity) = self.elf.identities.get_mut(&base) {
                if identity.matches(&module) {
                    identity.seen_in_scan = true;
                    continue;
                }
                // A different module now lives at this address.
                self.remove_elf_module(base);
            }
            new_bases.insert(base);
            new_modules.push(module);
        }
        let unloaded: Vec<usize> = self
            .elf
            .identities
            .iter()
            .filter(|(_, identity)| !identity.seen_in_scan)
            .map(|(base, _)| *base)
            .collect();
        for base in unloaded {
            self.remove_elf_module(base);
        }

        let mut retry_pending = false;
        if !new_modules.is_empty() {
            let first_loads: Vec<(u64, u64)> = new_modules
                .iter()
                .map(|module| first_load(module).unwrap_or((u64::MAX, 0)))
                .collect();
            if let Ok(sources) = find_module_sources(&first_loads) {
                for (module, source) in new_modules.into_iter().zip(sources) {
                    let in_unwinder = match self.add_elf_module(&module, source) {
                        Ok(()) => true,
                        Err(MapError::Unsupported) => false,
                        Err(MapError::Transient) => {
                            retry_pending = true;
                            continue;
                        }
                    };
                    self.elf.identities.insert(
                        module.addr as usize,
                        ElfModuleIdentity {
                            phdrs_ptr: module.phdrs_ptr,
                            phdrs: module.phdrs,
                            in_unwinder,
                            seen_in_scan: true,
                        },
                    );
                }
            } else {
                retry_pending = true;
            }
        }
        self.elf.applied_counters = scan.counters;
        self.elf.applied_scan_time = time;
        self.elf.retry_pending = retry_pending;
    }

    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    fn add_elf_module(
        &mut self,
        module: &ListedModule,
        source: Option<ModuleSource>,
    ) -> Result<(), MapError> {
        let (data, loads) = match source {
            Some(ModuleSource::File(file)) => map_module_file(&file, &module.phdrs)?,
            // The program headers were copied from the vDSO, which the
            // kernel never unmaps.
            Some(ModuleSource::Vdso) => unsafe { borrow_vdso(module.addr, &module.phdrs) }
                .map_err(|()| MapError::Unsupported)?,
            None => return Err(MapError::Unsupported),
        };
        let framehop_module = get_module_elf(module.addr, &module.phdrs, &data, &loads)
            .map_err(|()| MapError::Unsupported)?;
        self.add_module(data, framehop_module);
        #[cfg(test)]
        if let Some(loaded) = self.all_modules.get_mut(&(module.addr as usize)) {
            loaded.name.clone_from(&module.name);
        }
        Ok(())
    }

    /// Removes a module. Its file mapping stays until no module list that a
    /// walker uses has the module anymore.
    #[cfg(any(target_os = "linux", target_os = "android", target_os = "freebsd"))]
    fn remove_elf_module(&mut self, base: usize) {
        let Some(identity) = self.elf.identities.remove(&base) else {
            return;
        };
        if identity.in_unwinder
            && let Some(module) = self.all_modules.remove(&base)
        {
            self.framehop.remove_module(module.framehop_key);
        }
    }
}

#[cfg(test)]
mod code_range_tests {
    use super::*;
    use gimli::write::{
        Address, CallFrameInstruction, CommonInformationEntry, EhFrame, EndianVec,
        FrameDescriptionEntry, FrameTable,
    };
    use std::sync::atomic::{AtomicBool, Ordering};

    #[cfg(target_arch = "aarch64")]
    const DWARF_FP: gimli::Register = gimli::AArch64::X29;
    #[cfg(target_arch = "aarch64")]
    const DWARF_SP: gimli::Register = gimli::AArch64::SP;
    #[cfg(target_arch = "aarch64")]
    const DWARF_RA: gimli::Register = gimli::AArch64::X30;
    #[cfg(target_arch = "x86_64")]
    const DWARF_FP: gimli::Register = gimli::X86_64::RBP;
    #[cfg(target_arch = "x86_64")]
    const DWARF_SP: gimli::Register = gimli::X86_64::RSP;
    #[cfg(target_arch = "x86_64")]
    const DWARF_RA: gimli::Register = gimli::X86_64::RA;
    #[cfg(target_arch = "riscv64")]
    const DWARF_FP: gimli::Register = gimli::RiscV::S0;
    #[cfg(target_arch = "riscv64")]
    const DWARF_SP: gimli::Register = gimli::RiscV::SP;
    #[cfg(target_arch = "riscv64")]
    const DWARF_RA: gimli::Register = gimli::RiscV::RA;
    #[cfg(target_arch = "loongarch64")]
    const DWARF_FP: gimli::Register = gimli::LoongArch::FP;
    #[cfg(target_arch = "loongarch64")]
    const DWARF_SP: gimli::Register = gimli::LoongArch::SP;
    #[cfg(target_arch = "loongarch64")]
    const DWARF_RA: gimli::Register = gimli::LoongArch::RA;
    #[cfg(target_arch = "mips64")]
    const DWARF_FP: gimli::Register = gimli::MIPS::FP;
    #[cfg(target_arch = "mips64")]
    const DWARF_SP: gimli::Register = gimli::MIPS::SP;
    #[cfg(target_arch = "mips64")]
    const DWARF_RA: gimli::Register = gimli::MIPS::RA;

    const CODE: std::ops::Range<u64> = 0x1000_0000..0x2000_0000;

    /// An `.eh_frame` with one FDE that covers `len` bytes from offset 0.
    fn eh_frame(len: u64, instructions: &[CallFrameInstruction]) -> Vec<u8> {
        let encoding = gimli::Encoding {
            format: gimli::Format::Dwarf32,
            version: 1,
            address_size: 8,
        };
        let mut table = FrameTable::default();
        let mut cie = CommonInformationEntry::new(encoding, 1, -8, DWARF_RA);
        for instruction in instructions {
            cie.add_instruction(instruction.clone());
        }
        let cie_id = table.add_cie(cie);
        table.add_fde(
            cie_id,
            FrameDescriptionEntry::new(Address::Constant(0), len as u32),
        );
        let mut eh_frame = EhFrame(EndianVec::new(gimli::LittleEndian));
        table.write_eh_frame(&mut eh_frame).unwrap();
        eh_frame.0.into_vec()
    }

    fn walk(unwinder: &Unwinder, stack: &[usize], pc: u64, fp: u64) -> Vec<(u64, u64)> {
        walk_with(&mut unwinder.walker(), stack, pc, fp)
    }

    fn walk_with(walker: &mut Walker, stack: &[usize], pc: u64, fp: u64) -> Vec<(u64, u64)> {
        let sp = stack.as_ptr() as u64;
        #[cfg(not(target_arch = "x86_64"))]
        let regs = Regs::new(pc, 0xbad, sp, fp);
        #[cfg(target_arch = "x86_64")]
        let regs = Regs::new(pc, sp, fp);
        let mut pcs = [0usize; 16];
        let mut sps = [0usize; 16];
        let count = unsafe {
            walker.walk_stack_and_collect(&regs, stack.as_ptr_range(), &mut pcs, &mut sps)
        };
        (0..count).map(|i| (pcs[i] as u64, sps[i] as u64)).collect()
    }

    fn sp_relative_eh_frame() -> Vec<u8> {
        eh_frame(
            CODE.end - CODE.start,
            &[
                CallFrameInstruction::Cfa(DWARF_SP, 16),
                CallFrameInstruction::Offset(DWARF_RA, -8),
            ],
        )
    }

    #[test]
    fn frame_records_in_code_range() {
        let unwinder = Unwinder::new();
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            eh_frame(
                CODE.end - CODE.start,
                &[
                    CallFrameInstruction::Cfa(DWARF_FP, 16),
                    CallFrameInstruction::Offset(DWARF_FP, -16),
                    CallFrameInstruction::Offset(DWARF_RA, -8),
                ],
            ),
        ));
        let mut stack = vec![0usize; 16];
        let addr = |stack: &[usize], i: usize| (stack.as_ptr() as usize + i * 8) as u64;
        stack[4] = addr(&stack, 8) as usize;
        stack[5] = 0x1000_0200;
        stack[8] = addr(&stack, 12) as usize;
        stack[9] = 0x1000_0300;
        let frames = walk(&unwinder, &stack, 0x1000_0100, addr(&stack, 4));
        assert_eq!(
            frames,
            [
                (0x1000_0100, addr(&stack, 0)),
                (0x1000_0200, addr(&stack, 6)),
                (0x1000_0300, addr(&stack, 10)),
            ]
        );
    }

    /// The return address that `sp_relative_eh_frame` finds for `pc` on a
    /// stack whose second word is `ra`.
    fn sp_relative_walk_matches(frames: &[(u64, u64)], stack: &[usize], pc: u64, ra: u64) {
        let addr = |i: usize| (stack.as_ptr() as usize + i * 8) as u64;
        assert_eq!(frames[..2], [(pc, addr(0)), (ra, addr(2))]);
    }

    /// Walks on several threads at the same time give the right frames, also
    /// while another thread adds and removes code ranges.
    #[test]
    fn concurrent_walks_during_changes() {
        let unwinder = Unwinder::new();
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            sp_relative_eh_frame()
        ));
        let stop = AtomicBool::new(false);
        std::thread::scope(|scope| {
            scope.spawn(|| {
                let other = 0x3000_0000..0x3000_1000;
                let mut changes = 0u64;
                while !stop.load(Ordering::Relaxed) {
                    assert!(unwinder.add_code_range_with_eh_frame(
                        "other".to_string(),
                        other.clone(),
                        sp_relative_eh_frame()
                    ));
                    assert!(unwinder.remove_code_range(other.start));
                    changes += 1;
                }
                assert!(changes > 0);
            });
            let walkers: Vec<_> = (0..6u64)
                .map(|thread| {
                    let unwinder = &unwinder;
                    scope.spawn(move || {
                        let mut stack = vec![0usize; 8];
                        for i in 0..2000u64 {
                            let pc = 0x1000_0000 + ((i * 4 + thread) % 512) * 4;
                            stack[1] = 0x1000_2000 + i as usize;
                            let frames = walk(unwinder, &stack, pc, 0);
                            sp_relative_walk_matches(&frames, &stack, pc, 0x1000_2000 + i);
                        }
                    })
                })
                .collect();
            for walker in walkers {
                walker.join().unwrap();
            }
            stop.store(true, Ordering::Relaxed);
        });
        assert!(unwinder.state().retired.is_empty());
    }

    /// A walker keeps using the module list that it was made with.
    #[test]
    fn walker_keeps_its_module_list() {
        let unwinder = Unwinder::new();
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            sp_relative_eh_frame()
        ));
        let mut old_walker = unwinder.walker();
        assert!(unwinder.remove_code_range(CODE.start));
        let mut stack = vec![0usize; 8];
        stack[1] = 0x1000_0200;
        let frames = walk_with(&mut old_walker, &stack, 0x1000_0100, 0);
        sp_relative_walk_matches(&frames, &stack, 0x1000_0100, 0x1000_0200);
        let frames = walk(&unwinder, &stack, 0x1000_0100, 0);
        assert!(
            frames.iter().all(|(pc, _)| *pc != 0x1000_0200),
            "{frames:x?}"
        );

        // The old module list is freed by the first change after the walker
        // is dropped.
        assert_eq!(unwinder.state().retired.len(), 1);
        drop(old_walker);
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            sp_relative_eh_frame()
        ));
        assert!(unwinder.state().retired.is_empty());
    }

    /// More walkers than the pool has caches allocate caches of their own.
    #[test]
    fn more_walkers_than_pooled_caches() {
        let unwinder = Unwinder::new();
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            sp_relative_eh_frame()
        ));
        let mut walkers: Vec<Walker> = (0..CACHE_POOL_SIZE + 2)
            .map(|_| unwinder.walker())
            .collect();
        assert!(matches!(
            walkers[CACHE_POOL_SIZE].cache,
            WalkerCache::Owned(_)
        ));
        let mut stack = vec![0usize; 8];
        stack[1] = 0x1000_0200;
        for walker in &mut walkers {
            let frames = walk_with(walker, &stack, 0x1000_0100, 0);
            sp_relative_walk_matches(&frames, &stack, 0x1000_0100, 0x1000_0200);
        }
        drop(walkers);
        assert!(matches!(unwinder.walker().cache, WalkerCache::Pooled(_)));
    }

    #[test]
    fn code_range_uses_its_eh_frame() {
        // Without the code range, the fallback rule would follow fp.
        let unwinder = Unwinder::new();
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            sp_relative_eh_frame()
        ));
        let mut stack = vec![0usize; 8];
        let addr = |stack: &[usize], i: usize| (stack.as_ptr() as usize + i * 8) as u64;
        stack[1] = 0x1000_0200;
        let frames = walk(&unwinder, &stack, 0x1000_0100, 0);
        assert_eq!(
            frames[..2],
            [
                (0x1000_0100, addr(&stack, 0)),
                (0x1000_0200, addr(&stack, 2))
            ]
        );
    }

    #[test]
    fn removed_code_range_is_not_used() {
        let unwinder = Unwinder::new();
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            sp_relative_eh_frame()
        ));
        assert!(unwinder.remove_code_range(CODE.start));
        assert!(!unwinder.remove_code_range(CODE.start));
        let mut stack = vec![0usize; 8];
        stack[1] = 0x1000_0200;
        // With fp 0, the fallback rule finds no caller.
        let frames = walk(&unwinder, &stack, 0x1000_0100, 0);
        assert!(
            frames.iter().all(|(pc, _)| *pc != 0x1000_0200),
            "{frames:x?}"
        );
    }

    #[test]
    #[allow(clippy::reversed_empty_ranges)]
    fn invalid_code_ranges_are_rejected() {
        let unwinder = Unwinder::new();
        let eh_frame = sp_relative_eh_frame();
        assert!(!unwinder.add_code_range_with_eh_frame("empty".into(), 5..5, eh_frame.clone()));
        assert!(!unwinder.add_code_range_with_eh_frame("reversed".into(), 6..5, eh_frame.clone()));
        assert!(!unwinder.add_code_range_with_eh_frame("huge".into(), 0..(1 << 33), eh_frame));
    }

    #[test]
    fn reads_below_the_stack_end_the_walk() {
        // The CFA rule points below the stack: sp - 64.
        let unwinder = Unwinder::new();
        assert!(unwinder.add_code_range_with_eh_frame(
            "jit".to_string(),
            CODE,
            eh_frame(
                CODE.end - CODE.start,
                &[
                    CallFrameInstruction::Cfa(DWARF_SP, -64),
                    CallFrameInstruction::Offset(DWARF_RA, -8),
                ],
            ),
        ));
        // Reading the return address below the stack must fail, not panic.
        let stack = [0usize; 8];
        let frames = walk(&unwinder, &stack, 0x1000_0100, 0);
        assert!(frames.len() <= 2, "{frames:x?}");
    }

    #[test]
    fn empty_output_buffers() {
        let unwinder = Unwinder::new();
        let stack = [0usize; 8];
        #[cfg(not(target_arch = "x86_64"))]
        let regs = Regs::new(0x1000, 0, stack.as_ptr() as u64, 0);
        #[cfg(target_arch = "x86_64")]
        let regs = Regs::new(0x1000, stack.as_ptr() as u64, 0);
        let count = unsafe {
            unwinder
                .walker()
                .walk_stack_and_collect(&regs, stack.as_ptr_range(), &mut [], &mut [])
        };
        assert_eq!(count, 0);
    }
}

#[cfg(all(
    test,
    any(target_os = "linux", target_os = "android", target_os = "freebsd")
))]
mod elf_tests {
    use super::*;
    use std::ffi::{CString, c_char, c_int, c_void};
    use std::sync::atomic::{AtomicBool, Ordering};

    #[cfg_attr(any(target_os = "linux", target_os = "android"), link(name = "dl"))]
    unsafe extern "C" {
        fn dlopen(filename: *const c_char, flags: c_int) -> *mut c_void;
        fn dlclose(handle: *mut c_void) -> c_int;
    }
    const RTLD_NOW: c_int = 2;

    // Build tests/fixtures/unloadable.c and point this variable at the
    // result, or use scripts/test.sh. Run with --test-threads=1: the tests
    // load and unload it. System libraries make poor test subjects: many of
    // them never unload.
    const TEST_LIBRARY_VAR: &str = "FRAMEHOP_UNLOAD_TEST_LIBRARY";
    const TEST_LIBRARY: &str = "libframehop_unload_test.so";

    fn test_library_path() -> Option<CString> {
        if let Ok(path) = std::env::var(TEST_LIBRARY_VAR) {
            Some(CString::new(path).unwrap())
        } else {
            eprintln!("{TEST_LIBRARY_VAR} is not set; skipping");
            None
        }
    }

    fn load_test_library(path: &CString) -> *mut c_void {
        let handle = unsafe { dlopen(path.as_ptr(), RTLD_NOW) };
        assert!(!handle.is_null(), "dlopen({path:?}) failed");
        handle
    }

    fn refresh(unwinder: &Unwinder) -> bool {
        unsafe { unwinder.refresh_modules() }
    }

    /// The base of the test library according to the unwinder, if it has it.
    fn test_library_base(unwinder: &Unwinder) -> Option<usize> {
        unwinder
            .state()
            .all_modules
            .iter()
            .find(|(_, module)| module.name.ends_with(TEST_LIBRARY))
            .map(|(base, _)| *base)
    }

    /// Whether the dynamic linker lists the library. /proc/self/maps can't
    /// tell, because it also shows the unwinder's own mapping of the file.
    fn loader_lists(name: &str) -> bool {
        let scan = unsafe { dynamic_linker::scan(None) }.unwrap();
        scan.modules
            .iter()
            .any(|module| module.name.ends_with(name))
    }

    /// Reads every byte that each module's unwind info could come from.
    fn read_all_module_data(unwinder: &Unwinder) -> u64 {
        let mut sum = 0u64;
        for module in unwinder.state().all_modules.values() {
            let data = module.data.slice(0, module.data.byte_len).unwrap();
            for chunk in data.chunks(4096) {
                sum = sum.wrapping_add(u64::from(unsafe {
                    std::ptr::read_volatile(chunk.as_ptr())
                }));
                sum = sum.wrapping_add(u64::from(chunk[chunk.len() - 1]));
            }
        }
        sum
    }

    #[test]
    fn scan_is_skipped_when_nothing_changed() {
        let unwinder = Unwinder::new();
        let start = std::time::Instant::now();
        assert!(refresh(&unwinder));
        eprintln!(
            "first refresh: {} modules in {:?}",
            unwinder.state().all_modules.len(),
            start.elapsed()
        );
        assert!(!unwinder.state().all_modules.is_empty());
        // glibc, FreeBSD and API level 30+ have the counters, so a second scan finds
        // nothing to do.
        assert!(!refresh(&unwinder));
    }

    #[test]
    fn scan_without_counters_waits_between_scans() {
        let unwinder = Unwinder::new();
        assert!(refresh(&unwinder));
        let mut version = unwinder.state().module_list_version();
        version.has_counters = 0;
        assert!(unsafe { scan_loaded_modules(version) }.is_none());
        version.scan_time = 1;
        assert!(unsafe { scan_loaded_modules(version) }.is_some());
    }

    #[test]
    fn vdso_is_read_in_place() {
        let Some(vdso) = crate::elf_file::vdso_address() else {
            return;
        };
        let vdso = vdso as usize;
        let unwinder = Unwinder::new();
        refresh(&unwinder);
        assert!(
            unwinder
                .state()
                .all_modules
                .values()
                .any(|module| module.framehop_key as usize == vdso),
            "no vDSO module"
        );
    }

    #[test]
    fn stale_module_stays_readable_after_unload() {
        let Some(path) = test_library_path() else {
            return;
        };
        let unwinder = Unwinder::new();
        let handle = load_test_library(&path);
        refresh(&unwinder);
        let base = test_library_base(&unwinder).expect("test library not added");
        let walker = unwinder.walker();
        unsafe { dlclose(handle) };
        assert!(
            !loader_lists(TEST_LIBRARY),
            "dlclose didn't unload the library"
        );

        // The unwinder still lists the library, and its data comes from the
        // unwinder's own mapping, so reading it can't fault.
        assert_eq!(test_library_base(&unwinder), Some(base));
        read_all_module_data(&unwinder);

        let start = std::time::Instant::now();
        assert!(refresh(&unwinder));
        eprintln!("refresh after one unload: {:?}", start.elapsed());
        assert_eq!(test_library_base(&unwinder), None);
        // The walker's module list still has the library, so its mapping
        // stays until the walker is dropped.
        assert_eq!(unwinder.state().retired.len(), 1);
        drop(walker);
        let handle = load_test_library(&path);
        let start = std::time::Instant::now();
        assert!(refresh(&unwinder));
        eprintln!("refresh after one load: {:?}", start.elapsed());
        assert!(test_library_base(&unwinder).is_some());
        assert!(unwinder.state().retired.is_empty());
        unsafe { dlclose(handle) };
    }

    #[test]
    fn walks_own_stack() {
        #[inline(never)]
        fn walk(unwinder: &Unwinder, stack: Range<*const usize>) -> usize {
            let mut walker = unwinder.walker();
            #[cfg(target_arch = "aarch64")]
            let (sp, regs) = {
                let (pc, lr, sp, fp): (u64, u64, u64, u64);
                unsafe {
                    std::arch::asm!(
                        "adr {pc}, .", "mov {lr}, x30", "mov {sp}, sp", "mov {fp}, x29",
                        pc = out(reg) pc, lr = out(reg) lr, sp = out(reg) sp, fp = out(reg) fp,
                    );
                }
                (sp, Regs::new(pc, lr, sp, fp))
            };
            #[cfg(target_arch = "x86_64")]
            let (sp, regs) = {
                let (ip, sp, bp): (u64, u64, u64);
                unsafe {
                    std::arch::asm!(
                        "lea {ip}, [rip]", "mov {sp}, rsp", "mov {bp}, rbp",
                        ip = out(reg) ip, sp = out(reg) sp, bp = out(reg) bp,
                    );
                }
                (sp, Regs::new(ip, sp, bp))
            };
            #[cfg(target_arch = "riscv64")]
            let (sp, regs) = {
                let (pc, ra, sp, fp): (u64, u64, u64, u64);
                unsafe {
                    std::arch::asm!(
                        "auipc {pc}, 0", "mv {ra}, ra", "mv {sp}, sp", "mv {fp}, s0",
                        pc = out(reg) pc, ra = out(reg) ra, sp = out(reg) sp, fp = out(reg) fp,
                    );
                }
                (sp, Regs::new(pc, ra, sp, fp))
            };
            #[cfg(target_arch = "loongarch64")]
            let (sp, regs) = {
                let (pc, ra, sp, fp): (u64, u64, u64, u64);
                unsafe {
                    std::arch::asm!(
                        "pcaddi {pc}, 0", "move {ra}, $ra", "move {sp}, $sp", "move {fp}, $fp",
                        pc = out(reg) pc, ra = out(reg) ra, sp = out(reg) sp, fp = out(reg) fp,
                    );
                }
                (sp, Regs::new(pc, ra, sp, fp))
            };
            #[cfg(target_arch = "mips64")]
            let (sp, regs) = {
                let (pc, ra, sp, fp): (u64, u64, u64, u64);
                // mips64r2 has no PC-relative addressing. `bal` puts the address
                // after its delay slot into $ra, which is restored afterwards.
                unsafe {
                    std::arch::asm!(
                        ".set push", ".set noreorder",
                        "move {ra}, $ra", "move {sp}, $sp", "move {fp}, $fp",
                        "bal 2f", "nop", "2:", "move {pc}, $ra", "move $ra, {ra}",
                        ".set pop",
                        pc = out(reg) pc, ra = out(reg) ra, sp = out(reg) sp, fp = out(reg) fp,
                    );
                }
                (sp, Regs::new(pc, ra, sp, fp))
            };
            let stack = stack
                .start
                .wrapping_byte_add(sp as usize - stack.start as usize)
                ..stack.end;
            // The buffers are inside `stack`. The walk must not read them.
            let mut pcs = [0usize; 64];
            let mut sps = [0usize; 64];
            unsafe { walker.walk_stack_and_collect(&regs, stack, &mut pcs, &mut sps) }
        }

        // Stack memory from well below the current SP to well above it.
        let marker = 0u64;
        let here = (&raw const marker) as usize & !7;
        let stack = (here - 0x4000) as *const usize..(here + 0x4000) as *const usize;

        let unwinder = Unwinder::new();
        refresh(&unwinder);
        let depth = walk(&unwinder, stack);
        assert!(depth >= 4, "only {depth} frames");
    }

    #[test]
    fn concurrent_unloads_never_leave_unreadable_modules() {
        let Some(path) = test_library_path() else {
            return;
        };
        let stop = Arc::new(AtomicBool::new(false));
        let churn = {
            let stop = Arc::clone(&stop);
            std::thread::spawn(move || {
                let mut cycles = 0u64;
                // The pauses let the refreshing thread take the dynamic
                // linker's lock, which isn't fair, and see the library both
                // loaded and unloaded.
                let pause = std::time::Duration::from_micros(50);
                while !stop.load(Ordering::Relaxed) {
                    let handle = load_test_library(&path);
                    std::thread::sleep(pause);
                    unsafe { dlclose(handle) };
                    std::thread::sleep(pause);
                    cycles += 1;
                }
                cycles
            })
        };

        let unwinder = Unwinder::new();
        let (mut seen_loaded, mut seen_unloaded) = (0, 0);
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        while std::time::Instant::now() < deadline {
            refresh(&unwinder);
            // By now the library may be unloaded again; its data must still
            // be readable.
            read_all_module_data(&unwinder);
            if test_library_base(&unwinder).is_some() {
                seen_loaded += 1;
            } else {
                seen_unloaded += 1;
            }
        }
        stop.store(true, Ordering::Relaxed);
        let cycles = churn.join().unwrap();
        eprintln!(
            "{cycles} load cycles, {seen_loaded} refreshes saw the library, {seen_unloaded} didn't"
        );
        assert!(cycles > 0 && seen_loaded > 0 && seen_unloaded > 0);
    }
}

#[cfg(all(test, target_os = "macos"))]
mod macho_tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};

    unsafe extern "C" {
        fn _dyld_get_image_header(image_index: u32) -> *const c_void;
    }

    /// Adds every loaded image, as the dyld add callback does at startup.
    /// Each add copies the module list, so this measures the total cost.
    #[test]
    fn add_all_loaded_images() {
        unsafe extern "C" {
            fn _dyld_image_count() -> u32;
        }
        let unwinder = Unwinder::new();
        let count = unsafe { _dyld_image_count() };
        let start = std::time::Instant::now();
        for i in 0..count {
            let _ = unsafe { unwinder.add_module_macho(_dyld_get_image_header(i)) };
        }
        eprintln!(
            "added {} of {count} images in {:?}",
            unwinder.state().all_modules.len(),
            start.elapsed()
        );
    }

    /// `remove_module_macho` returns only once the walkers that were made
    /// before it are dropped, because they may read the image.
    #[test]
    fn remove_waits_for_older_walkers() {
        let unwinder = Unwinder::new();
        let header = unsafe { _dyld_get_image_header(0) };
        unsafe { unwinder.add_module_macho(header) }.unwrap();
        let walker = unwinder.walker();
        let removed = AtomicBool::new(false);
        let header_addr = header as usize;
        std::thread::scope(|scope| {
            scope.spawn(|| {
                unsafe { unwinder.remove_module_macho(header_addr as *const c_void) };
                removed.store(true, Ordering::SeqCst);
            });
            std::thread::sleep(std::time::Duration::from_millis(100));
            assert!(!removed.load(Ordering::SeqCst));
            // Walkers that are made in the meantime don't hold it up.
            let newer = unwinder.walker();
            drop(walker);
            while !removed.load(Ordering::SeqCst) {
                std::thread::yield_now();
            }
            drop(newer);
        });
        assert!(unwinder.state().all_modules.is_empty());
    }
}
