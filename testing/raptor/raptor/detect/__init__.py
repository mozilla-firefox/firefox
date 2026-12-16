# flake8: noqa
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Support for the detect modes.

In a detect mode, each test is run on two builds by the same task, on the same
machine: the build being tested (new), and a build to compare it against
(base). The difference between their results says more about the builds than a
comparison against results gathered on another machine at another time.

The two sets of results are compared with the `mwu` CI detector from
mozdetect.

How the two builds are run is up to the mode, each of them is a DetectMode.
"""

from .base_detect_mode import (
    BASE_BUILD,
    BROWSER_CYCLES,
    COMPARED,
    DETECT_BASE_DIR,
    DETECT_BROWSER_CYCLES,
    DETECT_WARMUP_CYCLES,
    INCONCLUSIVE,
    NEW_BUILD,
    NO_CHANGE,
    REPLICATES,
    SKIPPED,
    VALUE_ONLY,
    DetectError,
    DetectMode,
    get_detector,
)
from .compare import (
    DETECT_COMPARISON_FILE,
    compare_and_report,
    get_build_info,
    get_failure_help,
    summarize,
)
from .detect_mode import MODES, SequenceMode
