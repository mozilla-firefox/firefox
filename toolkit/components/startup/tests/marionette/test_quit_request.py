# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import sys
import unittest

from marionette_driver import Wait
from marionette_harness import MarionetteTestCase, WindowManagerMixin

# A standalone non-browser chrome window. The bug was reported against the
# Browser Console, which needs devtools to open; the Library is the same shape
# and opens with openDialog.
CHROME_URL = "chrome://browser/content/places/places.xhtml"

COUNT_PREF = "test.quitrequest.count"
VETO_PREF = "test.quitrequest.veto"

# Closing a window through the window manager rather than through Gecko is the
# only way to reach AppWindow::RequestWindowClose.
WM_CLOSE = 0x0010

# Counts notifications into a pref so the tally survives the window teardown
# these tests are about. Vetoing keeps the session alive and exercises the same
# path a user takes when they answer "don't quit".
INSTALL_OBSERVER = """
  Services.prefs.setIntPref("test.quitrequest.count", 0);
  Services.prefs.setBoolPref("test.quitrequest.veto", true);
  Services.obs.addObserver(subject => {
    Services.prefs.setIntPref(
      "test.quitrequest.count",
      Services.prefs.getIntPref("test.quitrequest.count", 0) + 1
    );
    if (Services.prefs.getBoolPref("test.quitrequest.veto", false)) {
      subject.QueryInterface(Ci.nsISupportsPRBool).data = true;
    }
  }, "quit-application-requested");
"""


