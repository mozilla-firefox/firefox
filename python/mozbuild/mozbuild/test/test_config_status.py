# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import gc
import sys
import unittest
from unittest import mock

from mozunit import main

from mozbuild.config_status import BackendPool, _freeze_gc_survivors


class FailingBackend:
    def consume(self, definitions):
        raise Exception("Backend failure")


class PassingBackend:
    def consume(self, definitions):
        pass


@unittest.skipUnless(
    sys.platform.startswith("linux"), "config_status only uses BackendPool on Linux"
)
class TestBackendPool(unittest.TestCase):
    def test_backend_failure_in_worker(self):
        pool = BackendPool([], processes=1)
        with self.assertRaisesRegex(Exception, "Backend failure"):
            pool.run([PassingBackend(), FailingBackend()])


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
