# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import functools
import multiprocessing
import os
import unittest
from concurrent.futures import ProcessPoolExecutor
from unittest import mock

import mozpack.path as mozpath
from mozunit import main

from mozbuild.frontend import reader as reader_module
from mozbuild.frontend.data import ContextDerived
from mozbuild.frontend.emitter import ContextEmitter, TreeMetadataEmitter
from mozbuild.frontend.reader import BuildReader, SandboxValidationError
from mozbuild.test.common import MockConfig
from mozbuild.test.frontend.test_reader_parallel import START_METHODS, describe

data_path = mozpath.join(mozpath.abspath(mozpath.dirname(__file__)), "data")


def describe_objects(objs):
    """Like describe, for the objects emitted by TreeMetadataEmitter, which
    refer to each other (libraries linked together, ...): other emitted
    objects are described by their type and position in `objs`."""
    index = {id(o): i for i, o in enumerate(objs)}

    def refs(value):
        if id(value) in index:
            return (type(value), index[id(value)])
        if isinstance(value, ContextDerived):
            return (type(value), value.objdir)
        if isinstance(value, (set, frozenset)):
            return (type(value), sorted(repr(refs(v)) for v in value))
        if isinstance(value, (list, tuple)) and not isinstance(value, str):
            return (type(value), [refs(v) for v in value])
        if isinstance(value, dict):
            return (type(value), {k: refs(v) for k, v in value.items()})
        return value

    result = []
    for o in objs:
        attrs = {}
        for cls in type(o).__mro__:
            for name in cls.__dict__.get("__slots__", ()):
                if hasattr(o, name) and name != "__weakref__":
                    attrs[name] = getattr(o, name)
        attrs.update(getattr(o, "__dict__", {}))
        result.append((type(o), describe({k: refs(v) for k, v in attrs.items()})))
    return result


class TestEmitterInWorkers(unittest.TestCase):
    def setUp(self):
        self._old_env = dict(os.environ)
        os.environ.pop("MOZ_OBJDIR", None)

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self._old_env)

    def config(self):
        return MockConfig(
            mozpath.join(data_path, "emitter-parallel"),
            extra_substs={
                "ENABLE_TESTS": "1",
                "COMPILE_ENVIRONMENT": "1",
                "BIN_SUFFIX": ".prog",
                "OS_TARGET": "WINNT",
                "OBJ_SUFFIX": "obj",
            },
        )

    def emit_parallel(self, method, split_time=BuildReader.PARALLEL_READ_SPLIT_TIME):
        config = self.config()
        reader = BuildReader(config)
        reader.PARALLEL_READ_SPLIT_TIME = split_time
        with mock.patch.object(
            reader_module,
            "ProcessPoolExecutor",
            functools.partial(
                ProcessPoolExecutor, mp_context=multiprocessing.get_context(method)
            ),
        ):
            return list(
                TreeMetadataEmitter(config).emit(
                    reader.read_topsrcdir(parallel=True, process=ContextEmitter(config))
                )
            )

    def test_same_objects(self):
        config = self.config()
        serial = list(
            TreeMetadataEmitter(config).emit(BuildReader(config).read_topsrcdir())
        )
        for method in START_METHODS:
            with self.subTest(method=method):
                self.assertEqual(
                    describe_objects(self.emit_parallel(method)),
                    describe_objects(serial),
                )
            with self.subTest(method=method, split_time=0):
                with mock.patch.object(
                    BuildReader,
                    "_receive_subtree",
                    side_effect=BuildReader._receive_subtree,
                    autospec=True,
                ) as receive_subtree:
                    objs = self.emit_parallel(method, split_time=0)
                self.assertEqual(describe_objects(objs), describe_objects(serial))
                # a/a1 and b/b1, then the a1 worker reads a/a1/deep and leaves
                # a/a1/d2 and a/a1/d3 to other workers.
                self.assertEqual(receive_subtree.call_count, 4)

    @unittest.skipUnless("fork" in START_METHODS, "Mocks need to be in the workers")
    def test_error_only_in_worker(self):
        def emit_from_context(self, context):
            if os.getpid() != main_pid:
                raise Exception("Error in a worker")
            yield from orig(self, context)

        main_pid = os.getpid()
        orig = TreeMetadataEmitter.emit_from_context
        with mock.patch.object(
            TreeMetadataEmitter, "emit_from_context", emit_from_context
        ):
            with self.assertRaisesRegex(
                Exception,
                "(?s)failed in a worker process, but not in the main process:.*"
                "Error in a worker",
            ):
                self.emit_parallel("fork")

    @unittest.skipUnless("fork" in START_METHODS, "Mocks need to be in the workers")
    def test_error_in_worker_and_main_process(self):
        def emit_from_context(self, context):
            if context.relsrcdir == "a/a1/deep":
                raise SandboxValidationError("Invalid context", context)
            yield from orig(self, context)

        orig = TreeMetadataEmitter.emit_from_context
        with mock.patch.object(
            TreeMetadataEmitter, "emit_from_context", emit_from_context
        ):
            with self.assertRaisesRegex(SandboxValidationError, "Invalid context"):
                self.emit_parallel("fork")


if __name__ == "__main__":
    main()
