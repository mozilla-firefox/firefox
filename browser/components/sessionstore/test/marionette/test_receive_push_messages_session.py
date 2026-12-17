# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json
import os
import subprocess
import sys
import time

# add this directory to the path
sys.path.append(os.path.dirname(__file__))
from session_store_test_case import SessionStoreTestCase

FINAL_WRITE_CHECKPOINT = "sessionstore-final-state-write-complete"


class TestReceivePushMessagesSession(SessionStoreTestCase):
    def setUp(self, startup_page=1):
        super().setUp(
            startup_page=startup_page,
            include_private=False,
            resume_from_crash=True,
        )

    def set_push_prefs(self, total_timeout_ms=5000):
        self.marionette.instance.profile.set_preferences(
            {
                "dom.push.enabled": True,
                "dom.push.connection.enabled": True,
                "dom.push.serverURL": "ws://127.0.0.1:9/",
                "app.backgroundNotifications.receivePushMessages.perMessageTimeoutMs": 1000,
                "app.backgroundNotifications.receivePushMessages.totalTimeoutMs": total_timeout_ms,
            },
            filename="user.js",
        )

    def run_push_run(self):
        """Runs Firefox with --receive-push-messages and waits for it to exit."""
        profile = self.marionette.instance.profile
        self.set_push_prefs()
        subprocess.run(
            [
                self.marionette.instance.binary,
                "--receive-push-messages",
                "-wait-for-browser",
                "-no-remote",
                "-profile",
                profile.profile,
            ],
            check=True,
            timeout=120,
        )
        self.wait_for_profile_unlock(profile.profile)

    def wait_for_profile_unlock(self, profile_path, timeout=120):
        """The launched process may restart itself, so wait for the lock."""
        lock = os.path.join(profile_path, "parent.lock")
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                with open(lock, "a"):
                    return
            except PermissionError:
                time.sleep(0.5)
        self.fail("The push run did not release the profile")

    def checkpoints_path(self):
        return os.path.join(
            self.marionette.instance.profile.profile, "sessionCheckpoints.json"
        )

    def read_checkpoints(self):
        with open(self.checkpoints_path()) as f:
            return json.load(f)

    def wait_for_checkpoints(self, condition, message, timeout=60):
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                checkpoints = self.read_checkpoints()
                if condition(checkpoints):
                    return checkpoints
            except (OSError, ValueError):
                pass
            time.sleep(0.5)
        self.fail(message)

    def remove_final_write_checkpoint(self):
        checkpoints = self.read_checkpoints()
        self.assertIn(FINAL_WRITE_CHECKPOINT, checkpoints)
        del checkpoints[FINAL_WRITE_CHECKPOINT]
        with open(self.checkpoints_path(), "w") as f:
            json.dump(checkpoints, f)

    def quit_and_run_push_run(self, crash=False):
        self.wait_for_windows(
            self.all_windows, "Not all requested windows have been opened"
        )
        self.marionette.quit()
        if crash:
            self.remove_final_write_checkpoint()
        session_run = self.read_checkpoints()
        self.run_push_run()
        self.assertEqual(
            self.read_checkpoints(),
            {
                **session_run,
                "receive-push-messages": True,
                "receive-push-messages-quit": True,
            },
            "A push run only adds its marks to the checkpoints",
        )
        self.marionette.start_session()
        self.marionette.set_context("chrome")

    def availability_telemetry(self):
        self.wait_for_fog()
        events = self.marionette.execute_script(
            """
            return Glean.sessionRestore.startupSessionAvailability.testGetValue();
            """
        )
        self.assertEqual(len(events), 1, "Session availability is recorded once")
        return events[0]["extra"]

    def assert_previous_push_run_quit(self, previous_shutdown):
        telemetry = self.availability_telemetry()
        self.assertEqual(telemetry["previous_push_run"], "quit")
        self.assertEqual(telemetry["previous_shutdown"], previous_shutdown)
        self.assertNotIn("receive_push_messages", telemetry)

    def previous_session_crashed(self):
        return self.marionette.execute_async_script(
            """
            let [resolve] = arguments;
            const { SessionStartup } = ChromeUtils.importESModule(
                "moz-src:///browser/components/sessionstore/SessionStartup.sys.mjs"
            );
            SessionStartup.onceInitialized.then(() =>
                resolve(SessionStartup.previousSessionCrashed)
            );
            """
        )

    def assert_no_crash(self):
        self.assertFalse(
            self.previous_session_crashed(),
            "A push run after a clean quit should not look like a crash",
        )
        self.assertEqual(
            len(self.marionette.window_handles),
            1,
            "about:sessionrestore should not have opened a tab",
        )

    def test_clean_quit_then_push_run(self):
        self.quit_and_run_push_run()
        self.assert_no_crash()
        self.assert_previous_push_run_quit("clean")

    def test_crash_then_push_run(self):
        self.quit_and_run_push_run(crash=True)
        self.assertTrue(
            self.previous_session_crashed(),
            "A push run should not hide a real crash",
        )
        self.assert_previous_push_run_quit("final_state_write_incomplete")

    def test_push_run_opens_window_then_clean_quit(self):
        """Opening a window makes a push run write its own checkpoints."""
        self.wait_for_windows(
            self.all_windows, "Not all requested windows have been opened"
        )
        self.marionette.quit()
        # Keep the push run alive until the window opens.
        self.set_push_prefs(total_timeout_ms=60000)

        saved_args = self.marionette.instance.app_args
        try:
            self.marionette.instance.app_args = ["--receive-push-messages"]
            self.marionette.instance.start()
            self.wait_for_checkpoints(
                lambda c: c.get("receive-push-messages"),
                "The push run should add its mark",
            )
            # Sent to the running push run, which opens a window.
            subprocess.run(
                [
                    self.marionette.instance.binary,
                    "-profile",
                    self.marionette.instance.profile.profile,
                    "about:blank",
                ],
                check=True,
                timeout=120,
            )
            self.marionette.raise_for_port()
            self.marionette.start_session()
            self.wait_for_checkpoints(
                lambda c: (
                    "receive-push-messages" not in c
                    and c.get("browser-window-before-show")
                ),
                "Opening a window should replace the marks with the run's own checkpoints",
            )
            self.marionette.quit()
        finally:
            self.marionette.instance.app_args = saved_args

        self.assertIn(
            FINAL_WRITE_CHECKPOINT,
            self.read_checkpoints(),
            "A push run that opened a window writes its final state",
        )

        self.marionette.start_session()
        self.marionette.set_context("chrome")
        self.assertFalse(
            self.previous_session_crashed(),
            "A push run that opened a window and quit should not look like a crash",
        )
        telemetry = self.availability_telemetry()
        self.assertNotIn("previous_push_run", telemetry)
        self.assertEqual(telemetry["previous_shutdown"], "clean")


class TestReceivePushMessagesRestore(TestReceivePushMessagesSession):
    def setUp(self):
        super().setUp(startup_page=3)

    def test_clean_quit_then_push_run(self):
        self.quit_and_run_push_run()
        self.wait_for_windows(
            self.test_windows,
            "Windows from before the push run should have been restored",
        )

    test_crash_then_push_run = None
    test_push_run_opens_window_then_clean_quit = None
