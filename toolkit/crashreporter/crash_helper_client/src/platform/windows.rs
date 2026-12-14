/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

use anyhow::{bail, Result};
use crash_helper_common::{
    get_last_error, messages::ProcessRendezVous, BreakpadChar, BreakpadData, BreakpadString,
    GeckoChildId, IPCChannel, IPCConnector, IPCListener, Pid, ProcessHandle,
};
use std::{
    ffi::{c_char, CStr, OsStr, OsString},
    mem::{size_of, zeroed},
    os::windows::{
        ffi::{OsStrExt, OsStringExt},
        io::{AsHandle, AsRawHandle, BorrowedHandle, FromRawHandle, OwnedHandle, RawHandle},
    },
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::{
        CloseHandle, ERROR_INSUFFICIENT_BUFFER, FALSE, HANDLE, INVALID_HANDLE_VALUE, TRUE,
    },
    Storage::FileSystem::{GetFileType, FILE_TYPE_DISK, FILE_TYPE_PIPE},
    System::{
        Console::{GetStdHandle, STD_ERROR_HANDLE, STD_HANDLE, STD_OUTPUT_HANDLE},
        Threading::{
            CreateProcessW, DeleteProcThreadAttributeList, GetCurrentProcessId,
            InitializeProcThreadAttributeList, UpdateProcThreadAttribute,
            CREATE_UNICODE_ENVIRONMENT, DETACHED_PROCESS, EXTENDED_STARTUPINFO_PRESENT,
            LPPROC_THREAD_ATTRIBUTE_LIST, PROCESS_INFORMATION, PROC_THREAD_ATTRIBUTE_HANDLE_LIST,
            STARTF_USESTDHANDLES, STARTUPINFOEXW, STARTUPINFOW,
        },
    },
};

use crate::CrashHelperClient;

struct ProcessThreadAttributeListStorage {
    storage: Vec<u8>,
}

impl ProcessThreadAttributeListStorage {
    fn new(n_attrs: u32) -> Result<ProcessThreadAttributeListStorage> {
        let mut size: usize = 0;
        // SAFETY: `size` is allocated on the stack and thus a pointer
        // to it is valid for the lifetime of the call.
        let res = unsafe {
            InitializeProcThreadAttributeList(null_mut(), n_attrs, /* dwflags */ 0, &mut size)
        };

        if (res != FALSE) || get_last_error() != ERROR_INSUFFICIENT_BUFFER {
            bail!("Could not compute the size of the attribute list");
        }

        let mut storage = vec![0u8; size];
        // SAFETY: The `storage` vector is allocated on the heap and sized
        // appropriately. `size` is allocated on the stack and thus valid for
        // the duration of the call.
        let res = unsafe {
            InitializeProcThreadAttributeList(
                storage.as_mut_ptr() as LPPROC_THREAD_ATTRIBUTE_LIST,
                n_attrs,
                /* dwflags */ 0,
                &mut size,
            )
        };

        if res == FALSE {
            bail!(
                "Could not initialize attribute list, error: {}",
                get_last_error()
            );
        }

        Ok(ProcessThreadAttributeListStorage { storage })
    }

    fn as_mut_ptr(&mut self) -> LPPROC_THREAD_ATTRIBUTE_LIST {
        self.storage.as_mut_ptr() as _
    }
}

impl Drop for ProcessThreadAttributeListStorage {
    fn drop(&mut self) {
        // SAFETY: The `storage` field always contains an object that was
        // allocated using `InitializeProcThreadAttributeList()`.
        unsafe {
            DeleteProcThreadAttributeList(self.storage.as_mut_ptr() as LPPROC_THREAD_ATTRIBUTE_LIST);
        }
    }
}

struct InheritedHandleList<'a> {
    handles: Vec<BorrowedHandle<'a>>,
}

impl<'a> InheritedHandleList<'a> {
    fn new() -> InheritedHandleList<'a> {
        InheritedHandleList {
            handles: Vec::with_capacity(6),
        }
    }

    fn add_unique(&mut self, handle: BorrowedHandle<'a>) {
        let raw_handle = handle.as_raw_handle();

        if raw_handle == null_mut() {
            return;
        }

        if self
            .handles
            .iter()
            .find(|&h| h.as_raw_handle() == raw_handle)
            .is_some()
        {
            return;
        }

        self.handles.push(handle)
    }
}

struct ProcessThreadAttributeList<'a> {
    storage: ProcessThreadAttributeListStorage,
    inherited: InheritedHandleList<'a>,
}

