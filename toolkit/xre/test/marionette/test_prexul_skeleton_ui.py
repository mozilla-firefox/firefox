# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

from marionette_harness import MarionetteTestCase


class TestSkeletonUI(MarionetteTestCase):
    def check_skeleton_ui_shown(self, expected):
        with self.marionette.using_context(self.marionette.CONTEXT_CHROME):
            showed = self.marionette.execute_script(
                "return Services.startup.showedPreXULSkeletonUI;"
            )
            self.assertEqual(
                showed,
                expected,
                f"Expected showedPreXULSkeletonUI to be {expected}, got {showed}",
            )

    def restart_with_args(self, extra_args=None):
        # Quit in-app rather than killing the process, so that pending window
        # persistence (which writes the skeleton UI registry values) is
        # flushed. Quitting also lets us control the command line of the next
        # process.
        self.marionette.quit()
        self.marionette.instance.app_args = self.orig_args + (extra_args or [])
        self.marionette.start_session()

    def setUp(self):
        super().setUp()
        self.orig_args = list(self.marionette.instance.app_args)

    def tearDown(self):
        self.marionette.instance.app_args = self.orig_args
        super().tearDown()

    def test_skeleton_ui(self):
        # Trigger a resize so that the persistence save writes the skeleton
        # UI window dimensions to the registry. On a fresh profile the
        # initial save during startup is too early (before the persistence
        # mask is set in OnChromeLoaded), so we need an explicit resize.
        rect = self.marionette.window_rect
        self.marionette.set_window_rect(width=rect["width"] + 1, height=rect["height"])

        try:
            self.restart_with_args()
            self.check_skeleton_ui_shown(True)

            self.restart_with_args(["--test-skeleton-not-shown"])
            self.check_skeleton_ui_shown(False)
        finally:
            self.marionette.set_window_rect(width=rect["width"], height=rect["height"])
            self.restart_with_args()
