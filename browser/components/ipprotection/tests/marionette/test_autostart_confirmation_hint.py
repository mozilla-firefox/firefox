# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ipp_test_case import IPPMarionetteTestCase, page

AUTOSTART_HINT = "ip-protection-auto-on-confirmation-hint"
EXCLUDED_HINT = "confirmation-hint-ipprotection-navigated-to-excluded-site"


class TestAutostartConfirmationHint(IPPMarionetteTestCase):
    def test_vpn_active_before_first_page(self):
        self.assertEqual(self.activate_vpn(), "active")
        self.load(page("first"))
        self.assertEqual(self.hints(), [AUTOSTART_HINT])
        self.load(page("second"))
        self.assertEqual(self.hints(), [AUTOSTART_HINT], "only once per launch")

    def test_autostart_off(self):
        self.set_autostart(False)
        self.activate_vpn()
        self.load(page("first"))
        self.assertEqual(self.hints(), [])

    def test_vpn_error(self):
        self.fail_vpn()
        self.load(page("first"))
        self.assertEqual(self.hints(), [])

    def test_autostart_turned_on_after_vpn_was_active(self):
        self.set_autostart(False)
        self.activate_vpn()
        self.load(page("first"))
        self.set_autostart(True)
        self.load(page("second"))
        self.assertEqual(self.hints(), [])

    # Tests that turning autostart on mid-session does not show the hint when the
    # VPN was off for the first page and is turned on afterwards.
    def test_autostart_turned_on_after_vpn_was_off(self):
        """Catches the startup latch only being used up once the VPN is on."""
        self.set_autostart(False)
        self.load(page("first"))
        self.set_autostart(True)
        self.activate_vpn()
        self.load(page("second"))
        self.assertEqual(self.hints(), [])

    def test_excluded_first_page(self):
        """The VPN comes up after an excluded page has loaded, so only the
        exclusion hint should show, and no autostart hint afterwards."""
        # A loopback address can't be excluded, so point a real hostname at
        # Marionette's local server.
        self.marionette.set_pref("network.dns.localDomains", "example.com")
        excluded_url = self.marionette.absolute_url("test.html").replace(
            "127.0.0.1", "example.com"
        )
        self.chrome(
            """
            const [url] = args;
            const { IPPPermissionRules, IPPPrincipalRules } = imp(
              "moz-src:///toolkit/components/ipprotection/IPPSiteRuleManager.sys.mjs"
            );
            const principal = Services.scriptSecurityManager.createContentPrincipalFromOrigin(
              new URL(url).origin
            );
            IPPPermissionRules.setRule(principal, IPPPrincipalRules.EXCLUDED);
            """,
            excluded_url,
        )
        self.load(excluded_url)
        self.assertEqual(self.activate_vpn(), "active")
        self.assertEqual(self.hints(), [EXCLUDED_HINT])
        self.load(page("second"))
        self.assertEqual(self.hints(), [EXCLUDED_HINT], "no autostart hint later")

    def _first_page_hint(self, url):
        self.assertEqual(self.activate_vpn(), "active")
        self.load(url)
        self.assertEqual(self.hints(), [AUTOSTART_HINT])
        self.load(page("second"))
        self.assertEqual(self.hints(), [AUTOSTART_HINT], "only once per launch")

    def test_home_page(self):
        self._first_page_hint("about:home")

    def test_preferences_page(self):
        self._first_page_hint("about:preferences")

    def test_included_first_page(self):
        """The VPN is on for all sites, so an included first page still gets
        the autostart hint and not the included site one."""
        self.marionette.set_pref("network.dns.localDomains", "example.com")
        included_url = self.marionette.absolute_url("test.html").replace(
            "127.0.0.1", "example.com"
        )
        self.assertEqual(self.activate_vpn(), "active")
        self.chrome(
            """
            const [url] = args;
            const { IPPPermissionRules, IPPPrincipalRules } = imp(
              "moz-src:///toolkit/components/ipprotection/IPPSiteRuleManager.sys.mjs"
            );
            const principal = Services.scriptSecurityManager.createContentPrincipalFromOrigin(
              new URL(url).origin
            );
            IPPPermissionRules.setRule(principal, IPPPrincipalRules.INCLUDED);
            """,
            included_url,
        )
        self.load(included_url)
        self.assertEqual(self.hints(), [AUTOSTART_HINT])
        self.load(page("second"))
        self.assertEqual(self.hints(), [AUTOSTART_HINT], "only once per launch")
