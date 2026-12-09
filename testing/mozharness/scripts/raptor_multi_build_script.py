#!/usr/bin/env python

# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""raptor, on more than one build"""

import sys
from pathlib import Path

# load modules from parent dir
sys.path.insert(1, str(Path(sys.path[0]).parent))

from mozharness.mozilla.testing.raptor_multi_build import RaptorMultiBuild

if __name__ == "__main__":
    raptor = RaptorMultiBuild()
    raptor.run_and_exit()
