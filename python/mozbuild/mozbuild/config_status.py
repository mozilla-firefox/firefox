# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Combined with build/autoconf/config.status.m4, ConfigStatus is an almost
# drop-in replacement for autoconf 2.13's config.status, with features
# borrowed from autoconf > 2.5, and additional features.

import gc
import logging
import multiprocessing
import os
import sys
import time
from argparse import ArgumentParser
from concurrent.futures import ProcessPoolExecutor
from contextlib import contextmanager
from itertools import chain

from mach.logging import LoggingManager
from mach.util import resource_marker

from mozbuild.backend import backends, get_backend_class
from mozbuild.backend.configenvironment import ConfigEnvironment
from mozbuild.base import MachCommandConditions
from mozbuild.frontend.emitter import ContextEmitter, TreeMetadataEmitter
from mozbuild.frontend.reader import BuildReader
from mozbuild.frontend.sandbox import CodeCache
from mozbuild.mozinfo import write_mozinfo
from mozbuild.util import FileAvoidWrite

log_manager = LoggingManager()


ANDROID_IDE_ADVERTISEMENT = """
=============
ADVERTISEMENT

You are building GeckoView. After your build completes, you can open
the top source directory in Android Studio directly and build using Gradle.
See the documentation at

https://source.firefox.dev/docs/mobile/android/index.html#build-using-android-studio
=============
""".strip()


## Parallel backend setup
# Distributing each backend on different process is costly because we need to
# copy the definitions across each process. These definitions are read-only, so
# only copy them once when each process starts.


class BackendPool:
    per_process_definitions = None

    def __init__(self, definitions, *, processes=None):
        BackendPool._init_worker(definitions)
        # Unlike those of multiprocessing.Pool, these worker processes are not
        # daemonic, so the backends can start processes of their own.
        self.pool = ProcessPoolExecutor(
            max_workers=processes,
            mp_context=multiprocessing.get_context("fork"),
            initializer=BackendPool._init_worker,
            initargs=(definitions,),
        )

    def run(self, backends, diff=False):
        # We're trying to spawn a minimal number of new processes there, and
        # limit the number of times we serialize the task state. As a
        # consequence:
        # 1. we initialize each process with a copy of `definitions'
        # 2. instead of spawning as many processes as backend, we use current
        #    process to handle one of the backend and asynchronously run the
        #    others.
        with self.pool:
            # The worker processes are forked on the first submission.
            with resource_marker("configure", "start backend processes"):
                futures = [
                    self.pool.submit(BackendPool._run_worker, backend, diff)
                    for backend in backends[1:]
                ]
            backends[0].consume(BackendPool.per_process_definitions)
            summaries = {}
            for backend, future in zip(backends[1:], futures):
                summaries[backend], backend.file_diffs = future.result()
            with resource_marker("configure", "stop backend processes"):
                self.pool.shutdown()
            return summaries

    @staticmethod
    def _init_worker(state):
        BackendPool.per_process_definitions = state

    @staticmethod
    def _run_worker(backend, diff):
        backend.consume(BackendPool.per_process_definitions)
        file_diffs = {}
        if diff:
            file_diffs = {path: list(d) for path, d in backend.file_diffs.items()}
        return backend.summary(), file_diffs


def _cpu_time():
    # Include the CPU time of the worker processes, once they're terminated.
    # os.times() only reports it on POSIX systems.
    t = os.times()
    return t.user + t.system + t.children_user + t.children_system


@contextmanager
def _freeze_gc_survivors():
    """Moves the objects that survive a full garbage collection to the
    permanent generation, so that later collections don't traverse them again.

    The objects stay frozen afterwards: config_status is the last thing the
    processes that call it do, and unfreezing them would only make the final
    collection at exit traverse them.
    """

    def freeze(phase, info):
        if phase == "stop" and info["generation"] == 2:
            gc.freeze()

    gc.callbacks.append(freeze)
    try:
        yield
    finally:
        gc.callbacks.remove(freeze)


