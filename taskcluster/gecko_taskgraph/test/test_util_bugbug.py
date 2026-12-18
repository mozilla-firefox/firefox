# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.


import os
import sys
import threading
import time

import mozunit
import pytest
import requests
from taskgraph.util import json

from gecko_taskgraph.util import bugbug
from gecko_taskgraph.util.bugbug import (
    BUGBUG_BASE_URL,
    PUSH_SCHEDULES_ENV,
    BugbugTimeoutException,
    get_session,
    push_perf_risk,
    push_schedules,
    start_push_schedules,
)


@pytest.mark.skipif(not hasattr(os, "fork"), reason="requires os.fork")
def test_forked_child_gets_fresh_session():
    session = get_session()
    pid = os.fork()
    if pid == 0:
        # Always exit, so that the child never returns into pytest.
        code = 1
        try:
            code = 0 if get_session() is not session else 1
        finally:
            os._exit(code)
    _, status = os.waitpid(pid, 0)
    assert os.waitstatus_to_exitcode(status) == 0
    assert get_session() is session


def test_group_translation(responses):
    push_schedules.cache_clear()
    branch = ("integration/autoland",)
    rev = "abcdef"
    query = f"/push/{branch}/{rev}/schedules"
    url = BUGBUG_BASE_URL + query

    responses.add(
        responses.GET,
        url,
        json={
            "groups": {
                "dom/indexedDB": 1,
                "testing/web-platform/tests/IndexedDB": 1,
                "testing/web-platform/mozilla/tests/IndexedDB": 1,
            },
            "config_groups": {
                "dom/indexedDB": ["label1", "label2"],
                "testing/web-platform/tests/IndexedDB": ["label3"],
                "testing/web-platform/mozilla/tests/IndexedDB": ["label4"],
            },
        },
        status=200,
    )

    assert push_schedules.cache_info().currsize == 0
    data = push_schedules(branch, rev)
    print(data)
    assert sorted(data["groups"]) == [
        "/IndexedDB",
        "/_mozilla/IndexedDB",
        "dom/indexedDB",
    ]
    assert data["config_groups"] == {
        "dom/indexedDB": ["label1", "label2"],
        "/IndexedDB": ["label3"],
        "/_mozilla/IndexedDB": ["label4"],
    }
    assert push_schedules.cache_info().currsize == 1

    # Value is cached.
    responses.reset()
    push_schedules(branch, rev)
    assert push_schedules.cache_info().currsize == 1


def test_run_push_schedules_query_success(responses, tmp_path):
    branch = "autoland"
    rev = "abcdef"
    url = BUGBUG_BASE_URL + f"/push/{branch}/{rev}/schedules"
    path = str(tmp_path / "result.json")

    responses.add(responses.GET, url, json={"groups": {"dom/indexedDB": 1}})

    bugbug._run_push_schedules_query(branch, rev, path)
    assert bugbug.read_push_schedules_data(path, branch, rev) == {
        "groups": {"dom/indexedDB": 1}
    }
    assert bugbug.read_push_schedules_data(path, branch, "012345") is None


def test_run_push_schedules_query_failure(responses, tmp_path):
    branch = "autoland"
    rev = "abcdef"
    url = BUGBUG_BASE_URL + f"/push/{branch}/{rev}/schedules"
    path = str(tmp_path / "result.json")

    responses.add(responses.GET, url, status=404)

    bugbug._run_push_schedules_query(branch, rev, path)
    with open(path) as fh:
        assert "error" in json.load(fh)
    assert bugbug.read_push_schedules_data(path, branch, rev) is None


def test_start_push_schedules(tmp_path, monkeypatch):
    path = str(tmp_path / "result.json")
    popen_args = []

    def fake_popen(args, **kwargs):
        popen_args.append((args, kwargs))
        return "proc"

    monkeypatch.setattr(bugbug.subprocess, "Popen", fake_popen)
    assert start_push_schedules("autoland", "abcdef", path) == "proc"
    [(args, kwargs)] = popen_args
    assert args[1:] == ["-m", "gecko_taskgraph.util.bugbug", "autoland", "abcdef", path]
    assert kwargs["env"]["PYTHONPATH"].split(os.pathsep) == sys.path


def test_read_push_schedules_data_missing(tmp_path):
    path = str(tmp_path / "result.json")
    assert bugbug.read_push_schedules_data(path, "autoland", "abcdef") is None


def test_push_schedules_timeout(responses, monkeypatch):
    push_schedules.cache_clear()
    monkeypatch.setattr(bugbug, "RETRY_TIMEOUT", 0.5)
    monkeypatch.setattr(bugbug, "RETRY_INTERVAL", 0.1)
    url = BUGBUG_BASE_URL + "/push/autoland/abcdef/schedules"
    responses.add(responses.GET, url, json={}, status=202)

    start = time.monotonic()
    with pytest.raises(BugbugTimeoutException):
        push_schedules("autoland", "abcdef")
    assert 0.4 <= time.monotonic() - start < 1
    push_schedules.cache_clear()


