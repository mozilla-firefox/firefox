# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json
import os
import subprocess
import sys
from unittest import mock

import mozunit
import pytest
from mozsystemmonitor.resourcemonitor import FORWARD_ENV, SystemResourceMonitor

from mach.resource_usage import record_resource_usage, set_profile_path

CHILD = """
from mach.util import resource_marker
with resource_marker("configure", "read moz.build files"):
    pass
"""


class FakeCommandContext:
    def __init__(self, statedir):
        self.statedir = statedir
        self.log = mock.MagicMock()

    def _ensure_state_subdir_exists(self, subdir):
        os.makedirs(os.path.join(self.statedir, subdir), exist_ok=True)

    def _get_state_filename(self, filename, subdir=None):
        return os.path.join(self.statedir, subdir or "", filename)

    def _cleanup_old_logs(self, subdir):
        pass


@pytest.fixture
def command_context(tmp_path, monkeypatch):
    monkeypatch.delenv(FORWARD_ENV, raising=False)
    return FakeCommandContext(str(tmp_path / "state"))


def marker_names(profile):
    thread = profile["threads"][0]
    strings = thread["stringArray"]
    return [strings[n] for n in thread["markers"]["name"]]


def test_profile_in_logs_dir(command_context):
    log_dir = os.path.join(command_context.statedir, "logs", "foo")
    with record_resource_usage(command_context, "foo"):
        assert SystemResourceMonitor.instance is not None
        forward_path = os.environ[FORWARD_ENV]
        assert os.path.dirname(forward_path) == log_dir
        SystemResourceMonitor.record_event("in foo")
        env = dict(os.environ, PYTHONPATH=os.pathsep.join(sys.path))
        subprocess.run([sys.executable, "-c", CHILD], env=env, check=True)

    assert SystemResourceMonitor.instance is None
    assert FORWARD_ENV not in os.environ
    assert not os.path.exists(forward_path)
    (profile_name,) = os.listdir(log_dir)
    assert profile_name.startswith("profile_log_")
    with open(os.path.join(log_dir, profile_name)) as fh:
        profile = json.load(fh)
    assert profile["meta"]["product"] == "mach foo"
    names = marker_names(profile)
    assert "Event" in names
    assert "configure" in names


def test_set_profile_path(command_context, tmp_path):
    profile_path = tmp_path / "upload" / "profile.json"
    with record_resource_usage(command_context, "foo"):
        set_profile_path(str(profile_path))

    assert os.listdir(os.path.join(command_context.statedir, "logs", "foo")) == []
    with open(profile_path) as fh:
        profile = json.load(fh)
    assert "artifact" in marker_names(profile)


def test_forwarding(command_context, tmp_path, monkeypatch):
    parent_path = tmp_path / "parent.jsonl"
    parent_path.touch()
    monkeypatch.setenv(FORWARD_ENV, str(parent_path))
    profile_path = tmp_path / "upload" / "profile.json"
    with record_resource_usage(command_context, "foo"):
        SystemResourceMonitor.record_event("in foo")
        set_profile_path(str(profile_path))

    assert os.environ[FORWARD_ENV] == str(parent_path)
    assert not os.path.exists(command_context.statedir)
    assert not profile_path.exists()
    records = [json.loads(line) for line in parent_path.read_text().splitlines()]
    assert ["event", "in foo"] == records[0][:2]


def test_nested(command_context):
    with record_resource_usage(command_context, "foo"):
        monitor = SystemResourceMonitor.instance
        with record_resource_usage(command_context, "bar"):
            assert SystemResourceMonitor.instance is monitor
        assert SystemResourceMonitor.instance is monitor

    assert os.listdir(os.path.join(command_context.statedir, "logs")) == ["foo"]


if __name__ == "__main__":
    mozunit.main()
