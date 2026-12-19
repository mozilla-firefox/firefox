# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import itertools
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
import unittest
from unittest import mock

import mozunit

from mozbuild.controller import jobserver
from mozbuild.controller.building import BuildDriver


class TestJobserver(unittest.TestCase):
    def _make_version(self, stdout):
        with mock.patch.object(
            jobserver.subprocess, "check_output", return_value=stdout
        ):
            return jobserver.make_version("make")

    def test_make_version(self):
        self.assertEqual(self._make_version("GNU Make 4.4.1\nBuilt for x\n"), (4, 4))

    def test_make_version_not_gnu(self):
        self.assertIsNone(self._make_version("bmake 1.0\n"))

    def test_make_version_unparsable(self):
        self.assertIsNone(self._make_version("GNU Make 4.x\n"))

    def test_make_version_empty(self):
        self.assertIsNone(self._make_version(""))

    def test_make_version_missing(self):
        with mock.patch.object(
            jobserver.subprocess, "check_output", side_effect=FileNotFoundError
        ):
            self.assertIsNone(jobserver.make_version("make"))

    def _jobserver(self, jobs, version=(4, 4), makeflags=""):
        with mock.patch.object(
            jobserver, "make_version", return_value=version
        ), mock.patch.dict(
            os.environ, {"MAKEFLAGS": makeflags, "MOZ_SHARED_JOBSERVER": "0"}
        ):
            with jobserver.jobserver(jobs, "make") as flags:
                return flags, self._tokens(flags)

    def _tokens(self, flags):
        if "--jobserver-auth=" not in flags:
            return None
        auth = flags.split("--jobserver-auth=")[1].split()[0]
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            kernel32 = ctypes.WinDLL("kernel32")
            kernel32.OpenSemaphoreW.restype = wintypes.HANDLE
            kernel32.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
            kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)
            handle = kernel32.OpenSemaphoreW(0x1F0003, False, auth)
            self.assertTrue(handle)
            try:
                tokens = 0
                while kernel32.WaitForSingleObject(handle, 0) == 0:
                    tokens += 1
                return tokens
            finally:
                kernel32.CloseHandle(handle)
        if auth.startswith("fifo:"):
            fd = os.open(auth[len("fifo:") :], os.O_RDONLY | os.O_NONBLOCK)
            try:
                return len(os.read(fd, 64))
            finally:
                os.close(fd)
        read, _ = (int(fd) for fd in auth.split(","))
        self.assertTrue(os.get_inheritable(read))
        return len(os.read(read, 64))

    def test_jobserver(self):
        flags, tokens = self._jobserver(4)
        self.assertEqual(tokens, 3)
        if sys.platform == "win32":
            self.assertTrue(flags.startswith("-j4 --jobserver-auth=gmake_semaphore_"))
        else:
            self.assertTrue(flags.startswith("-j4 --jobserver-auth=fifo:"))
            self.assertFalse(os.path.exists(flags.split("fifo:")[1]))

    @unittest.skipUnless(sys.platform == "win32", "Only Windows uses a semaphore")
    def test_jobserver_semaphore_unique(self):
        self.assertNotEqual(self._jobserver(4)[0], self._jobserver(4)[0])

    @unittest.skipIf(sys.platform == "win32", "Windows uses a semaphore")
    def test_jobserver_pipe(self):
        flags, tokens = self._jobserver(4, version=(4, 3))
        self.assertRegex(flags, r"^-j4 --jobserver-auth=\d+,\d+$")
        self.assertEqual(tokens, 3)

    def test_jobserver_keeps_makeflags(self):
        flags, _ = self._jobserver(4, makeflags="--no-print-directory")
        self.assertTrue(flags.startswith("--no-print-directory -j4 --jobserver-auth="))

    def test_jobserver_keeps_assignments(self):
        flags, _ = self._jobserver(4, makeflags=" -- FOO=1")
        self.assertRegex(flags, r"^-j4 --jobserver-auth=\S+ -- FOO=1$")

    def test_jobserver_single_job(self):
        self.assertEqual(self._jobserver(1), ("-j1", None))

    def test_jobserver_old_make(self):
        self.assertEqual(self._jobserver(4, version=(4, 1)), ("-j4", None))

    def test_jobserver_not_gnu_make(self):
        self.assertEqual(self._jobserver(4, version=None), ("-j4", None))

    def test_jobserver_setup_failure(self):
        with mock.patch.object(
            jobserver, "_semaphore", side_effect=OSError
        ), mock.patch.object(jobserver, "_fifo", side_effect=OSError):
            self.assertEqual(self._jobserver(4), ("-j4", None))

    def test_jobserver_fifo_whitespace(self):
        with tempfile.TemporaryDirectory(prefix="job server") as tmp:
            with mock.patch.object(jobserver.tempfile, "tempdir", tmp):
                with self.assertRaisesRegex(OSError, "contains whitespace"):
                    with jobserver._fifo(4, 3):
                        pass
            self.assertEqual(os.listdir(tmp), [])

    def test_jobserver_make(self):
        make = shutil.which("mozmake") or shutil.which("make")
        if not make or (jobserver.make_version(make) or (0,)) < (4, 2):
            self.skipTest("GNU Make 4.2 or newer is not available")
        with tempfile.TemporaryDirectory() as tmp:
            makefile = os.path.join(tmp, "Makefile")
            with open(makefile, "w", encoding="utf-8") as fh:
                fh.write(
                    "define SUBMAKE\n"
                    "+@$(MAKE) -f $(firstword $(MAKEFILE_LIST)) $(1)\n"
                    "\n"
                    "endef\n"
                    "all:\n"
                    "\t$(foreach target,sub,$(call SUBMAKE,$(target)))\n"
                    "sub:\n"
                    "\t@echo $(MAKEFLAGS)\n"
                )
            with mock.patch.dict(
                os.environ, {"MAKEFLAGS": "", "MOZ_SHARED_JOBSERVER": "0"}
            ):
                with jobserver.jobserver(4, make) as flags:
                    result = subprocess.run(
                        [make, "-f", makefile],
                        env={**os.environ, "MAKEFLAGS": flags},
                        capture_output=True,
                        text=True,
                        close_fds=False,
                        check=False,
                    )
        self.assertIn(flags.split(" ")[1], result.stdout)
        self.assertEqual(result.stderr, "")

    def test_jobserver_without_make(self):
        with mock.patch.object(jobserver, "make_version") as make_version:
            with mock.patch.dict(
                os.environ, {"MAKEFLAGS": "", "MOZ_SHARED_JOBSERVER": "0"}
            ):
                with jobserver.jobserver(4) as flags:
                    tokens = self._tokens(flags)
        make_version.assert_not_called()
        self.assertEqual(tokens, 3)
        if sys.platform != "win32":
            self.assertTrue(flags.startswith("-j4 --jobserver-auth=fifo:"))

    def test_jobserver_inherited(self):
        for makeflags in (
            "s -j8 --jobserver-auth=3,4",
            "s -j 8 --jobserver-auth=3,4",
            "s --jobs=8 --jobserver-auth=3,4",
            "s -j --jobserver-fds=3,4",
        ):
            flags, tokens = self._jobserver(4, makeflags=makeflags)
            self.assertRegex(flags, r"^s -j4 --jobserver-auth=\S+$")
            self.assertNotIn("3,4", flags)
            self.assertEqual(tokens, 3)

    def test_jobserver_shared(self):
        with tempfile.TemporaryDirectory() as state, mock.patch.object(
            jobserver, "cpu_count", return_value=8
        ), mock.patch.dict(
            os.environ,
            {"MAKEFLAGS": "", "MOZBUILD_STATE_PATH": state},
        ):
            os.environ.pop("MOZ_SHARED_JOBSERVER", None)
            path = os.path.join(state, "jobserver")
            with jobserver.jobserver(4) as flags:
                tokens = self._wait_tokens(flags, 3)
                with jobserver.SharedPool(path, 7) as pool:
                    holdings = pool.holdings()
            with jobserver.SharedPool(path, 7) as pool:
                after = pool.holdings()
        self.assertEqual(tokens, 3)
        self.assertEqual(list(holdings.values()), [3])
        self.assertEqual(after, {})

    def test_jobserver_shared_setup_failure(self):
        with tempfile.TemporaryDirectory() as state, mock.patch.object(
            jobserver, "_semaphore", side_effect=OSError
        ), mock.patch.object(jobserver, "_fifo", side_effect=OSError), mock.patch.dict(
            os.environ,
            {"MAKEFLAGS": "", "MOZBUILD_STATE_PATH": state},
        ):
            os.environ.pop("MOZ_SHARED_JOBSERVER", None)
            with jobserver.jobserver(4) as flags:
                with jobserver.SharedPool(os.path.join(state, "jobserver"), 7) as other:
                    other_builds = other.has_other_builds()
        self.assertEqual((flags, other_builds), ("-j4", False))

    def test_jobserver_more_jobs_than_cpus(self):
        with tempfile.TemporaryDirectory() as state, mock.patch.object(
            jobserver, "cpu_count", return_value=2
        ), mock.patch.dict(
            os.environ,
            {"MAKEFLAGS": "", "MOZBUILD_STATE_PATH": state},
        ):
            os.environ.pop("MOZ_SHARED_JOBSERVER", None)
            with jobserver.jobserver(4) as flags:
                tokens = self._wait_tokens(flags, 3)
                with jobserver.SharedPool(os.path.join(state, "jobserver"), 1) as other:
                    granted = other.acquire()
        self.assertEqual((tokens, granted), (3, 0))

    def _wait_tokens(self, flags, count):
        tokens = 0
        deadline = time.monotonic() + 10
        while tokens < count and time.monotonic() < deadline:
            try:
                tokens += self._tokens(flags)
            except BlockingIOError:
                pass
            time.sleep(0.01)
        return tokens