class TestQuitRequest(WindowManagerMixin, MarionetteTestCase):
    """Bug 1621678: every vetoable shutdown has to fire
    "quit-application-requested", including one caused by closing a last window
    that is not a browser window. Marionette is used because it can close the
    window it is driving, which mochitest-browser cannot.
    """

    def setUp(self):
        super().setUp()
        self.marionette.set_context("chrome")
        self.marionette.execute_script(INSTALL_OBSERVER)

    def tearDown(self):
        # Closing the window the driver is pointed at leaves it with no
        # browsing context, so make sure there is one before running script.
        self.switch_to_a_surviving_window()

        # Stop vetoing before anything else tries to shut the browser down,
        # then restart so the next test gets a process with no observer in it.
        self.marionette.set_pref(VETO_PREF, False)
        self.marionette.restart()
        self.marionette.clear_pref(COUNT_PREF)
        self.marionette.clear_pref(VETO_PREF)

        super().tearDown()

    def switch_to_a_surviving_window(self):
        handles = self.marionette.chrome_window_handles
        if handles:
            self.marionette.switch_to_window(handles[0])

    def close_window(self, handle, then_switch_to):
        """Close one top-level window.

        close_chrome_window() acts on whichever window the driver is pointed
        at, and leaves it pointed at nothing, so the call has to be bracketed
        by switches.

        :param handle: the window to close.
        :param then_switch_to: a window that outlives it, for the driver to
            point at afterwards.
        """
        self.marionette.switch_to_window(handle)
        self.marionette.close_chrome_window()
        self.marionette.switch_to_window(then_switch_to)

    def native_handle(self):
        """The window-manager handle of the window the driver is pointed at."""
        handle = self.marionette.execute_script(
            "return window.docShell.treeOwner"
            ".QueryInterface(Ci.nsIBaseWindow).nativeHandle;"
        )
        return int(handle, 16)

    def send_wm_close(self, hwnd):
        """Close a window the way its titlebar button does.

        :param hwnd: the window to close, from native_handle().
        """
        import ctypes
        from ctypes.wintypes import HWND, LPARAM, UINT, WPARAM

        send_message = ctypes.windll.user32.SendMessageW
        send_message.argtypes = [HWND, UINT, WPARAM, LPARAM]
        send_message.restype = ctypes.c_long
        send_message(hwnd, WM_CLOSE, 0, 0)

    @property
    def request_count(self):
        return self.marionette.execute_script(
            'return Services.prefs.getIntPref("test.quitrequest.count", -1);'
        )

    def assert_permit_unload_flag_cleared(self):
        """Check that the front end didn't leave its beforeunload flag set on a
        quit request veto.

        WindowIsClosing runs the beforeunload prompts and then sets
        window.skipNextCanClose so that the close doesn't run them again.
        If close's quit request later gets vetoed, though, skipNextCanClose
        should be reset. The veto leaves the window open, and we don't want the
        flag to suppress beforeunload for the rest of the window's lifespan.
        """
        Wait(self.marionette).until(
            lambda _: (
                not self.marionette.execute_script("return !!window.skipNextCanClose;")
            ),
            message="the vetoed close should have cleared skipNextCanClose",
        )

    @unittest.skipIf(
        sys.platform == "darwin", "closing the last window doesn't quit on macOS"
    )
    def test_fires_when_closing_last_browser_window(self):
        # Test that closing the last browser window fires the
        # quit-application-requested signal
        self.marionette.execute_script("window.close();")

        self.assertEqual(
            self.request_count, 1, "closing the last window asked exactly once"
        )
        self.assertIn(
            self.start_window,
            self.marionette.chrome_window_handles,
            "the veto kept the window open",
        )

    @unittest.skipUnless(
        sys.platform.startswith("win"), "WM_CLOSE needs a Windows host"
    )
    def test_wm_close_fires_when_closing_last_browser_window(self):
        # The window manager's own close goes through
        # AppWindow::RequestWindowClose rather than
        # nsGlobalWindowOuter::CanClose, so it is a separate chokepoint from
        # the one window.close() reaches.
        self.send_wm_close(self.native_handle())

        self.assertEqual(
            self.request_count, 1, "WM_CLOSE on the last window asked exactly once"
        )
        self.assertIn(
            self.start_window,
            self.marionette.chrome_window_handles,
            "the veto kept the window open",
        )

    @unittest.skipIf(
        sys.platform == "darwin", "closing the last window doesn't quit on macOS"
    )
    def test_fires_when_closing_last_non_browser_window(self):
        library = self.open_chrome_window(CHROME_URL)

        # Closing the browsing window won't cause a quit so long as the Library
        # window persists, so there won't be a quit-application-requested signal
        self.close_window(self.start_window, then_switch_to=library)
        self.assertEqual(
            self.request_count, 0, "a surviving window means no quit request"
        )

        # The Library is now the only window left, so closing it quits.
        # close_chrome_window() refuses to close a last window, so go through
        # window.close(), the path nsGlobalWindowOuter::CanClose sits on.
        self.marionette.execute_script("window.close();")

        self.assertEqual(
            self.request_count, 1, "closing the last window asked exactly once"
        )
        self.assertIn(
            library,
            self.marionette.chrome_window_handles,
            "the veto kept the window open",
        )

    @unittest.skipUnless(
        sys.platform.startswith("win"), "WM_CLOSE needs a Windows host"
    )
    def test_wm_close_fires_when_closing_last_non_browser_window(self):
        library = self.open_chrome_window(CHROME_URL)

        self.close_window(self.start_window, then_switch_to=library)
        self.assertEqual(
            self.request_count, 0, "a surviving window means no quit request"
        )

        self.send_wm_close(self.native_handle())

        self.assertEqual(
            self.request_count, 1, "WM_CLOSE on the last window asked exactly once"
        )
        self.assertIn(
            library,
            self.marionette.chrome_window_handles,
            "the veto kept the window open",
        )

    @unittest.skipIf(
        sys.platform == "darwin", "closing the last window doesn't quit on macOS"
    )
    def test_fires_when_closing_the_last_two_windows_in_one_turn(self):
        library = self.open_chrome_window(CHROME_URL)

        # Windows that have been closed don't actually deregister until they
        # are destroyed. Meaning, if we closed the last two windows in the same
        # event loop, neither could know it was the last one just from looking
        # at the registration list. We need whichever of the two closes last to
        # notice that it is the last live window.
        self.marionette.switch_to_window(library)
        self.marionette.execute_script(
            "for (let w of Services.wm.getEnumerator(null)) { w.close(); }"
        )

        # One window closed, but the other caused a quit-application-requested
        # signal to fire and was vetoed. Wait for the closed window to finish
        # teardown before investigating the surviving window.
        Wait(self.marionette).until(
            lambda _: len(self.marionette.chrome_window_handles) == 1,
            message="one of the two windows should have survived the veto",
        )
        self.switch_to_a_surviving_window()

        self.assertEqual(
            self.request_count, 1, "closing the last two windows asked exactly once"
        )

    @unittest.skipIf(
        sys.platform == "darwin", "closing the last window doesn't quit on macOS"
    )
    def test_veto_clears_the_beforeunload_flag(self):
        # Going through tryToCloseWindow rather than window.close(), so the
        # front end's own close handler runs and sets the flag.
        self.marionette.execute_script("BrowserCommands.tryToCloseWindow();")

        self.assertEqual(self.request_count, 1, "the close asked exactly once")
        self.assert_permit_unload_flag_cleared()

    @unittest.skipUnless(
        sys.platform.startswith("win"), "WM_CLOSE needs a Windows host"
    )
    def test_wm_close_veto_clears_the_beforeunload_flag(self):
        # The window manager's close has no script frame around the veto, so the
        # beforeunload flag is cleared from a timer rather than inline.
        self.send_wm_close(self.native_handle())

        self.assertEqual(self.request_count, 1, "the close asked exactly once")
        self.assert_permit_unload_flag_cleared()

    def test_fires_once_for_an_explicit_quit(self):
        self.marionette.execute_script(
            "Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);"
        )

        self.assertEqual(self.request_count, 1, "quit() asked exactly once")
        self.assertFalse(
            self.marionette.execute_script("return Services.startup.shuttingDown;"),
            "the veto stopped the shutdown",
        )