@pytest.fixture
def result_path(tmp_path, monkeypatch):
    push_schedules.cache_clear()
    path = tmp_path / "bugbug-push-schedules.json"
    monkeypatch.setenv(PUSH_SCHEDULES_ENV, str(path))
    monkeypatch.setattr(bugbug, "RESULT_POLL_INTERVAL", 0.01)
    yield path
    push_schedules.cache_clear()


def write_result(path, **result):
    bugbug._write_push_schedules_result(
        str(path), {"branch": "autoland", "rev": "abcdef", **result}
    )


def test_push_schedules_shared_result(responses, result_path):
    write_result(result_path, data={"groups": {"dom/indexedDB": 1}})
    assert push_schedules("autoland", "abcdef") == {"groups": {"dom/indexedDB": 1}}


def test_push_schedules_waits_for_shared_result(responses, result_path):
    timer = threading.Timer(0.2, write_result, (result_path,), {"data": {"groups": {}}})
    timer.start()
    try:
        assert push_schedules("autoland", "abcdef") == {"groups": {}}
    finally:
        timer.join()


def test_push_schedules_shared_timeout(responses, result_path):
    write_result(result_path, timeout="Timed out")
    with pytest.raises(BugbugTimeoutException):
        push_schedules("autoland", "abcdef")


@pytest.mark.parametrize(
    "result",
    (
        pytest.param({"error": "HTTPError()"}, id="error"),
        pytest.param({"rev": "012345", "data": {"groups": {}}}, id="other push"),
    ),
)
def test_push_schedules_shared_result_fallback(responses, result_path, result):
    write_result(result_path, **result)
    url = BUGBUG_BASE_URL + "/push/autoland/abcdef/schedules"
    responses.add(responses.GET, url, json={"groups": {"dom/indexedDB": 1}})
    assert push_schedules("autoland", "abcdef") == {"groups": {"dom/indexedDB": 1}}


def test_push_perf_risk(monkeypatch, responses):
    push_perf_risk.cache_clear()
    monkeypatch.setattr(time, "sleep", lambda i: None)
    url = BUGBUG_BASE_URL + "/perfregressionpredictor/predict/push/autoland/abcdef"
    prediction = {"risk_score": 0.2, "commits": [{"risk_score": 0.2}]}

    responses.add(responses.GET, url, json={"ready": False}, status=202)
    responses.add(responses.GET, url, json=prediction, status=200)

    assert push_perf_risk("autoland", "abcdef") == prediction
    assert len(responses.calls) == 2


def test_push_perf_risk_timeout(monkeypatch, responses):
    push_perf_risk.cache_clear()
    monkeypatch.setattr(bugbug, "RETRY_TIMEOUT", 0)
    url = BUGBUG_BASE_URL + "/perfregressionpredictor/predict/push/autoland/abcdef"

    responses.add(responses.GET, url, json={"ready": False}, status=202)

    with pytest.raises(BugbugTimeoutException):
        push_perf_risk("autoland", "abcdef")


class FetchedPushes(list):
    def __init__(self):
        super().__init__()
        self.missing = set()


@pytest.fixture
def previous_pushes(monkeypatch):
    """Fake the artifacts of the decision tasks of the previous pushes, returning
    the list of the pushes whose artifact was fetched. The pushes in `missing`
    have no artifact."""
    bugbug.previous_push_schedules.cache_clear()
    fetched = FetchedPushes()

    def fake_fetch(project, push_id, deadline):
        fetched.append(push_id)
        if push_id in fetched.missing:
            return None
        return {"groups": {f"push{push_id}.toml": 0.9}}

    monkeypatch.setattr(bugbug, "_fetch_decision_push_schedules", fake_fetch)
    yield fetched
    bugbug.previous_push_schedules.cache_clear()


def test_previous_push_schedules_cached(previous_pushes):
    """The previous pushes are fetched once."""
    for _ in range(2):
        data = bugbug.previous_push_schedules("autoland", 3, 3)
        assert data == {"groups": {"push1.toml": 0.9, "push2.toml": 0.9}}
    assert sorted(previous_pushes) == [1, 2]


def test_previous_push_schedules_missing_artifact(previous_pushes):
    """The pushes whose decision task didn't store bugbug's results are skipped."""
    previous_pushes.missing.add(1)
    data = bugbug.previous_push_schedules("autoland", 3, 3)
    assert data == {"groups": {"push2.toml": 0.9}}


