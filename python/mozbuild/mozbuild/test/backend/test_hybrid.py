# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os

from mozunit import main

from mozbuild.backend import get_backend_class
from mozbuild.test.backend.common import BackendTester


class TestHybridBackend(BackendTester):
    def test_dry_run(self):
        env = self._consume(
            "l10n-manifest-roots",
            get_backend_class("FasterMake+RecursiveMake"),
            dry_run=True,
        )

        written = [
            os.path.relpath(os.path.join(dirpath, f), env.topobjdir)
            for dirpath, _, filenames in os.walk(env.topobjdir)
            for f in filenames
        ]
        self.assertEqual(written, [])


if __name__ == "__main__":
    main()
