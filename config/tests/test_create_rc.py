# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import unittest
from unittest import mock

import buildconfig
import create_rc
from mozunit import main

BUILDID = "20260102030405"
MILESTONE_COMMIT_TIME = "1767225600"


class TestCreateRc(unittest.TestCase):
    def last_winversion_segment(self, substs, app_version_display):
        with mock.patch.object(buildconfig, "substs", substs), mock.patch(
            "time.timezone", 0
        ):
            return create_rc.last_winversion_segment(BUILDID, app_version_display)

    def test_last_winversion_segment_nightly(self):
        substs = {
            "MOZ_MILESTONE_COMMIT_TIME": MILESTONE_COMMIT_TIME,
            "NIGHTLY_BUILD": True,
        }
        self.assertEqual(self.last_winversion_segment(substs, "150.0a1"), "108")

    def test_last_winversion_segment_release(self):
        substs = {"MOZ_MILESTONE_COMMIT_TIME": MILESTONE_COMMIT_TIME}
        self.assertEqual(self.last_winversion_segment(substs, "150.0"), "111")

    def test_last_winversion_segment_no_vcs(self):
        self.assertEqual(self.last_winversion_segment({}, "150.0"), "65535")


if __name__ == "__main__":
    main()