@_freeze_gc_survivors()
def config_status(
    topobjdir=".",
    topsrcdir=".",
    defines=None,
    substs=None,
    source=None,
    mozconfig=None,
    args=sys.argv[1:],
):
    """Main function, providing config.status functionality.

    Contrary to config.status, it doesn't use CONFIG_FILES or CONFIG_HEADERS
    variables.

    Without the -n option, this program acts as config.status and considers
    the current directory as the top object directory, even when config.status
    is in a different directory. It will, however, treat the directory
    containing config.status as the top object directory with the -n option.

    The options to this function are passed when creating the
    ConfigEnvironment. These lists, as well as the actual wrapper script
    around this function, are meant to be generated by configure.
    See build/autoconf/config.status.m4.
    """

    if "CONFIG_FILES" in os.environ:
        raise Exception("Using the CONFIG_FILES environment variable is not supported.")
    if "CONFIG_HEADERS" in os.environ:
        raise Exception(
            "Using the CONFIG_HEADERS environment variable is not supported."
        )

    if not os.path.isabs(topsrcdir):
        raise Exception(
            "topsrcdir must be defined as an absolute directory: %s" % topsrcdir
        )

    default_backends = ["RecursiveMake"]
    default_backends = (substs or {}).get("BUILD_BACKENDS", ["RecursiveMake"])

    parser = ArgumentParser()
    parser.add_argument(
        "-v",
        "--verbose",
        dest="verbose",
        action="store_true",
        help="display verbose output",
    )
    parser.add_argument(
        "-n",
        dest="not_topobjdir",
        action="store_true",
        help="do not consider current directory as top object directory",
    )
    parser.add_argument(
        "-d", "--diff", action="store_true", help="print diffs of changed files."
    )
    parser.add_argument(
        "-b",
        "--backend",
        nargs="+",
        choices=sorted(backends),
        default=default_backends,
        help="what backend to build (default: %s)." % " ".join(default_backends),
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="do everything except writing files out."
    )
    options = parser.parse_args(args)

    # Without -n, the current directory is meant to be the top object directory
    if not options.not_topobjdir:
        topobjdir = os.path.realpath(".")

    with resource_marker("configure", "setup build backends"):
        env = ConfigEnvironment(
            topsrcdir,
            topobjdir,
            defines=defines,
            substs=substs,
            source=source,
            mozconfig=mozconfig,
        )

        with FileAvoidWrite(os.path.join(topobjdir, "mozinfo.json")) as f:
            write_mozinfo(f, env, os.environ)

        cpu_start = _cpu_time()
        time_start = time.monotonic()

        # Make appropriate backend instances, defaulting to RecursiveMakeBackend,
        # or what is in BUILD_BACKENDS.
        selected_backends = [get_backend_class(b)(env) for b in options.backend]

    if options.dry_run:
        for b in selected_backends:
            b.dry_run = True

    code_cache = CodeCache(os.path.join(topobjdir, "mozbuild-code.marshal"))
    reader = BuildReader(env, code_cache=code_cache)
    emitter = TreeMetadataEmitter(env)
    # This won't actually do anything because of the magic of generators.
    definitions = emitter.emit(
        reader.read_topsrcdir(parallel=True, process=ContextEmitter(env))
    )

    log_level = logging.DEBUG if options.verbose else logging.INFO
    log_manager.add_terminal_logging(level=log_level)
    log_manager.enable_unstructured()

    print("Reticulating splines...", file=sys.stderr)

    # Reading and emitting all the definitions before the backends consume
    # them makes them phases of their own in the resource usage profile.
    with resource_marker(
        "configure", "read moz.build files and emit build definitions"
    ):
        definitions = list(definitions)

    summaries = {}
    # `definitions` objects are unfortunately not picklable, which is a
    # requirement for "spawn" method. It's fine under "fork" method.
    if len(selected_backends) > 1 and "fork" in multiprocessing.get_all_start_methods():
        # See https://github.com/python/cpython/commit/39889864c09741909da4ec489459d0197ea8f1fc
        # For why we cap the process count. There's also an overhead to setup
        # new processes, and not that many backends anyway.
        processes = min(len(selected_backends) - 1, 4)
        pool = BackendPool(definitions, processes=processes)
        summaries = pool.run(selected_backends, diff=options.diff)
    else:
        for backend in selected_backends:
            backend.consume(definitions)

    if not options.dry_run:
        code_cache.save()

    execution_time = 0.0
    for obj in chain((reader, emitter), selected_backends):
        if obj in summaries:
            print(summaries[obj], file=sys.stderr)
        else:
            summary = obj.summary()
            print(summary, file=sys.stderr)
            execution_time += summary.execution_time
        if hasattr(obj, "gyp_summary"):
            summary = obj.gyp_summary()
            print(summary, file=sys.stderr)

    cpu_time = _cpu_time() - cpu_start
    wall_time = time.monotonic() - time_start
    efficiency = cpu_time / wall_time if wall_time else 100
    untracked = wall_time - execution_time

    print(
        f"Total wall time: {wall_time:.2f}s; CPU time: {cpu_time:.2f}s; Efficiency: "
        f"{efficiency:.0%}; Untracked: {untracked:.2f}s",
        file=sys.stderr,
    )

    if options.diff:
        for the_backend in selected_backends:
            for path, diff in sorted(the_backend.file_diffs.items()):
                print("\n".join(diff))

    # Advertise Android Studio if it is appropriate.
    if MachCommandConditions.is_android(env):
        print(ANDROID_IDE_ADVERTISEMENT)