impl<'a> ProcessThreadAttributeList<'a> {
    fn new(inherited: InheritedHandleList<'a>) -> Result<ProcessThreadAttributeList<'a>> {
        let storage = ProcessThreadAttributeListStorage::new(1)?;
        let mut ptal = ProcessThreadAttributeList { storage, inherited };

        // SAFETY: The `storage` and `handles` pointers both point to objects we
        // just allocated on the heap and which are guaranteed to be valid for the
        // duration of the call.
        let res = unsafe {
            UpdateProcThreadAttribute(
                ptal.storage.as_mut_ptr(),
                /* dwflags */ 0,
                PROC_THREAD_ATTRIBUTE_HANDLE_LIST as usize,
                ptal.inherited.handles.as_ptr() as _,
                ptal.inherited.handles.len() * size_of::<HANDLE>(),
                null_mut(),
                null_mut(),
            )
        };

        if res == FALSE {
            bail!(
                "Could not add the inherited handles to the attribute list, error: {}",
                get_last_error(),
            );
        }

        Ok(ptal)
    }

    fn as_mut_ptr(&mut self) -> LPPROC_THREAD_ATTRIBUTE_LIST {
        self.storage.as_mut_ptr()
    }
}

impl CrashHelperClient {
    pub(crate) fn new(
        program: *const BreakpadChar,
        breakpad_data: BreakpadData,
        minidump_path: *const BreakpadChar,
        build_id: *const c_char,
    ) -> Result<CrashHelperClient> {
        // SAFETY: `program` points to a valid string passed in by Firefox
        let program = unsafe { <OsString as BreakpadString>::from_ptr(program) };
        // SAFETY: `minidump_path` points to a valid string passed in by Firefox
        let minidump_path = unsafe { <OsString as BreakpadString>::from_ptr(minidump_path) };
        // SAFETY: `build_id` is guaranteed to point to a valid nul-terminated
        // string by the caller.
        let build_id = unsafe { CStr::from_ptr(build_id) };
        let build_id = OsString::from_wide(
            build_id
                .to_bytes()
                .iter()
                .map(|&c| c as u16)
                .collect::<Vec<u16>>()
                .as_ref(),
        );

        let channel = IPCChannel::new()?;
        let (listener, server_endpoint, client_endpoint) = channel.deconstruct();

        let _spawner_thread = std::thread::spawn(move || {
            CrashHelperClient::spawn_crash_helper(
                program,
                breakpad_data,
                minidump_path,
                server_endpoint,
                build_id,
                listener,
            )
        });

        Ok(CrashHelperClient {
            connector: client_endpoint,
            pid: 0, // Unused on Windows
        })
    }

    fn spawn_crash_helper(
        program: OsString,
        breakpad_data: BreakpadData,
        minidump_path: OsString,
        endpoint: IPCConnector,
        build_id: OsString,
        listener: IPCListener,
    ) -> Result<ProcessHandle> {
        // SAFETY: `GetCurrentProcessId()` takes no arguments and should always work
        let pid = OsString::from(unsafe { GetCurrentProcessId() }.to_string());
        let handle = ProcessHandle::current_process()?;

        let mut cmd_line = escape_cmd_line_arg(&program);
        cmd_line.push(" ");
        cmd_line.push(escape_cmd_line_arg(&pid));
        cmd_line.push(" ");
        cmd_line.push(escape_cmd_line_arg(&breakpad_data.serialize()));
        cmd_line.push(" ");
        cmd_line.push(escape_cmd_line_arg(&minidump_path));
        cmd_line.push(" ");
        cmd_line.push(escape_cmd_line_arg(&endpoint.serialize()?));
        cmd_line.push(" ");
        cmd_line.push(escape_cmd_line_arg(&build_id));
        cmd_line.push(" ");
        cmd_line.push(escape_cmd_line_arg(&listener.serialize()?));
        cmd_line.push(" ");
        cmd_line.push(escape_cmd_line_arg(&handle.serialize()?));
        cmd_line.push("\0");
        let mut cmd_line: Vec<u16> = cmd_line.encode_wide().collect();

        let mut inherited = InheritedHandleList::new();
        inherited.add_unique(breakpad_data.as_handle());
        inherited.add_unique(endpoint.as_handle());
        inherited.add_unique(listener.as_handle());
        inherited.add_unique(handle.as_handle());

        let stdout = InheritableStdHandle::new(STD_OUTPUT_HANDLE);
        stdout.handle.inspect(|&h| inherited.add_unique(h));
        let stderr = InheritableStdHandle::new(STD_ERROR_HANDLE);
        stderr.handle.inspect(|&h| inherited.add_unique(h));

        let mut ptal = ProcessThreadAttributeList::new(inherited)?;
        let mut pi = unsafe { zeroed::<PROCESS_INFORMATION>() };
        let si = STARTUPINFOEXW {
            StartupInfo: STARTUPINFOW {
                cb: size_of::<STARTUPINFOEXW>().try_into().unwrap(),
                dwFlags: STARTF_USESTDHANDLES,
                hStdOutput: stdout.as_raw_handle(),
                hStdError: stderr.as_raw_handle(),
                hStdInput: INVALID_HANDLE_VALUE,
                ..unsafe { zeroed() }
            },
            lpAttributeList: ptal.as_mut_ptr(),
            ..unsafe { zeroed() }
        };

        let res = unsafe {
            CreateProcessW(
                /* lpApplicationName */ null(),
                cmd_line.as_mut_ptr(),
                /* lpProcessAttributes */ null_mut(),
                /* lpThreadAttributes */ null_mut(),
                /* bInheritHandles */ TRUE,
                CREATE_UNICODE_ENVIRONMENT | DETACHED_PROCESS | EXTENDED_STARTUPINFO_PRESENT,
                /* lpEnvironment */ null_mut(),
                /* lpCurrentDirectory */ null_mut(),
                &si.StartupInfo,
                &mut pi,
            )
        };

        if res == FALSE {
            bail!("Could not create the crash helper process");
        }

        // SAFETY: We've verified that this value had been properly populated
        // in the lines above.
        unsafe {
            CloseHandle(pi.hThread);
        }

        // SAFETY: We've already checked that `pi.hProcess` contains a
        // valid process handle.
        Ok(ProcessHandle(unsafe {
            OwnedHandle::from_raw_handle(pi.hProcess as RawHandle)
        }))
    }

