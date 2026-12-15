# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import subprocess
import sys
from unittest import mock

import buildconfig
import mozunit
from mozsystemmonitor.resourcemonitor import FORWARD_ENV

from mozbuild.controller.building import BuildMonitor

CHILD = """
from mach.util import resource_marker
with resource_marker("configure", "read moz.build files"):
    pass
"""


def test_child_process_markers(tmp_path, monkeypatch):
    monkeypatch.delenv(FORWARD_ENV, raising=False)
    monkeypatch.delenv("MOZ_AUTOMATION", raising=False)
    topobjdir = tmp_path / "obj"
    topobjdir.mkdir()
    monitor = BuildMonitor(buildconfig.topsrcdir, None, None, topobjdir=topobjdir)
    monitor.init(str(tmp_path / "warnings.json"), None, mock.MagicMock())

    monitor.start_resource_recording()
    forward_path = monitor.resources.children_forward_path
    assert forward_path
    env = dict(os.environ, PYTHONPATH=os.pathsep.join(sys.path))
    env[FORWARD_ENV] = forward_path
    subprocess.run([sys.executable, "-c", CHILD], env=env, check=True)
    monitor.stop_resource_recording()

    markers = [(m[0], m[3]) for m in monitor.resources.markers]
    assert ("configure", {"type": "Text", "text": "read moz.build files"}) in markers
    assert not os.path.exists(forward_path)


if __name__ == "__main__":
    mozunit.main()
