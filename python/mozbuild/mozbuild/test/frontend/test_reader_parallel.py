# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import functools
import multiprocessing
import os
import tempfile
import unittest
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO
from unittest import mock

import mozpack.path as mozpath
from mozunit import main

from mozbuild.frontend import reader as reader_module
from mozbuild.frontend.context import VARIABLES, Context
from mozbuild.frontend.reader import (
    BuildReader,
    BuildReaderError,
    _ContextPickler,
    _ContextUnpickler,
)
from mozbuild.frontend.sandbox import CodeCache
from mozbuild.test.common import MockConfig

data_path = mozpath.join(mozpath.abspath(mozpath.dirname(__file__)), "data")

START_METHODS = [
    m
    for m in ("spawn", "fork", "forkserver")
    if m in multiprocessing.get_all_start_methods()
]


def describe(value, seen=None):
    """Returns a structure of builtin types describing a value read from
    moz.build files, with the types of all the objects in it, so that two
    readings of the same files compare equal."""
    if seen is None:
        seen = set()
    if isinstance(value, Context):
        ref = (type(value), value.main_path, value.objdir)
        if id(value) in seen:
            return ref
        seen.add(id(value))
        return (
            ref,
            value.all_paths,
            {k: describe(v, seen) for k, v in sorted(dict.items(value))},
        )
    if isinstance(value, (str, int, float, type(None))):
        attrs = getattr(value, "__dict__", {})
        return (
            type(value),
            value,
            {k: describe(v, seen) for k, v in sorted(attrs.items())},
        )
    if isinstance(value, dict):
        return (
            type(value),
            {k: describe(v, seen) for k, v in value.items()},
            describe(getattr(value, "__dict__", None), seen),
        )
    if isinstance(value, (set, frozenset)):
        return (type(value), sorted(repr(describe(v, seen)) for v in value))
    if isinstance(value, (list, tuple)):
        return (
            type(value),
            [describe(v, seen) for v in value],
            describe(getattr(value, "__dict__", None), seen),
        )
    if isinstance(value, functools.partial):
        return (type(value), value.func, describe(value.args, seen))
    if callable(value):
        return (type(value), getattr(value, "__qualname__", None))
    attrs = {}
    for cls in type(value).__mro__:
        for name in cls.__dict__.get("__slots__", ()):
            if hasattr(value, name) and name != "__weakref__":
                attrs[name] = getattr(value, name)
    attrs.update(getattr(value, "__dict__", {}))
    return (type(value), {k: describe(v, seen) for k, v in sorted(attrs.items())})


