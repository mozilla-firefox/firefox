# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json
import logging
import os
from contextlib import contextmanager


class _Recording:
    """State of the resource usage recording of the running mach command."""

    # The _Recording of the running mach command, if any.
    current = None

    def __init__(self, monitor, profile_path):
        self.monitor = monitor
        self.profile_path = profile_path
        # Directory whose files are recorded as artifact markers, when set
        # along with the profile path by the command.
        self.upload_dir = None


def set_profile_path(path):
    """Write the resource usage profile of the running mach command to the
    given path instead of the command's logs directory, and record the files
    in the same directory as artifacts in the profile. Nothing is written when
    the records are forwarded to a monitor in a parent process, but the
    artifacts are still recorded."""
    recording = _Recording.current
    if recording is None:
        return
    path = os.path.abspath(path)
    recording.upload_dir = os.path.dirname(path)
    if recording.monitor.forwarding or path == recording.profile_path:
        return
    old_path = recording.profile_path
    os.makedirs(recording.upload_dir, exist_ok=True)
    recording.monitor.start_streaming(path)
    recording.profile_path = path
    if old_path:
        try:
            os.remove(old_path)
        except OSError:
            pass


def _get_cpu_brand():
    try:
        from mozbuild.telemetry import get_cpu_brand

        return get_cpu_brand()
    except Exception:
        return None


@contextmanager
def record_resource_usage(command_context, command_name):
    """Record a resource usage profile of the system while the block runs,
    including the markers recorded in this process with SystemResourceMonitor
    methods or mach.util.resource_marker, and those forwarded by child
    processes. The profile is written to the command's logs directory, unless
    set_profile_path() is called. When a monitor in a parent process accepts
    forwarded records, e.g. run-task's, everything is forwarded to it instead.
    """
    try:
        from mozsystemmonitor.resourcemonitor import (
            FORWARD_ENV,
            SystemResourceMonitor,
        )
    except ImportError:
        yield
        return

    if _Recording.current is not None or SystemResourceMonitor.instance is not None:
        yield
        return

    monitor = SystemResourceMonitor(
        poll_interval=0.1,
        metadata={"product": f"mach {command_name}", "CPUName": _get_cpu_brand()},
    )
    monitor.start()
    if SystemResourceMonitor.instance is not monitor:
        yield
        return

    log_subdir = os.path.join("logs", command_name)
    forward_path = None
    profile_path = None
    if not monitor.forwarding:
        from mozbuild.util import construct_log_filename

        try:
            command_context._ensure_state_subdir_exists(log_subdir)
            forward_path = command_context._get_state_filename(
                construct_log_filename("resource_forward", ".jsonl"),
                subdir=log_subdir,
            )
            open(forward_path, "w").close()
            monitor.accept_forwarded(forward_path)
            os.environ[FORWARD_ENV] = forward_path
            profile_path = command_context._get_state_filename(
                construct_log_filename("profile"), subdir=log_subdir
            )
            monitor.start_streaming(profile_path)
        except Exception as e:
            command_context.log(
                logging.WARNING,
                "resource_usage",
                {"error": str(e)},
                "Resource usage profile will not be kept for this command: {error}",
            )
            profile_path = None

    recording = _Recording.current = _Recording(monitor, profile_path)
    try:
        yield
    finally:
        _Recording.current = None
        monitor.stop(upload_dir=recording.upload_dir)
        if forward_path:
            if os.environ.get(FORWARD_ENV) == forward_path:
                del os.environ[FORWARD_ENV]
            try:
                os.remove(forward_path)
            except OSError:
                pass
        if recording.profile_path:
            _write_profile(command_context, monitor, recording.profile_path)
            command_context._cleanup_old_logs(log_subdir)


def _write_profile(command_context, monitor, profile_path):
    tmp_path = profile_path + ".tmp"
    try:
        with open(tmp_path, "w", encoding="utf-8", newline="\n") as fh:
            json.dump(monitor.as_profile(), fh, separators=(",", ":"))
        os.replace(tmp_path, profile_path)
    except Exception as e:
        command_context.log(
            logging.WARNING,
            "resource_usage",
            {"error": str(e)},
            "Exception when writing resource usage profile: {error}",
        )
