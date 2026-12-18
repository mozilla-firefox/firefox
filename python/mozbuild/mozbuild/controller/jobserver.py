# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""A GNU Make jobserver that `BuildDriver` owns.

The protocol is described at
https://www.gnu.org/software/make/manual/html_node/Job-Slots.html. GNU Make
takes a named semaphore on Windows and a pipe elsewhere. With an anonymous pipe,
only recipe lines that Make treats as recursive reach the jobserver, so Make 4.4
and later get a named pipe, which every child can open. The standard library
cannot create a named semaphore on Windows, so `_semaphore` calls
`CreateSemaphoreW` through `ctypes`.
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from contextlib import ExitStack, contextmanager

from mozfile import json

from ..base import split_job_flags


def make_version(make):
    try:
        output = subprocess.check_output(
            [make, "--version"], stderr=subprocess.DEVNULL, text=True
        )
    except (subprocess.CalledProcessError, OSError):
        return None
    if m := re.match(r"GNU Make (\d+)\.(\d+)", output):
        return int(m[1]), int(m[2])
    return None


@contextmanager
def _semaphore(jobs):
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateSemaphoreW.restype = wintypes.HANDLE
    kernel32.CreateSemaphoreW.argtypes = (
        ctypes.c_void_p,
        wintypes.LONG,
        wintypes.LONG,
        wintypes.LPCWSTR,
    )
    kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)
    name = f"gmake_semaphore_{os.getpid()}_{uuid.uuid4().hex}"
    handle = kernel32.CreateSemaphoreW(None, jobs - 1, jobs - 1, name)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        yield name
    finally:
        kernel32.CloseHandle(handle)


@contextmanager
def _pipe(jobs):
    read, write = os.pipe()
    try:
        os.write(write, b"+" * (jobs - 1))
        os.set_inheritable(read, True)
        os.set_inheritable(write, True)
        yield f"{read},{write}"
    finally:
        os.close(read)
        os.close(write)


@contextmanager
def _fifo(jobs):
    tmpdir = tempfile.mkdtemp(prefix="jobserver")
    path = os.path.join(tmpdir, "fifo")
    try:
        if any(c.isspace() for c in path):
            raise OSError(f"jobserver path {path!r} contains whitespace")
        os.mkfifo(path, 0o600)
        with ExitStack() as stack:
            read = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
            stack.callback(os.close, read)
            write = os.open(path, os.O_WRONLY | os.O_NONBLOCK)
            stack.callback(os.close, write)
            os.write(write, b"+" * (jobs - 1))
            yield f"fifo:{path}"
    finally:
        shutil.rmtree(tmpdir)


if sys.platform == "win32":
    import msvcrt

    def _try_lock(fd):
        os.lseek(fd, 0, os.SEEK_SET)
        try:
            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
        except OSError:
            return False
        return True

    def _lock(fd):
        while not _try_lock(fd):
            time.sleep(0.005)

    def _unlock(fd):
        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)

else:
    import fcntl

    def _try_lock(fd):
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return False
        return True

    def _lock(fd):
        fcntl.flock(fd, fcntl.LOCK_EX)

    def _unlock(fd):
        fcntl.flock(fd, fcntl.LOCK_UN)


class SharedPool:
    """Job tokens shared by the builds that use the same directory.

    `ledger.json` records how many tokens each build holds. Each build locks its
    own file in `holders` for as long as it runs. The operating system drops
    that lock when the process exits, so the next ledger update returns the
    tokens of a build that died.
    """

    def __init__(self, path, size):
        self.path = path
        self.size = size
        self.id = f"{os.getpid()}-{uuid.uuid4().hex}"
        self._holders = os.path.join(path, "holders")
        self._fd = None

    def __enter__(self):
        os.makedirs(self._holders, exist_ok=True)
        with self._ledger():
            self._fd = os.open(
                os.path.join(self._holders, self.id), os.O_RDWR | os.O_CREAT, 0o600
            )
            if not _try_lock(self._fd):
                os.close(self._fd)
                raise OSError(f"could not lock jobserver holder {self.id}")
        return self

    def __exit__(self, *exc_info):
        with self._ledger() as held:
            held.pop(self.id, None)
            _unlock(self._fd)
            os.close(self._fd)
            os.remove(os.path.join(self._holders, self.id))

    def acquire(self):
        with self._ledger() as held:
            if sum(held.values()) >= self.size:
                return False
            held[self.id] = held.get(self.id, 0) + 1
            return True

    def release(self):
        with self._ledger() as held:
            if held.get(self.id, 0) > 1:
                held[self.id] -= 1
            else:
                held.pop(self.id, None)

    def holdings(self):
        with self._ledger() as held:
            return dict(held)

    def _alive(self, holder):
        if holder == self.id:
            return True
        path = os.path.join(self._holders, holder)
        try:
            fd = os.open(path, os.O_RDWR)
        except FileNotFoundError:
            return False
        try:
            if not _try_lock(fd):
                return True
            _unlock(fd)
        finally:
            os.close(fd)
        os.remove(path)
        return False

    @contextmanager
    def _ledger(self):
        fd = os.open(
            os.path.join(self.path, "ledger.lock"), os.O_RDWR | os.O_CREAT, 0o600
        )
        try:
            _lock(fd)
            try:
                ledger = os.path.join(self.path, "ledger.json")
                try:
                    with open(ledger, encoding="utf-8") as fh:
                        loaded = json.load(fh)
                except (FileNotFoundError, ValueError):
                    loaded = {}
                alive = {h for h in os.listdir(self._holders) if self._alive(h)}
                held = {h: n for h, n in loaded.items() if h in alive}
                yield held
                if held != loaded:
                    with open(f"{ledger}.tmp", "w", encoding="utf-8") as fh:
                        json.dump(held, fh)
                    os.replace(f"{ledger}.tmp", ledger)
            finally:
                _unlock(fd)
        finally:
            os.close(fd)


def _server(version):
    if sys.platform == "win32":
        return _semaphore
    if version is None or version >= (4, 4):
        return _fifo
    return _pipe


@contextmanager
def jobserver(jobs, make=None):
    inherited = os.environ.get("MAKEFLAGS", "")
    version = (make_version(make) or (0,)) if make else None
    flags, sep, assignments = f" {inherited}".partition(" -- ")
    _, flags = split_job_flags(flags.split())
    flags = [
        flag
        for flag in flags
        if not flag.startswith(("--jobserver-auth=", "--jobserver-fds="))
    ]
    flags.append(f"-j{jobs}")
    with ExitStack() as stack:
        if jobs >= 2 and (version is None or version >= (4, 2)):
            try:
                auth = stack.enter_context(_server(version)(jobs))
                flags.append(f"--jobserver-auth={auth}")
            except OSError:
                pass
        yield " ".join(flags) + sep + assignments
