# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

from ..reader import LogHandler


class ResourceHandler(LogHandler):
    """Handler class for recording a resource usage profile of the running
    mach command until the log shuts down, with log actions as markers."""

    def __init__(self, command_context, **kwargs):
        super().__init__(**kwargs)

        from mach.resource_usage import record_resource_usage
        from mozsystemmonitor.resourcemonitor import SystemResourceMonitor

        handler = getattr(command_context, "handler", None)
        self._recording = record_resource_usage(
            command_context, handler.name if handler else "test"
        )
        self._recording.__enter__()
        self.resources = SystemResourceMonitor

    def shutdown(self, data):
        if self._recording:
            self._recording.__exit__(None, None, None)
            self._recording = None

    def suite_start(self, data):
        self.current_suite = data.get("name")
        self.resources.begin_marker("suite", self.current_suite)

    def suite_end(self, data):
        self.resources.end_marker("suite", self.current_suite)

    def group_start(self, data):
        self.resources.begin_marker("test", data["name"])

    def group_end(self, data):
        self.resources.end_marker("test", data["name"])

    def test_start(self, data):
        self.resources.begin_test(data)

    def test_end(self, data):
        self.resources.end_test(data)

    def test_status(self, data):
        self.resources.test_status(data)

    def log(self, data):
        self.resources.test_status(data)

    def process_output(self, data):
        self.resources.test_status(data)

    def crash(self, data):
        self.resources.crash(data)

    def lsan_leak(self, data):
        self.resources.lsan_leak(data)

    def lsan_summary(self, data):
        self.resources.lsan_summary(data)

    def tsan_error(self, data):
        self.resources.tsan_error(data)

    def assertion_failure(self, data):
        self.resources.assertion_failure(data)

    def ubsan_error(self, data):
        self.resources.ubsan_error(data)

    def asan_error(self, data):
        self.resources.asan_error(data)

    def mozleak_object(self, data):
        self.resources.mozleak_object(data)

    def mozleak_total(self, data):
        self.resources.mozleak_total(data)
