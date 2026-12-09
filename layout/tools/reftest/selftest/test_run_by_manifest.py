# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import sys
from types import SimpleNamespace

import mozunit
import pytest
from mozlog.structuredlog import StructuredLogger

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import runreftest  # noqa: E402

MANIFEST_A = "file:///tests/a/reftest.list"
MANIFEST_B = "file:///tests/b/reftest.list"


@pytest.fixture
def reftest(request):
    # Only runSerialTests runs for real: no Firefox is started, the test list
    # and the browser run of each manifest are mocked, and the state the
    # harness would otherwise set up from the command line is set by hand.
    reftest = runreftest.RefTest("reftest")
    reftest.log = StructuredLogger(request.node.name)
    reftest.records = []
    reftest.log.add_handler(reftest.records.append)
    reftest.outputHandler = SimpleNamespace(results={})
    reftest.getGtkTheme = lambda: ""
    reftest.gtkTheme = ""
    reftest.getActiveTests = lambda manifests, options: [
        {
            "manifest": MANIFEST_A,
            "manifestID": "a/reftest.list",
            "identifier": "a.html",
        },
        {
            "manifest": MANIFEST_B,
            "manifestID": "b/reftest.list",
            "identifier": "b.html",
        },
    ]
    reftest.options = SimpleNamespace(
        debugger=None,
        timeout=300,
        symbolsPath=None,
        suite="reftest",
    )
    return reftest


def test_browser_launch_is_attributed_to_its_manifest(reftest):
    """Crashes before a manifest's first test are logged with that manifest's
    group and name, not with what the previous manifest left behind."""
    launches = []

    def run_app(options, tests, **kwargs):
        launches.append((reftest.lastTestSeen, reftest.currentManifestID))
        # Leave behind what a test of this manifest would, like a test that
        # was running when the browser crashed.
        reftest.lastTestSeen = tests[-1]["identifier"]
        return 1

    reftest.runApp = run_app

    reftest.runSerialTests([], reftest.options)

    assert launches == [
        ("a/reftest.list", "a/reftest.list"),
        ("b/reftest.list", "b/reftest.list"),
    ]


def test_group_and_suite_are_ended_when_the_run_aborts(reftest):
    def run_app(options, tests, **kwargs):
        raise OSError("no connection")

    reftest.runApp = run_app

    with pytest.raises(OSError):
        reftest.runSerialTests([], reftest.options)

    assert [r["action"] for r in reftest.records] == [
        "suite_start",
        "group_start",
        "log",
        "group_end",
        "suite_end",
    ]


if __name__ == "__main__":
    mozunit.main()
