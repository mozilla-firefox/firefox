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

Unless `MOZ_SHARED_JOBSERVER` is `0`, the builds that share a mozbuild state
directory draw their tokens from one `SharedPool`. A build that asks for more
jobs than there are CPUs may fill the pool past that, and the other builds
then get fewer tokens. Each build still has its own jobserver, which starts
empty, and a thread moves tokens between it and the pool.
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from contextlib import ExitStack, contextmanager
from types import SimpleNamespace

from mach.util import get_state_dir
from mozfile import json

from ..base import split_job_flags
from ..util import cpu_count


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
def _semaphore(jobs, tokens):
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
    kernel32.ReleaseSemaphore.argtypes = (
        wintypes.HANDLE,
        wintypes.LONG,
        ctypes.c_void_p,
    )
    kernel32.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    kernel32.WaitForSingleObject.restype = wintypes.DWORD
    name = f"gmake_semaphore_{os.getpid()}_{uuid.uuid4().hex}"
    handle = kernel32.CreateSemaphoreW(None, tokens, jobs - 1, name)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        yield SimpleNamespace(
            auth=name,
            take=lambda: kernel32.WaitForSingleObject(handle, 0) == 0,
            put=lambda: kernel32.ReleaseSemaphore(handle, 1, None),
        )
    finally:
        kernel32.CloseHandle(handle)


@contextmanager
def _pipe(jobs, tokens):
    read, write = os.pipe()
    try:
        os.write(write, b"+" * tokens)
        os.set_inheritable(read, True)
        os.set_inheritable(write, True)
        yield SimpleNamespace(auth=f"{read},{write}")
    finally:
        os.close(read)
        os.close(write)


@contextmanager
def _fifo(jobs, tokens):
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
            os.write(write, b"+" * tokens)

            def take():
                try:
                    return bool(os.read(read, 1))
                except BlockingIOError:
                    return False

            yield SimpleNamespace(
                auth=f"fifo:{path}", take=take, put=lambda: os.write(write, b"+")
            )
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

    def acquire(self, count=1):
        with self._ledger() as held:
            if (granted := min(count, self.size - sum(held.values()))) <= 0:
                return 0
            held[self.id] = held.get(self.id, 0) + granted
            return granted

    def release(self):
        with self._ledger() as held:
            if held.get(self.id, 0) > 1:
                held[self.id] -= 1
            else:
                held.pop(self.id, None)

    def holdings(self):
        with self._ledger() as held:
            return dict(held)

    def has_other_builds(self):
        with self._ledger():
            return any(
                h != self.id and self._alive(h) for h in os.listdir(self._holders)
            )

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


class _Broker:
    """Moves tokens between a build's jobserver and a `SharedPool`.

    When every token of a build's jobserver is in use, the broker takes as many
    tokens from the pool as the build may still hold. While another build uses
    the pool, a token that the jobserver still holds after `IDLE_STEPS` steps
    goes back to the pool, and the broker then waits `COOLDOWN_STEPS` steps
    before taking another.
    """

    IDLE_STEPS = 2
    COOLDOWN_STEPS = 25

    def __init__(self, tokens, pool, limit):
        self.tokens = tokens
        self.pool = pool
        self.limit = limit
        self.held = 0
        self.idle = 0
        self.cooldown = 0

    def step(self):
        if self.tokens.take():
            self.idle += 1
            if self.idle < self.IDLE_STEPS:
                self.tokens.put()
                return
            try:
                if others := self.pool.has_other_builds():
                    self.pool.release()
            except OSError:
                self.tokens.put()
                raise
            self.idle = 0
            if not others:
                self.tokens.put()
                return
            self.held -= 1
            self.cooldown = self.COOLDOWN_STEPS
            return
        self.idle = 0
        if self.cooldown:
            self.cooldown -= 1
        elif self.held < self.limit:
            granted = self.pool.acquire(self.limit - self.held)
            self.held += granted
            for _ in range(granted):
                self.tokens.put()


@contextmanager
def _brokered(tokens, pool, limit, interval=0.02):
    broker = _Broker(tokens, pool, limit)
    stop = threading.Event()

    def run():
        while not stop.wait(interval):
            try:
                broker.step()
            except OSError:
                pass

    thread = threading.Thread(target=run, name="jobserver", daemon=True)
    thread.start()
    try:
        yield broker
    finally:
        stop.set()
        thread.join()


def shared_pool_path():
    if os.environ.get("MOZ_SHARED_JOBSERVER") == "0":
        return None
    return os.path.join(get_state_dir(), "jobserver")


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
            server = _server(version)
            pool = None
            pool_stack = stack.enter_context(ExitStack())
            if server is not _pipe and (path := shared_pool_path()):
                try:
                    pool = pool_stack.enter_context(
                        SharedPool(path, max(1, cpu_count() - 1, jobs - 1))
                    )
                except OSError:
                    pass
            try:
                tokens = stack.enter_context(server(jobs, 0 if pool else jobs - 1))
                if pool:
                    stack.enter_context(_brokered(tokens, pool, jobs - 1))
                flags.append(f"--jobserver-auth={tokens.auth}")
            except OSError:
                pool_stack.close()
        yield " ".join(flags) + sep + assignments