class TestParallelBuildReader(unittest.TestCase):
    def setUp(self):
        self._old_env = dict(os.environ)
        os.environ.pop("MOZ_OBJDIR", None)

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self._old_env)

    def reader(self, name, code_cache=None):
        return BuildReader(
            MockConfig(
                mozpath.join(data_path, name), extra_substs={"ENABLE_TESTS": "1"}
            ),
            code_cache=code_cache,
        )

    def start_method(self, method):
        """Makes the reader use the given multiprocessing start method."""
        return mock.patch.object(
            reader_module,
            "ProcessPoolExecutor",
            functools.partial(
                ProcessPoolExecutor, mp_context=multiprocessing.get_context(method)
            ),
        )

    def read_parallel(self, reader, method):
        # Machines with one CPU read serially.
        reader._max_workers = max(reader._max_workers, 2)
        with self.start_method(method):
            return list(reader.read_topsrcdir(parallel=True))

    def test_same_contexts(self):
        serial_reader = self.reader("reader-parallel")
        serial = list(serial_reader.read_topsrcdir())
        # Make sure that the test covers subtrees read by workers.
        self.assertTrue(
            any(
                len(mozpath.split(mozpath.relpath(c.main_path, c.config.topsrcdir)))
                > BuildReader.PARALLEL_READ_DEPTH + 1
                for c in serial
            )
        )
        for method in START_METHODS:
            with self.subTest(method=method):
                reader = self.reader("reader-parallel")
                contexts = self.read_parallel(reader, method)
                self.assertEqual(describe(contexts), describe(serial))
                self.assertEqual(
                    reader._read_files.keys(), serial_reader._read_files.keys()
                )
                self.assertEqual(reader._file_count, serial_reader._file_count)
                for context in contexts:
                    self.assertIs(context.config, reader.config)
                    if type(context) is Context:
                        self.assertIs(context._finder, reader.finder)
                        self.assertIs(context._allowed_variables, VARIABLES)

    def test_split_subtrees(self):
        """Workers leave the directories they don't have time to read to
        other workers, in groups."""
        serial_reader = self.reader("reader-parallel")
        serial = list(serial_reader.read_topsrcdir())
        for method in START_METHODS:
            with self.subTest(method=method):
                reader = self.reader("reader-parallel")
                reader.PARALLEL_READ_SPLIT_TIME = 0
                reader.PARALLEL_READ_SPLIT_COUNT = 2
                with mock.patch.object(
                    BuildReader,
                    "_receive_subtree",
                    side_effect=BuildReader._receive_subtree,
                    autospec=True,
                ) as receive_subtree:
                    contexts = self.read_parallel(reader, method)
                self.assertEqual(describe(contexts), describe(serial))
                self.assertEqual(
                    reader._read_files.keys(), serial_reader._read_files.keys()
                )
                self.assertEqual(reader._file_count, serial_reader._file_count)
                # a/a1, a/a2, b/b1 and c/c1, then the a1 worker reads deep and
                # deeper and leaves deep/deeper2, [d2] and [d3, d4], and the
                # worker reading d3 leaves d4.
                self.assertEqual(receive_subtree.call_count, 8)

    def test_code_cache(self):
        serial = list(self.reader("reader-parallel").read_topsrcdir())
        all_paths = sorted({p for c in serial for p in c.all_paths})
        for method in START_METHODS:
            with self.subTest(method=method), tempfile.TemporaryDirectory() as tmp:
                path = os.path.join(tmp, "code.marshal")
                code_cache = CodeCache(path)
                reader = self.reader("reader-parallel", code_cache=code_cache)
                reader.PARALLEL_READ_SPLIT_TIME = 0
                self.read_parallel(reader, method)
                code_cache.save()
                self.assertEqual(
                    sorted(p for p, _ in CodeCache(path)._cached), all_paths
                )

    def test_context_pickler_shared(self):
        shared = [[i] for i in range(300)]
        shared.insert(5, shared[0])
        new = ["new"]
        obj = [shared[0], shared[150], shared[300], new, new]
        data = BytesIO()
        pickler = _ContextPickler(data, shared)
        pickler.dump(obj)
        pickler.dump(obj)
        data.seek(0)
        for _ in range(2):
            result = _ContextUnpickler(data, shared).load()
            self.assertIs(result[0], shared[0])
            self.assertIs(result[1], shared[150])
            self.assertIs(result[2], shared[300])
            self.assertEqual(result[3], new)
            self.assertIsNot(result[3], new)
            self.assertIs(result[4], result[3])

    def test_gyp_in_subtree(self):
        def reader():
            return BuildReader(
                MockConfig(
                    mozpath.join(data_path, "reader-parallel-gyp"),
                    extra_substs={"CC_TYPE": "clang", "OS_TARGET": "Linux"},
                )
            )

        serial = list(reader().read_topsrcdir())
        self.assertEqual(
            [c.relobjdir for c in serial],
            ["", "a", "a/b", "a/b/out/test_b", "a/b/out/test_d"],
        )
        for method in START_METHODS:
            with self.subTest(method=method):
                contexts = self.read_parallel(reader(), method)
                self.assertEqual(describe(contexts), describe(serial))

    def assertSameError(self, name, method, split_time):
        with self.assertRaises(BuildReaderError) as serial:
            list(self.reader(name).read_topsrcdir())
        reader = self.reader(name)
        reader.PARALLEL_READ_SPLIT_TIME = split_time
        with self.assertRaises(BuildReaderError) as parallel:
            self.read_parallel(reader, method)
        self.assertEqual(str(parallel.exception), str(serial.exception))
        return parallel.exception

    def test_error_in_subtree(self):
        for method in START_METHODS:
            for split_time in (BuildReader.PARALLEL_READ_SPLIT_TIME, 0):
                with self.subTest(method=method, split_time=split_time):
                    e = self.assertSameError(
                        "reader-parallel-error", method, split_time
                    )
                    self.assertEqual(
                        e.actual_file,
                        mozpath.join(
                            data_path, "reader-parallel-error", "a/a1/moz.build"
                        ),
                    )

    def test_error_in_split_subtree(self):
        """With a split time of 0, the worker reading a/a1 leaves a/a1/d3,
        where the error is, to another worker."""
        for method in START_METHODS:
            with self.subTest(method=method):
                e = self.assertSameError("reader-parallel-split-error", method, 0)
                self.assertEqual(
                    e.actual_file,
                    mozpath.join(
                        data_path, "reader-parallel-split-error", "a/a1/d3/moz.build"
                    ),
                )

    def test_repeated_dir_in_subtrees(self):
        for method in START_METHODS:
            for split_time in (BuildReader.PARALLEL_READ_SPLIT_TIME, 0):
                with self.subTest(method=method, split_time=split_time):
                    e = self.assertSameError(
                        "reader-parallel-repeated-dir", method, split_time
                    )
                    self.assertIn(
                        "A directory should not be added to DIRS twice", str(e)
                    )

    @unittest.skipUnless("fork" in START_METHODS, "Mocks need to be in the workers")
    def test_worker_exception(self):
        """Exceptions in workers that aren't errors in moz.build files
        propagate as they are."""

        def dump(self, obj):
            raise RuntimeError("Unexpected error in a worker")

        reader = self.reader("reader-parallel")
        with mock.patch.object(_ContextPickler, "dump", dump):
            with self.assertRaisesRegex(RuntimeError, "Unexpected error in a worker"):
                self.read_parallel(reader, "fork")

    @unittest.skipUnless("fork" in START_METHODS, "Mocks need to be in the workers")
    def test_error_only_in_worker(self):
        reader = self.reader("reader-parallel")
        with mock.patch.object(
            BuildReader, "_read_subtree", return_value="Error in a worker"
        ):
            with self.assertRaisesRegex(
                Exception,
                "Reading moz.build files in parallel failed, but not serially",
            ) as e:
                self.read_parallel(reader, "fork")
        self.assertEqual(str(e.exception.__cause__), "Error in a worker")


if __name__ == "__main__":
    main()
