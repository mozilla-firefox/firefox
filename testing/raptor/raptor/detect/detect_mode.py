# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""The detect modes that tests can be run with."""

from cmdline import DETECT_SEQUENCE

from .base_detect_mode import BASE_BUILD, NEW_BUILD, DetectMode


class SequenceMode(DetectMode):
    """Each test is run on the build being tested, and then on the base build."""

    name = DETECT_SEQUENCE

    def run(self, test, cmd, run_build):
        run_build(NEW_BUILD, cmd)
        run_build(BASE_BUILD, cmd)


MODES = {mode.name: mode for mode in (SequenceMode,)}