@pytest.mark.parametrize("num_pushes", (0, 1))
def test_previous_push_schedules_no_previous_pushes(previous_pushes, num_pushes):
    assert bugbug.previous_push_schedules("autoland", 2, num_pushes) == {}
    assert previous_pushes == []


def test_previous_push_schedules_failed_request(monkeypatch, previous_pushes):
    """The pushes whose artifact couldn't be retrieved are skipped."""
    fake_fetch = bugbug._fetch_decision_push_schedules

    def failing_fetch(project, push_id, deadline):
        if push_id == 1:
            raise requests.ConnectionError("refused")
        return fake_fetch(project, push_id, deadline)

    monkeypatch.setattr(bugbug, "_fetch_decision_push_schedules", failing_fetch)
    data = bugbug.previous_push_schedules("autoland", 3, 3)
    assert data == {"groups": {"push2.toml": 0.9}}


def test_previous_push_schedules_unexpected_error(monkeypatch, previous_pushes):
    """Errors other than failures to get the artifacts aren't hidden as one."""

    def broken_fetch(project, push_id, deadline):
        raise TypeError("bug")

    monkeypatch.setattr(bugbug, "_fetch_decision_push_schedules", broken_fetch)

    with pytest.raises(TypeError):
        bugbug.previous_push_schedules("autoland", 2, 2)


INDEX_ARTIFACT_URL = (
    "https://tc.example.com/api/index/v1/task/"
    "gecko.v2.autoland.pushlog-id.42.decision/artifacts/"
    "public/bugbug-push-schedules.json"
)
QUEUE_ARTIFACT_URL = (
    "https://tc.example.com/api/queue/v1/task/abc/artifacts/"
    "public/bugbug-push-schedules.json"
)


@pytest.fixture
def decision_index(monkeypatch, responses):
    monkeypatch.setenv("TASKCLUSTER_ROOT_URL", "https://tc.example.com")
    monkeypatch.delenv("TASKCLUSTER_PROXY_URL", raising=False)
    monkeypatch.setattr(bugbug, "PREVIOUS_DECISION_RETRY_INTERVAL", 0)
    return responses


def test_fetch_decision_push_schedules(decision_index):
    decision_index.add(
        decision_index.GET, INDEX_ARTIFACT_URL, json={"groups": {"a.toml": 0.9}}
    )
    reply = bugbug._fetch_decision_push_schedules("autoland", 42, time.monotonic())
    assert reply == {"groups": {"a.toml": 0.9}}
    assert (
        decision_index.calls[0].request.req_kwargs["timeout"]
        == bugbug.PREVIOUS_DECISION_REQUEST_TIMEOUT
    )


def test_fetch_decision_push_schedules_error(decision_index):
    decision_index.add(decision_index.GET, INDEX_ARTIFACT_URL, status=403)
    with pytest.raises(requests.HTTPError):
        bugbug._fetch_decision_push_schedules("autoland", 42, time.monotonic())


def test_fetch_decision_push_schedules_unfinished(decision_index):
    """The decision task of the push is waited for until it is indexed."""
    decision_index.add(decision_index.GET, INDEX_ARTIFACT_URL, status=404)
    decision_index.add(
        decision_index.GET, INDEX_ARTIFACT_URL, json={"groups": {"a.toml": 0.9}}
    )
    deadline = time.monotonic() + 60
    reply = bugbug._fetch_decision_push_schedules("autoland", 42, deadline)
    assert reply == {"groups": {"a.toml": 0.9}}
    assert len(decision_index.calls) == 2


def test_fetch_decision_push_schedules_timeout(decision_index):
    """The push is skipped if its decision task isn't indexed by the deadline."""
    decision_index.add(decision_index.GET, INDEX_ARTIFACT_URL, status=404)
    deadline = time.monotonic() + 0.2
    assert bugbug._fetch_decision_push_schedules("autoland", 42, deadline) is None
    assert len(decision_index.calls) > 1


def test_fetch_decision_push_schedules_no_artifact(decision_index):
    """The push is skipped right away if its decision task finished without
    storing bugbug's results."""
    decision_index.add(
        decision_index.GET,
        INDEX_ARTIFACT_URL,
        status=303,
        headers={"Location": QUEUE_ARTIFACT_URL},
    )
    decision_index.add(decision_index.GET, QUEUE_ARTIFACT_URL, status=404)
    deadline = time.monotonic() + 60
    assert bugbug._fetch_decision_push_schedules("autoland", 42, deadline) is None
    assert [c.request.url for c in decision_index.calls] == [
        INDEX_ARTIFACT_URL,
        QUEUE_ARTIFACT_URL,
    ]


if __name__ == "__main__":
    mozunit.main()
