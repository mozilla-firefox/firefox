# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

from marionette_driver import Wait
from marionette_harness.marionette_test import MarionetteTestCase


class TestPingSubmitted(MarionetteTestCase):
    def setUp(self):
        super().setUp()

        self.marionette.set_context(self.marionette.CONTEXT_CHROME)

        self.marionette.enforce_gecko_prefs({
            "datareporting.healthreport.uploadEnabled": True,
            "telemetry.fog.test.localhost_port": 3000,
            "browser.search.log": True,
        })
        # The recorder is initialized asynchronously from a startup idle task,
        # even when the preference is on by default. An event recorded before
        # then isn't counted towards the startup ping, so wait for it.
        script = """
            let [outerResolve] = arguments;
            (async () => {
                const { SERPCategorizationRecorder } = ChromeUtils.importESModule(
                    "moz-src:///browser/components/search/SERPCategorization.sys.mjs"
                );
                let isRecorderInitialized = () =>
                    Array.from(
                        Services.obs.enumerateObservers("user-interaction-active")
                    ).some(o => (o.wrappedJSObject ?? o) === SERPCategorizationRecorder);
                if (isRecorderInitialized()) {
                    return;
                }
                let inited = new Promise(innerResolve => {
                    Services.obs.addObserver(function callback() {
                        Services.obs.removeObserver(callback, "categorization-recorder-init");
                        innerResolve();
                    }, "categorization-recorder-init");
                });
                Services.prefs.setBoolPref("browser.search.serpEventTelemetryCategorization.enabled", true);
                await inited;
            })().then(outerResolve);
        """
        self.marionette.execute_async_script(script)

        self.wait_for_fog()

    def wait_for_fog(self):
        # Glean's blocking test APIs (testGetValue) park the main thread
        # forever if Glean is still pre-init, and FOG is initialized from a
        # startup idle task, so it can lag the point where the browser reports
        # itself started up. Wait for it before reading any metric.
        Wait(self.marionette, timeout=60).until(
            lambda _: self.marionette.execute_script(
                """
                return Services.fog.initialized;
                """
            ),
            message="FOG should be initialized before reading Glean metrics.",
        )

    def test_ping_submit_on_start(self):
        # Record an event for the ping to eventually submit.
        self.marionette.execute_script(
            """
            const { SERPCategorizationRecorder } = ChromeUtils.importESModule("moz-src:///browser/components/search/SERPCategorization.sys.mjs");
            SERPCategorizationRecorder.recordCategorizationTelemetry({
                organic_category: "3",
                organic_num_domains: "1",
                organic_num_inconclusive: "0",
                organic_num_unknown: "0",
                sponsored_category: "4",
                sponsored_num_domains: "2",
                sponsored_num_inconclusive: "0",
                sponsored_num_unknown: "0",
                mappings_version: "1",
                app_version: "124",
                channel: "nightly",
                region: "US",
                partner_code: "ff",
                provider: "example",
                tagged: "true",
                num_ads_clicked: "0",
                num_ads_hidden: "0",
                num_ads_loaded: "2",
                num_ads_visible: "2",
            });
                """
        )

        Wait(self.marionette, timeout=60).until(
            lambda _: self.marionette.execute_script(
                """
            return (Glean.serp.categorization.testGetValue()?.length ?? 0) == 1;
                """
            ),
            message="Should have recorded a SERP categorization event before restart.",
        )

        self.marionette.restart(clean=False, in_app=True)

        self.wait_for_fog()

        Wait(self.marionette, timeout=60).until(
            lambda _: self.marionette.execute_script(
                """
            return (Glean.serp.categorization.testGetValue()?.length ?? 0) == 0;
                """
            ),
            message="SERP categorization should have been sent some time after restart.",
        )
