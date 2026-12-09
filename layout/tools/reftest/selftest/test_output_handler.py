# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json
import os
import sys

import mozunit
import pytest
from mozlog.structuredlog import StructuredLogger

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import output  # noqa: E402

TEST = "a/a.html == a/a-ref.html"


@pytest.fixture
def handler(request, monkeypatch):
    # A debug build would import fix_stacks, which is not there.
    monkeypatch.setattr(output, "get_stack_fixer_function", lambda *args: None)
    logger = StructuredLogger(request.node.name)
    handler = output.OutputHandler(logger, None)
    handler.records = []
    logger.add_handler(handler.records.append)
    return handler


def feed(handler, **record):
    handler(json.dumps(record).encode())


def test_unfinished_test_gets_a_result(handler):
    feed(handler, action="test_start", test=TEST)
    assert handler.is_test_running

    handler.end_running_test("CRASH", "application terminated with exit code 1")

    assert not handler.is_test_running
    test_end = handler.records[-1]
    assert test_end["action"] == "test_end"
    assert test_end["test"] == TEST
    assert test_end["status"] == "CRASH"
    assert test_end["expected"] == "PASS"
    assert test_end["message"] == "application terminated with exit code 1"


def test_finished_test_keeps_its_result(handler):
    feed(handler, action="test_start", test=TEST)
    feed(handler, action="test_end", test=TEST, status="PASS")

    handler.end_running_test("CRASH", "application terminated with exit code 1")

    assert [r["action"] for r in handler.records] == ["test_start", "test_end"]
    assert handler.records[-1]["status"] == "PASS"


def test_unfinished_suite_is_ended(handler):
    feed(handler, action="suite_start", tests={"a/reftest.list": [TEST]})

    handler.end_running_suite()

    assert [r["action"] for r in handler.records] == ["suite_start", "suite_end"]
    assert handler.records[-1]["extra"]["results"] == {"UnexpectedFail": 1}


def test_finished_suite_is_not_ended_twice(handler):
    feed(handler, action="suite_start", tests={"a/reftest.list": [TEST]})
    feed(handler, action="suite_end")

    handler.end_running_suite()

    assert [r["action"] for r in handler.records] == ["suite_start", "suite_end"]


if __name__ == "__main__":
    mozunit.main()
