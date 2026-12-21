# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""
Marionette tests for `--private-window` (with no URL)

Test handing of --private-window command line arg on initial startup.
The runtime path is covered by
browser/base/content/test/browser-tabs/browser_tab_title.js.
"""

import copy
import json
import os

from marionette_driver import Wait
from marionette_harness import MarionetteTestCase

AUTOSTART_PREF = "browser.privatebrowsing.autostart"


class PrivateWindowCLIStartupTestCase(MarionetteTestCase):
    """Shared helpers to restart with `--private-window` on the command line."""

    def setUp(self):
        super().setUp()
        self.orig_args = copy.copy(self.marionette.instance.app_args)

    def tearDown(self):
        self.marionette.instance.app_args = self.orig_args
        # Wipe prefs set through enforce_gecko_prefs
        self.marionette.restart(clean=True, in_app=False)
        super().tearDown()

    def restart_with_private_window(self, save_window_size=False):
        """Restart with `--private-window` on the command line.

        If `save_window_size` is true, a window size is saved in the profile
        first, which is needed for the early blank window to be shown."""
        if save_window_size:
            with self.marionette.using_context("chrome"):
                self.marionette.execute_script(
                    """
                    const attrs = { width: "1200", height: "800", screenX: "10", screenY: "10" };
                    for (const [attr, value] of Object.entries(attrs)) {
                      Services.xulStore.setValue(
                        AppConstants.BROWSER_CHROME_URL, "main-window", attr, value
                      );
                    }
                    """
                )
        self.marionette.quit()
        self.marionette.instance.app_args = self.orig_args + ["--private-window"]
        self.marionette.start_session()

    def initial_window_state(self):
        with self.marionette.using_context("chrome"):
            Wait(self.marionette, timeout=self.marionette.timeout.page_load).until(
                lambda _: self.marionette.execute_script(
                    """
                    const win = Services.wm.getMostRecentWindow("navigator:browser");
                    if (!win?.gBrowser) {
                      return false;
                    }
                    return (
                      !win.gBrowser.selectedBrowser.webProgress.isLoadingDocument &&
                      !!win.gBrowser.selectedTab.label
                    );
                    """
                ),
                message="startup window finished loading its initial tab",
            )
            return self.marionette.execute_script(
                """
                const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
                  "resource://gre/modules/PrivateBrowsingUtils.sys.mjs"
                );
                const win = Services.wm.getMostRecentWindow("navigator:browser");
                return {
                  isPrivate: PrivateBrowsingUtils.isWindowPrivate(win),
                  tabCount: win.gBrowser.tabs.length,
                  uri: win.gBrowser.selectedBrowser.currentURI.spec,
                  documentURI: win.gBrowser.selectedBrowser.documentURI?.spec,
                  label: win.gBrowser.selectedTab.label,
                };
                """
            )


class TestPrivateWindowCLIStartup(PrivateWindowCLIStartupTestCase):
    def start_with_private_window(self, autostart):
        """Restart with `autostart` written into the profile and
        `--private-window` on the startup command line."""
        self.marionette.enforce_gecko_prefs({AUTOSTART_PREF: autostart})
        self.restart_with_private_window()

    def test_permanent_private_browsing(self):
        """In permanent private browsing every window is already private, so
        `--private-window` must open the regular
        startup page instead of about:privatebrowsing."""
        self.start_with_private_window(True)
        state = self.initial_window_state()

        self.assertTrue(state["isPrivate"], msg="startup window should be private")
        self.assertEqual(state["tabCount"], 1)

        self.assertEqual(
            state["uri"],
            "about:blank",
            msg="should open the regular startup page, not about:privatebrowsing",
        )
        self.assertEqual(state["label"], "New Tab")

    def test_per_window_private_browsing(self):
        """Without permanent private browsing, `--private-window` still opens
        about:privatebrowsing at startup."""
        self.start_with_private_window(False)
        state = self.initial_window_state()

        self.assertTrue(state["isPrivate"], msg="startup window should be private")
        self.assertEqual(state["tabCount"], 1)
        self.assertEqual(state["uri"], "about:privatebrowsing")
        self.assertEqual(state["label"], "New Private Tab")


class TestPrivateWindowCLIStartupDisabled(PrivateWindowCLIStartupTestCase):
    """`--private-window` when the DisablePrivateBrowsing policy is active."""

    save_window_size = False

    def setUp(self):
        super().setUp()
        caps = self.marionette.session_capabilities
        with self.marionette.using_context("chrome"):
            nightly = self.marionette.execute_script(
                "return AppConstants.NIGHTLY_BUILD;"
            )
        # Bug 2104543: the early blank window opened for --private-window
        # is reused as the startup window even though private browsing is
        # disabled, so the startup window ends up private.
        expect_failure = self.uses_early_blank_window(
            caps["platformName"], nightly, caps["moz:headless"]
        )
        # tearDown only runs if setUp succeeds, so nothing that can fail may
        # come after writing the policies. `self.expected` is set afterwards
        # because it turns setUp errors into expected failures.
        self.created_distribution_dir = None
        self.policies_file = self.write_policies({"DisablePrivateBrowsing": True})
        if expect_failure:
            self.expected = "fail"

    def tearDown(self):
        try:
            if self.policies_file:
                os.remove(self.policies_file)
                self.policies_file = None
            if self.created_distribution_dir:
                os.rmdir(self.created_distribution_dir)
                self.created_distribution_dir = None
        finally:
            super().tearDown()

    def write_policies(self, policies):
        """Write `policies` to policies.json in the distribution directory.

        Write directly to the distribution path because
        `browser.policies.alternatePath` is only honored when Cu.isInAutomation
        is true or in Nightly, and Marionette does not set the pref that enables
        Cu.isInAutomation."""
        with self.marionette.using_context("chrome"):
            distribution_dir = self.marionette.execute_script(
                'return Services.dirsvc.get("XREAppDist", Ci.nsIFile).path;'
            )

        path = os.path.join(distribution_dir, "policies.json")
        self.assertFalse(
            os.path.exists(path),
            msg=f"{path} already exists, possibly left over from an earlier run",
        )

        if not os.path.isdir(distribution_dir):
            os.makedirs(distribution_dir)
            self.created_distribution_dir = distribution_dir
        try:
            with open(path, "w") as f:
                json.dump({"policies": policies}, f)
        except Exception:
            if os.path.exists(path):
                os.remove(path)
            if self.created_distribution_dir:
                os.rmdir(self.created_distribution_dir)
                self.created_distribution_dir = None
            raise
        return path

    def uses_early_blank_window(self, platform, nightly, headless):
        # Only on Linux does the profile end up with a saved window size without
        # extra work
        return platform == "linux" and nightly and not headless

    def test_private_browsing_disabled(self):
        """A private window cannot be opened, so `--private-window` opens a normal
        window loading about:privatebrowsing, which the policy blocks with an
        error page explaining that private browsing is unavailable."""
        self.restart_with_private_window(save_window_size=self.save_window_size)
        state = self.initial_window_state()

        self.assertFalse(state["isPrivate"], msg="startup window should not be private")
        self.assertEqual(state["tabCount"], 1)
        self.assertEqual(state["uri"], "about:privatebrowsing")
        self.assertTrue(
            state["documentURI"].startswith("about:neterror?e=blockedByPolicy"),
            msg=f"{state['documentURI']} should be the blocked-by-policy error page",
        )


class TestPrivateWindowCLIStartupDisabledSavedWindowSize(
    TestPrivateWindowCLIStartupDisabled
):
    """Same as `TestPrivateWindowCLIStartupDisabled`, but with a window size
    saved in the profile so that the early blank window is shown wherever
    `browser.startup.blankWindow` is enabled."""

    save_window_size = True

    def uses_early_blank_window(self, platform, nightly, headless):
        return (platform == "linux" and nightly) or platform == "windows"
