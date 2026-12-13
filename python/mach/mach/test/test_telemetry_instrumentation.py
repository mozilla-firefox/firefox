# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import shutil
import sys
import tempfile
import time
import unittest
from concurrent.futures import Future
from pathlib import Path
from unittest.mock import Mock, PropertyMock, patch

from mach_initialize import _finalize_telemetry_glean
from mozboot.mozconfig import MozconfigFindException
from mozbuild.base import MozbuildObject
from mozbuild.mozconfig import MozconfigLoadException

from mach.telemetry import MACH_METRICS_PATH, report_invocation_metrics
from mach.telemetry_interface import GleanTelemetry

TOPSRCDIR = Path(__file__).parent.parent.parent.parent.parent
BUILD_DIR = TOPSRCDIR / "build"

sys.path.insert(0, str(BUILD_DIR))


class TestMachTelemetryInstrumentation(unittest.TestCase):
    """Test suite for mach telemetry instrumentation using Glean SDK."""

    def setUp(self):
        """Set up test environment with temporary directories."""
        self.temp_dir = tempfile.mkdtemp()
        self.data_dir = Path(self.temp_dir) / "glean"
        self.data_dir.mkdir(exist_ok=True)

        self.addCleanup(self._cleanup_environment)

    def _cleanup_environment(self):
        """Clean up temporary directories."""
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_mach_telemetry_instrumentation(self):
        """Test that mach telemetry properly records data using the actual instrumentation."""
        from glean.config import Configuration

        # upload_enabled=True is required to enable metrics collection, we set
        # server_endpoint to invalid.local to prevent any data leakage
        config = Configuration(server_endpoint="http://invalid.local")
        telemetry = GleanTelemetry(
            upload_enabled=True, data_dir=self.data_dir, configuration=config
        )

        command_name = "test-command"
        start_time_ns = time.monotonic_ns()

        report_invocation_metrics(telemetry, command_name)
        time.sleep(0.001)

        metrics = telemetry.metrics(MACH_METRICS_PATH)

        # Verify command was recorded
        command_value = metrics.mach.command.test_get_value()
        self.assertIsNotNone(
            command_value,
            "Command should be recorded by report_invocation_metrics",
        )
        self.assertEqual(command_name, command_value)

        system_metrics_future = Future()
        system_metrics_future.set_result({
            "cpu_brand": "Test CPU",
            "distro": "TestOS",
            "distro_version": "1.0",
            "vscode_terminal": False,
            "ssh_connection": False,
            "vscode_running": False,
            "is_employee": False,
            "fleet_running": None,
            "crowdstrike_running": None,
            "psutil_stats": (True, 8, 4, 16 * 1024 * 1024 * 1024),
        })

        # Mock the submit method to prevent actual submission
        # so we can verify the metrics before they get submitted
        original_submit = telemetry.submit
        telemetry.submit = Mock()

        # Call the _finalize_telemetry_glean used by mach which will stop duration,
        # set success, collect system metrics, and submit (mocked out)
        _finalize_telemetry_glean(
            telemetry=telemetry,
            is_bootstrap=False,
            success=True,
            start_time_ns=start_time_ns,
            system_metrics_future=system_metrics_future,
        )

        # Verify some of the metrics that _finalize_telemetry_glean should have set
        final_duration = metrics.mach.duration.test_get_value()
        self.assertIsNotNone(
            final_duration,
            "Duration should be set after _finalize_telemetry_glean stops the timer",
        )
        self.assertGreater(
            final_duration,
            0,
            "Duration should be > 0 after timer was stopped by _finalize_telemetry_glean",
        )

        success_value = metrics.mach.success.test_get_value()
        self.assertTrue(
            success_value, "Success should be set by _finalize_telemetry_glean"
        )

        moz_automation_value = metrics.mach.moz_automation.test_get_value()
        self.assertIsNotNone(moz_automation_value, "moz_automation should be set")

        system_metrics = metrics.mach.system
        self.assertEqual("Test CPU", system_metrics.cpu_brand.test_get_value())
        self.assertEqual("TestOS", system_metrics.distro.test_get_value())
        self.assertEqual("1.0", system_metrics.distro_version.test_get_value())
        self.assertFalse(system_metrics.ssh_connection.test_get_value())
        self.assertIsNone(system_metrics.fleet_running.test_get_value())
        self.assertEqual(8, system_metrics.logical_cores.test_get_value())
        self.assertEqual(4, system_metrics.physical_cores.test_get_value())
        self.assertEqual(
            16 * 1024 * 1024 * 1024, system_metrics.memory.test_get_value().sum
        )

        # Verify submit was called (albeit mocked)
        telemetry.submit.assert_called_once_with(False)

        # Restore original submit method for ping verification test
        telemetry.submit = original_submit

        ping_submitted = False
        metrics_available_during_submit = False

        def verify_ping_submission(reason):
            nonlocal ping_submitted, metrics_available_during_submit
            cmd_value = metrics.mach.command.test_get_value()
            dur_value = metrics.mach.duration.test_get_value()
            success_value = metrics.mach.success.test_get_value()
            moz_auto_value = metrics.mach.moz_automation.test_get_value()

            ping_submitted = True
            metrics_available_during_submit = (
                cmd_value is not None
                and dur_value is not None
                and success_value is not None
                and moz_auto_value is not None
            )

        telemetry._pings.usage.test_before_next_submit(verify_ping_submission)
        telemetry.submit(True)

        self.assertTrue(
            ping_submitted,
            "Ping submission should have been detected by test_before_next_submit",
        )
        self.assertTrue(
            metrics_available_during_submit,
            "All metrics should be accessible during ping submission",
        )

    def test_report_invocation_metrics_mozconfig_error(self):
        for error in (
            MozconfigFindException("Missing mozconfig"),
            MozconfigLoadException("mozconfig", "Bad exit code"),
        ):
            with self.subTest(error=type(error).__name__):
                telemetry = Mock()
                metrics = telemetry.metrics.return_value
                instance = Mock()
                type(instance).topobjdir = PropertyMock(side_effect=error)

                with patch.object(
                    MozbuildObject, "from_environment", return_value=instance
                ):
                    report_invocation_metrics(telemetry, "build")

                metrics.mach.command.set.assert_called_once_with("build")
                metrics.mach.argv.set.assert_not_called()


if __name__ == "__main__":
    unittest.main()
