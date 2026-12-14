# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import gc
import multiprocessing
import unittest
from unittest import mock

from mozunit import main

from mozbuild.config_status import BackendPool, _freeze_gc_survivors


class FailingBackend:
    def consume(self, definitions):
        raise Exception("Backend failure")


class PassingBackend:
    def __init__(self):
        self.file_diffs = {}

    def consume(self, definitions):
        self.consumed = definitions
        self.file_diffs = {"backend.mk": (line for line in [f"+{definitions}"])}

    def summary(self):
        return f"Consumed {self.consumed}"


@unittest.skipUnless(
    "fork" in multiprocessing.get_all_start_methods(),
    "config_status doesn't use BackendPool",
)
class TestBackendPool(unittest.TestCase):
    def test_backend_failure_in_worker(self):
        pool = BackendPool([], processes=1)
        with self.assertRaisesRegex(Exception, "Backend failure"):
            pool.run([PassingBackend(), FailingBackend()])

    def test_backend_summaries_from_workers(self):
        pool = BackendPool(["definition"], processes=2)
        backends = [PassingBackend(), PassingBackend(), PassingBackend()]
        self.assertEqual(
            pool.run(backends),
            {
                backends[1]: "Consumed ['definition']",
                backends[2]: "Consumed ['definition']",
            },
        )

    def test_backend_file_diffs_from_workers(self):
        pool = BackendPool(["definition"], processes=2)
        backends = [PassingBackend(), PassingBackend(), PassingBackend()]
        pool.run(backends, diff=True)
        for backend in backends[1:]:
            self.assertEqual(backend.file_diffs, {"backend.mk": ["+['definition']"]})

    def test_backend_file_diffs_from_workers_without_diff(self):
        pool = BackendPool(["definition"], processes=2)
        backends = [PassingBackend(), PassingBackend(), PassingBackend()]
        pool.run(backends)
        for backend in backends[1:]:
            self.assertEqual(backend.file_diffs, {})


class TestFreezeGCSurvivors(unittest.TestCase):
    def test_freeze_gc_survivors(self):
        callbacks = list(gc.callbacks)
        with mock.patch.object(gc, "freeze") as freeze:
            with _freeze_gc_survivors():
                gc.collect(0)
                freeze.assert_not_called()
                gc.collect()
                freeze.assert_called_once_with()
            gc.collect()
            freeze.assert_called_once_with()
        self.assertEqual(gc.callbacks, callbacks)


if __name__ == "__main__":
    main()