class TestSharedPool(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = tmp.name

    def test_shared_pool_size(self):
        with jobserver.SharedPool(self.path, 2) as a, jobserver.SharedPool(
            self.path, 2
        ) as b:
            self.assertEqual([a.acquire(), b.acquire(), a.acquire()], [1, 1, 0])
            b.release()
            self.assertEqual(a.acquire(), 1)
            self.assertEqual(a.holdings(), {a.id: 2})

    def test_shared_pool_acquire_many(self):
        with jobserver.SharedPool(self.path, 3) as a, jobserver.SharedPool(
            self.path, 3
        ) as b:
            self.assertEqual([a.acquire(2), b.acquire(2), a.acquire(2)], [2, 1, 0])
            self.assertEqual(a.holdings(), {a.id: 2, b.id: 1})

    def test_shared_pool_has_other_builds(self):
        with jobserver.SharedPool(self.path, 2) as a:
            self.assertFalse(a.has_other_builds())
            with jobserver.SharedPool(self.path, 2) as b:
                self.assertEqual(
                    [a.has_other_builds(), b.has_other_builds()], [True, True]
                )
            self.assertFalse(a.has_other_builds())

    def test_shared_pool_exit(self):
        with jobserver.SharedPool(self.path, 2) as a:
            a.acquire()
            a.acquire()
        with jobserver.SharedPool(self.path, 2) as b:
            self.assertEqual([b.acquire(), b.acquire()], [1, 1])
        self.assertEqual(os.listdir(os.path.join(self.path, "holders")), [])

    def test_shared_pool_unchanged_ledger(self):
        with jobserver.SharedPool(self.path, 1) as pool:
            pool.acquire()
            ledger = os.path.join(self.path, "ledger.json")
            before = os.stat(ledger).st_ino
            self.assertFalse(pool.acquire())
            self.assertEqual(pool.holdings(), {pool.id: 1})
            self.assertEqual(os.stat(ledger).st_ino, before)

    def test_shared_pool_killed_holder(self):
        script = textwrap.dedent(
            """
            import sys
            import time
            from mozbuild.controller.jobserver import SharedPool
            pool = SharedPool(sys.argv[1], 2).__enter__()
            pool.acquire()
            pool.acquire()
            print("ready", flush=True)
            time.sleep(60)
            """
        )
        holder = subprocess.Popen(
            [sys.executable, "-c", script, self.path], stdout=subprocess.PIPE, text=True
        )
        self.addCleanup(holder.kill)
        self.assertEqual(holder.stdout.readline(), "ready\n")
        with jobserver.SharedPool(self.path, 2) as pool:
            self.assertFalse(pool.acquire())
        holder.kill()
        holder.wait()
        holder.stdout.close()
        with jobserver.SharedPool(self.path, 2) as pool:
            deadline = time.monotonic() + 10
            while pool.holdings() and time.monotonic() < deadline:
                time.sleep(0.05)
            self.assertEqual([pool.acquire(), pool.acquire()], [True, True])
            self.assertEqual(os.listdir(os.path.join(self.path, "holders")), [pool.id])

    def test_shared_pool_builds(self):
        script = textwrap.dedent(
            """
            import os
            import sys
            import threading
            import time
            from unittest import mock

            from mozbuild.controller import jobserver

            log, count = sys.argv[1], int(sys.argv[2])


            def client(auth):
                if sys.platform == "win32":
                    import ctypes
                    from ctypes import wintypes

                    kernel32 = ctypes.WinDLL("kernel32")
                    kernel32.OpenSemaphoreW.restype = wintypes.HANDLE
                    kernel32.WaitForSingleObject.argtypes = (
                        wintypes.HANDLE,
                        wintypes.DWORD,
                    )
                    kernel32.ReleaseSemaphore.argtypes = (
                        wintypes.HANDLE,
                        wintypes.LONG,
                        ctypes.c_void_p,
                    )
                    handle = kernel32.OpenSemaphoreW(0x1F0003, False, auth)
                    return (
                        lambda: kernel32.WaitForSingleObject(handle, 0) == 0,
                        lambda: kernel32.ReleaseSemaphore(handle, 1, None),
                    )
                fd = os.open(auth[len("fifo:") :], os.O_RDWR | os.O_NONBLOCK)

                def take():
                    try:
                        return bool(os.read(fd, 1))
                    except BlockingIOError:
                        return False

                return take, lambda: os.write(fd, b"+")


            lock = threading.Lock()
            remaining = [count]
            intervals = []


            def worker(take, put):
                while True:
                    with lock:
                        if not remaining[0]:
                            return
                    if not take():
                        time.sleep(0.005)
                        continue
                    with lock:
                        if not remaining[0]:
                            put()
                            return
                        remaining[0] -= 1
                    start = time.monotonic()
                    time.sleep(0.05)
                    intervals.append((start, time.monotonic()))
                    put()


            with mock.patch.object(jobserver, "cpu_count", return_value=4):
                with jobserver.jobserver(4) as flags:
                    take, put = client(flags.split("--jobserver-auth=")[1].split()[0])
                    threads = [
                        threading.Thread(target=worker, args=(take, put))
                        for _ in range(3)
                    ]
                    for t in threads:
                        t.start()
                    for t in threads:
                        t.join()
            with open(log, "w") as fh:
                for start, end in intervals:
                    fh.write(f"{start} {end}\\n")
            """
        )
        env = {
            **os.environ,
            "MAKEFLAGS": "",
            "MOZ_SHARED_JOBSERVER": "1",
            "MOZBUILD_STATE_PATH": self.path,
        }
        logs = [os.path.join(self.path, f"{n}.log") for n in ("a", "b")]
        builds = [
            subprocess.Popen([sys.executable, "-c", script, log, "20"], env=env)
            for log in logs
        ]
        self.assertEqual([b.wait(timeout=60) for b in builds], [0, 0])
        events = []
        for log in logs:
            with open(log, encoding="utf-8") as fh:
                for line in fh:
                    start, end = map(float, line.split())
                    events += [(start, 1), (end, -1)]
        running = peak = 0
        for _, change in sorted(events, key=lambda e: (e[0], e[1])):
            running += change
            peak = max(peak, running)
        self.assertEqual(len(events), 80)
        self.assertIn(peak, (2, 3))
        with jobserver.SharedPool(os.path.join(self.path, "jobserver"), 3) as pool:
            self.assertEqual(pool.holdings(), {})


class FakeTokens:
    def __init__(self):
        self.count = 0

    def take(self):
        if not self.count:
            return False
        self.count -= 1
        return True

    def put(self):
        self.count += 1


class TestBroker(unittest.TestCase):
    def setUp(self):
        self.tokens = FakeTokens()
        self.pool = mock.Mock()
        self.pool.acquire.return_value = 1
        self.pool.has_other_builds.return_value = True
        self.broker = jobserver._Broker(self.tokens, self.pool, 2)

    def test_broker_fills_to_limit_in_one_step(self):
        self.pool.acquire.side_effect = lambda count: count
        self.broker.step()
        self.pool.acquire.assert_called_once_with(2)
        self.assertEqual((self.tokens.count, self.broker.held), (2, 2))

    def test_broker_fills_when_empty(self):
        for _ in range(3):
            self.broker.step()
            self.tokens.take()
        self.assertEqual(self.pool.acquire.call_count, 2)
        self.assertEqual(self.broker.held, 2)
        self.pool.release.assert_not_called()

    def test_broker_returns_idle_token(self):
        self.broker.step()
        self.broker.step()
        self.assertEqual(self.tokens.count, 1)
        self.pool.release.assert_not_called()
        self.broker.step()
        self.assertEqual(self.tokens.count, 0)
        self.assertEqual(self.broker.held, 0)
        self.pool.release.assert_called_once_with()

    def test_broker_keeps_idle_token_alone(self):
        self.pool.has_other_builds.return_value = False
        for _ in range(4):
            self.broker.step()
        self.pool.release.assert_not_called()
        self.assertEqual(
            (self.tokens.count, self.broker.held, self.broker.cooldown), (1, 1, 0)
        )

    def test_broker_cooldown(self):
        for _ in range(3):
            self.broker.step()
        for _ in range(jobserver._Broker.COOLDOWN_STEPS):
            self.broker.step()
        self.assertEqual(self.pool.acquire.call_count, 1)
        self.broker.step()
        self.assertEqual(self.pool.acquire.call_count, 2)

    def test_broker_pool_empty(self):
        self.pool.acquire.return_value = 0
        self.broker.step()
        self.assertEqual((self.tokens.count, self.broker.held), (0, 0))

    def test_broker_release_error(self):
        self.broker.step()
        self.broker.step()
        self.pool.release.side_effect = OSError
        with self.assertRaises(OSError):
            self.broker.step()
        self.assertEqual((self.tokens.count, self.broker.held), (1, 1))

    def test_brokered_step_error(self):
        self.pool.acquire.side_effect = itertools.chain(
            [OSError()], itertools.repeat(1)
        )
        with jobserver._brokered(self.tokens, self.pool, 1, interval=0.001):
            deadline = time.monotonic() + 10
            while self.pool.acquire.call_count < 2 and time.monotonic() < deadline:
                time.sleep(0.001)
        self.assertGreaterEqual(self.pool.acquire.call_count, 2)


class TestRunClientMk(unittest.TestCase):
    def test_run_client_mk_drops_job_flags(self):
        with tempfile.TemporaryDirectory() as tmp:
            driver = mock.Mock(
                topsrcdir="/src",
                topobjdir=tmp,
                mozconfig={
                    "make_extra": [],
                    "make_flags": ["-j8", "--output-sync=target", "-j", "4"],
                    "path": None,
                },
            )
            BuildDriver._run_client_mk(driver)
            with open(os.path.join(tmp, ".mozconfig-client-mk")) as fh:
                lines = fh.read().splitlines()
        self.assertEqual(lines[0], "MOZ_MAKE_FLAGS=--output-sync=target")


if __name__ == "__main__":
    mozunit.main()
