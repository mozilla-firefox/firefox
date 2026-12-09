# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import mozlog

from telemetry_harness.fog_ping_server import FOGPingServer
from telemetry_harness.testcase import TelemetryTestCase


class FOGTestCase(TelemetryTestCase):
    """Base testcase class for project FOG."""

    def __init__(self, *args, **kwargs):
        """Initialize the test case and create a ping server."""
        super().__init__(*args, **kwargs)
        self._logger = mozlog.get_default_logger(component="FOGTestCase")

    def setUp(self, *args, **kwargs):
        """Set up the test case and create a FOG ping server.

        This test is skipped if the build doesn't support FOG.
        """
        super().setUp(*args, **kwargs)

        with self.marionette.using_context(self.marionette.CONTEXT_CHROME):
            fog_android = self.marionette.execute_script(
                "return AppConstants.MOZ_GLEAN_ANDROID;"
            )

        if fog_android:
            # Before we skip this test, we need to quit marionette and the ping
            # server created in TelemetryTestCase by running tearDown
            super().tearDown(*args, **kwargs)
            self.skipTest("FOG is only initialized when not in an Android build.")

        self.fog_ping_server = FOGPingServer(
            self.testvars["server_root"], "http://localhost:0"
        )
        self.fog_ping_server.start()

        self._logger.info(
            f"Submitting to FOG ping server at {self.fog_ping_server.url}"
        )

        self.marionette.enforce_gecko_prefs({
            "telemetry.fog.test.localhost_port": self.fog_ping_server.port,
            # Enable FOG logging. 5 means "Verbose". See
            # https://source.firefox.dev/docs/xpcom/logging.html
            # for details.
            "logging.config.clear_on_startup": False,
            "logging.config.sync": True,
            "logging.fog::*": 5,
            "logging.fog_control::*": 5,
            "logging.glean::*": 5,
            "logging.glean_core::*": 5,
            # Slow down the user inactivity timeout (bug 1690728)
            "dom.events.user_interaction_interval": 60000,
        })

    def tearDown(self, *args, **kwargs):
        super().tearDown(*args, **kwargs)
        self.fog_ping_server.stop()
