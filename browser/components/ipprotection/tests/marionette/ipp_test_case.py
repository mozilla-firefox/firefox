# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
from urllib.parse import quote

from marionette_harness import MarionetteTestCase

AUTOSTART_PREF = "browser.ipProtection.autoStartEnabled"
AUTOSTART_FEATURE_PREF = "browser.ipProtection.features.autoStart"

# Every chrome snippet runs inside an async function with `args` available,
# plus these helpers.
PRELUDE = """
const { setTimeout } = ChromeUtils.importESModule(
  "resource://gre/modules/Timer.sys.mjs"
);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 10000) => {
  for (let i = 0; i < ms / 100; i++) {
    if (await fn()) {
      return true;
    }
    await sleep(100);
  }
  return false;
};
const imp = url => ChromeUtils.importESModule(url);
const ipp = {
  service: () => imp("moz-src:///toolkit/components/ipprotection/IPProtectionService.sys.mjs"),
  proxy: () => imp("moz-src:///toolkit/components/ipprotection/IPPProxyManager.sys.mjs"),
};
"""


def page(text):
    return "data:text/html;charset=utf-8," + quote(f"<title>{text}</title>{text}")


class IPPMarionetteTestCase(MarionetteTestCase):
    """Starts each test in a fresh browser process, so the once-per-launch
    startup hint has not been used, and installs the in-tree dummy auth
    provider."""

    def setUp(self):
        super().setUp()
        self.marionette.restart(clean=True, in_app=False)
        self.marionette.set_pref(AUTOSTART_FEATURE_PREF, True)
        self.set_autostart(True)
        self.marionette.set_context("chrome")
        self.marionette.restart()  # Because we've set autostart - now we need a clean start
        self.install_vpn()

    def _modules_dir(self):
        path = os.path.abspath(self.marionette.bin)
        while path != os.path.dirname(path):
            path = os.path.dirname(path)
            for tests_dir in ("_tests", "tests"):
                modules = os.path.join(path, tests_dir, "modules")
                if os.path.isdir(os.path.join(modules, "ipprotection")):
                    return modules
        self.fail("could not find the testing modules from " + self.marionette.bin)

    def chrome(self, body, *args):
        result = self.marionette.execute_async_script(
            """
            const resolve = arguments[arguments.length - 1];
            const args = Array.from(arguments).slice(0, -1);
            (async () => {
              try {
                resolve({ ok: await (async () => {"""
            + PRELUDE
            + body
            + """
                })() });
              } catch (e) {
                resolve({ error: String(e) + "\\n" + (e && e.stack) });
              }
            })();
            """,
            script_args=list(args),
            script_timeout=60000,
        )
        if "error" in result:
            self.fail(result["error"])
        return result.get("ok")

    def install_vpn(self):
        """Installs the dummy provider, seeds a proxy pass and a server list
        and spies on ConfirmationHint.show. The VPN stays off and signed out
        of any entitlement until activate_vpn()."""
        self.chrome(
            """
            const [modulesDir] = args;
            const res = Services.io
              .getProtocolHandler("resource")
              .QueryInterface(Ci.nsIResProtocolHandler);
            if (!res.hasSubstitution("testing-common")) {
              let dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
              dir.initWithPath(modulesDir);
              res.setSubstitution("testing-common", Services.io.newFileURI(dir));
            }
            Services.prefs.setBoolPref("browser.ipProtection.enabled", true);

            const { IPPDummyAuthProvider } = imp(
              "resource://testing-common/ipprotection/IPPDummyAuthProvider.sys.mjs"
            );
            const { IPProtectionActivator } = imp(
              "moz-src:///toolkit/components/ipprotection/IPProtectionActivator.sys.mjs"
            );
            const { ProxyPass, ProxyUsage } = imp(
              "moz-src:///toolkit/components/ipprotection/GuardianTypes.sys.mjs"
            );
            IPProtectionActivator.addHelpers(IPPDummyAuthProvider.helpers);
            IPProtectionActivator.setupHelpers();
            IPProtectionActivator.setAuthProvider(IPPDummyAuthProvider);

            const now = Math.floor(Date.now() / 1000);
            const enc = o => btoa(JSON.stringify(o));
            const jwt = [
              enc({ alg: "HS256", typ: "JWT" }),
              enc({
                iat: now + 1, nbf: now, exp: now + 86400,
                sub: "proxy-pass-user-42", aud: "guardian-proxy", iss: "vpn.mozilla.org",
              }),
              "signature",
            ].join(".");
            IPPDummyAuthProvider.setProxyPass({
              status: 200,
              error: undefined,
              pass: new ProxyPass(jwt),
              usage: new ProxyUsage(
                "5368709120", "4294967296",
                new Date(Date.now() + 86400000).toISOString()
              ),
            });

            const { RemoteSettings } = imp(
              "resource://services-settings/remote-settings.sys.mjs"
            );
            const { IPProtectionServerlist } = imp(
              "moz-src:///toolkit/components/ipprotection/IPProtectionServerlist.sys.mjs"
            );
            const client = RemoteSettings("vpn-serverlist");
            await client.db.clear();
            await client.db.create({
              name: "United States",
              code: "US",
              cities: [{
                name: "Test City",
                code: "TC",
                servers: [{ hostname: "test1.example.com", port: 443, quarantined: false }],
              }],
            });
            await client.db.importChanges({}, Date.now());
            await IPProtectionServerlist.maybeFetchList(true);

            window.__hints = [];
            const realShow = window.ConfirmationHint.show.bind(window.ConfirmationHint);
            window.ConfirmationHint.show = (anchor, id, options) => {
              window.__hints.push(id);
              return realShow(anchor, id, options);
            };
            return await waitFor(() => document.getElementById("ipprotection-button"));
            """,
            self._modules_dir(),
        )

    def set_autostart(self, value):
        self.marionette.set_pref(AUTOSTART_PREF, value)

    def activate_vpn(self):
        """Signs in, then connects the VPN the way an autostart does."""
        return self.chrome(
            """
            const { IPPDummyAuthProvider } = imp(
              "resource://testing-common/ipprotection/IPPDummyAuthProvider.sys.mjs"
            );
            const { Entitlement } = imp(
              "moz-src:///toolkit/components/ipprotection/GuardianTypes.sys.mjs"
            );
            const { IPProtectionService } = ipp.service();
            const { IPPProxyManager } = ipp.proxy();
            IPPDummyAuthProvider.simulateSignIn(true);
            IPPDummyAuthProvider.setEntitlement(
              new Entitlement({ subscribed: false, uid: 42, maxBytes: "0" })
            );
            IPProtectionService.updateState();
            await waitFor(() => IPProtectionService.state === "ready");
            IPPProxyManager.start(false);
            await waitFor(() => IPPProxyManager.state === "active");
            await sleep(500);
            return IPPProxyManager.state;
            """
        )

    def fail_vpn(self):
        self.chrome(
            """
            const { IPPProxyManager, ERRORS } = ipp.proxy();
            IPPProxyManager.setErrorState(ERRORS.NETWORK);
            await sleep(500);
            """
        )

    def load(self, url):
        self.chrome(
            """
            const [url] = args;
            gBrowser.selectedBrowser.fixupAndLoadURIString(url, {
              triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
            });
            await waitFor(
              () =>
                gBrowser.selectedBrowser.currentURI.spec == url &&
                !gBrowser.selectedBrowser.webProgress.isLoadingDocument
            );
            await sleep(500);
            """,
            url,
        )

    def hints(self):
        return self.chrome("return window.__hints;")