    pub(crate) fn prepare_for_minidump(
        _crash_helper_pid: Option<Pid>,
        _id: GeckoChildId,
    ) -> Option<ProcessRendezVous> {
        None
    }
}

/// Escape an argument so that it is suitable for use in the command line
/// parameter of a CreateProcess() call. This involves escaping all inner
/// double-quote characters as well as trailing backslashes. The algorithm
/// used is described in this article:
/// https://learn.microsoft.com/it-it/archive/blogs/twistylittlepassagesallalike/everyone-quotes-command-line-arguments-the-wrong-way
fn escape_cmd_line_arg(arg: &OsStr) -> OsString {
    const DOUBLE_QUOTES: u16 = '"' as u16;
    const BACKSLASH: u16 = '\\' as u16;

    let encoded_arg: Vec<u16> = arg.encode_wide().collect();
    let mut escaped_arg = Vec::<u16>::new();
    escaped_arg.push(DOUBLE_QUOTES);

    let mut it = encoded_arg.iter().peekable();
    loop {
        let mut backslash_num = 0;

        while let Some(&&_c @ BACKSLASH) = it.peek() {
            it.next();
            backslash_num += 1;
        }

        match it.peek() {
            None => {
                for _ in 0..backslash_num {
                    escaped_arg.extend([BACKSLASH, BACKSLASH]);
                }
                break;
            }
            Some(&&_c @ DOUBLE_QUOTES) => {
                for _ in 0..backslash_num {
                    escaped_arg.extend([BACKSLASH, BACKSLASH]);
                }
                escaped_arg.extend([BACKSLASH, DOUBLE_QUOTES]);
            }
            Some(&&c) => {
                escaped_arg.extend(std::iter::repeat_n(BACKSLASH, backslash_num));
                escaped_arg.push(c)
            }
        }

        it.next();
    }

    escaped_arg.push(DOUBLE_QUOTES);
    OsString::from_wide(&escaped_arg)
}

// Wrapper for the standard output/input/error handles. This wraps the handles
// into a `BorrowedHandle` so that they can be used with code that needs proper
// ownership. If the code fails to get a handle or the handle has not been set
// then the raw version will be null to denote absence.
struct InheritableStdHandle<'a> {
    handle: Option<BorrowedHandle<'a>>,
}

impl<'a> InheritableStdHandle<'a> {
    fn new(kind: STD_HANDLE) -> Self {
        // SAFETY: This is always safe to call.
        let handle = unsafe { GetStdHandle(kind) };

        if handle == INVALID_HANDLE_VALUE {
            // TODO: Log this error
            return InheritableStdHandle { handle: None };
        }

        if handle == null_mut() {
            return InheritableStdHandle { handle: None };
        }

        // SAFETY: Calling `GetFileType()` is always safe.
        let handle_type = unsafe { GetFileType(handle) };

        if !matches!(handle_type, FILE_TYPE_DISK | FILE_TYPE_PIPE) {
            return InheritableStdHandle { handle: None };
        }

        // SAFETY: `handle` is guaranteed to be a valid handle.
        let handle = unsafe { BorrowedHandle::borrow_raw(handle) };

        InheritableStdHandle {
            handle: Some(handle),
        }
    }
}

impl<'a> AsRawHandle for InheritableStdHandle<'a> {
    fn as_raw_handle(&self) -> RawHandle {
        self.handle.map_or(null_mut(), |h| h.as_raw_handle())
    }
}
