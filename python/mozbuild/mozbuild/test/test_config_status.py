# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import gc
import unittest
from unittest import mock

from mozunit import main

from mozbuild.config_status import _freeze_gc_survivors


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
