# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import copy
import os
import sys

from marionette_driver import Wait

# add this directory to the path
sys.path.append(os.path.dirname(__file__))

from session_store_test_case import SessionStoreTestCase


def inline(title):
    return f"data:text/html;charset=utf-8,<html><head><title>{title}</title></head><body></body></html>"


class TestRestoreStartMaximized(SessionStoreTestCase):
    """
    Test that --start-maximized overrides the sizemode of restored windows.
    """

    def setUp(self):
        super().setUp(
            startup_page=3,
            include_private=False,
            test_windows=set([
                (inline("lorem"),),
                (inline("ipsum"),),
            ]),
        )
        self.orig_args = copy.copy(self.marionette.instance.app_args)

    def tearDown(self):
        self.marionette.instance.app_args = self.orig_args
        super().tearDown()

    def test_restored_windows_are_maximized(self):
        self.assertEqual(len(self.marionette.chrome_window_handles), 2)

        self.marionette.execute_script(
            """
            for (let win of BrowserWindowTracker.orderedWindows) {
              if (win.windowState != win.STATE_NORMAL) {
                win.restore();
              }
            }
            """
        )
        Wait(self.marionette, timeout=30).until(
            lambda m: m.execute_script(
                """
                return BrowserWindowTracker.orderedWindows.every(
                  win => win.windowState == win.STATE_NORMAL
                );
                """
            ),
            message="windows were not restored to normal before quitting",
        )

        self.marionette.quit()
        self.marionette.instance.app_args = self.orig_args + ["-start-maximized"]
        self.marionette.start_session()
        self.marionette.set_context("chrome")

        # On X11 the maximize is a request the window manager acknowledges
        # asynchronously, so poll rather than reading the state once.
        Wait(self.marionette, timeout=30).until(
            lambda m: m.execute_script(
                """
                let wins = BrowserWindowTracker.orderedWindows;
                return wins.length == 2 &&
                  wins.every(win => win.windowState == win.STATE_MAXIMIZED);
                """
            ),
            message="restored windows were not maximized with -start-maximized",
        )
