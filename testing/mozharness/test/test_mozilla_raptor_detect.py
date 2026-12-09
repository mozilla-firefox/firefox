# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import http.client
import json
import urllib.error
import urllib.parse

import mozunit
import pytest
from mozharness.mozilla.testing import raptor_detect
from mozharness.mozilla.testing.raptor_detect import (
    DetectBaseBuildError,
    DetectBaseBuildFinder,
    NoPreviousRunError,
)

ROOT_URL = "https://tc.example.com"
QUEUE = f"{ROOT_URL}/api/queue/v1/task"
TEST_LABEL = (
    "test-linux2404-64-shippable/opt-browsertime-benchmark-firefox-speedometer3"
)
BUILD_LABEL = "build-linux64-shippable/opt"


def installer_url(task_id):
    return f"{QUEUE}/{task_id}/artifacts/public/build/target.tar.xz"


def make_task(task_id, project, build_task_id, head_rev="head", group="decision"):
    return {
        "taskGroupId": group,
        "metadata": {"name": TEST_LABEL},
        "tags": {"project": project},
        "payload": {
            "env": {
                "GECKO_HEAD_REV": head_rev,
                "EXTRA_MOZHARNESS_CONFIG": json.dumps({
                    "installer_url": installer_url(build_task_id)
                }),
            }
        },
    }


class FakeServices:
    """Stands in for the Taskcluster queue, and the Treeherder API."""

    def __init__(self, tasks, pushes, jobs):
        self.tasks = tasks
        self.pushes = pushes
        self.jobs = jobs
        self.revisions = {}
        self.job_queries = []

    def fetch(self, url):
        parsed = urllib.parse.urlparse(url)
        params = dict(urllib.parse.parse_qsl(parsed.query))
        parts = parsed.path.strip("/").split("/")

        if url.startswith(QUEUE):
            return self.tasks[parts[-1]]

        project, endpoint = parts[2], parts[3]
        if endpoint == "push":
            if len(parts) > 4:
                default = f"{project}-rev-{parts[4]}"
                return {"revision": self.revisions.get((project, parts[4]), default)}
            revision = params.get("revision") or params.get("commit_revision")
            push_id = self.pushes.get((project, revision))
            return {"results": [{"id": push_id}] if push_id else []}

        self.job_queries.append((project, params))
        results = []
        for job in self.jobs:
            if job["project"] != project:
                continue
            if job["job_type_name"] != params["job_type_name"]:
                continue
            if job.get("result", "success") != params["result"]:
                continue
            if "push_id__lt" in params and job["push_id"] >= int(params["push_id__lt"]):
                continue
            if "push_id__gte" in params and not (
                int(params["push_id__gte"])
                <= job["push_id"]
                <= int(params["push_id__lte"])
            ):
                continue
            results.append(job)
        return {"results": results}


def job(project, label, push_id, task_id, start=0, **kwargs):
    return {
        "project": project,
        "job_type_name": label,
        "push_id": push_id,
        "task_id": task_id,
        "start_timestamp": start,
        **kwargs,
    }


def find(services, task_id="current", build_task_id="current-build"):
    return DetectBaseBuildFinder(
        task_id, installer_url(build_task_id), root_url=ROOT_URL, fetch=services.fetch
    ).find()


def test_trunk_uses_build_of_previous_run():
    services = FakeServices(
        tasks={
            "current": make_task("current", "autoland", "current-build"),
            "previous": make_task(
                "previous", "autoland", "previous-build", head_rev="previous-rev"
            ),
        },
        pushes={("autoland", "head"): 100},
        jobs=[
            job("autoland", TEST_LABEL, 90, "older"),
            job("autoland", TEST_LABEL, 97, "previous-first-run", start=1),
            job("autoland", TEST_LABEL, 97, "previous", start=2),
            job("autoland", TEST_LABEL, 98, "failed", result="testfailed"),
            # Retriggers on the same push, and later pushes test the same or a
            # newer build so they can't be used as a base.
            job("autoland", TEST_LABEL, 100, "retrigger"),
            job("autoland", TEST_LABEL, 103, "newer"),
            job("mozilla-central", TEST_LABEL, 99, "other-project"),
            job("autoland", "some-other-test", 99, "other-test"),
        ],
    )

    build = find(services)

    assert build["installer_url"] == installer_url("previous-build")
    assert build["task_id"] == "previous"
    assert build["project"] == "autoland"
    assert build["revision"] == "previous-rev"


def test_trunk_uses_revision_known_to_treeherder():
    # Tasks that get the Git repository have its commit as their head revision.
    tasks = {
        "current": make_task("current", "autoland", "current-build", "git-head"),
        "previous": make_task("previous", "autoland", "previous-build", "git-previous"),
    }
    tasks["current"]["payload"]["env"]["MOZ_SOURCE_CHANGESET"] = "head"
    tasks["previous"]["payload"]["env"]["MOZ_SOURCE_CHANGESET"] = "previous-rev"
    services = FakeServices(
        tasks=tasks,
        pushes={("autoland", "head"): 100},
        jobs=[job("autoland", TEST_LABEL, 97, "previous")],
    )

    build = find(services)

    assert build["task_id"] == "previous"
    assert build["revision"] == "previous-rev"


def test_trunk_widens_search_for_previous_run():
    services = FakeServices(
        tasks={"current": make_task("current", "autoland", "current-build")},
        pushes={("autoland", "head"): 100},
        jobs=[],
    )

    with pytest.raises(NoPreviousRunError, match="has not run successfully"):
        find(services)

    assert len(services.job_queries) == 3
    since = [params["start_time__gt"] for _, params in services.job_queries]
    assert since == sorted(since, reverse=True)


def test_trunk_without_push():
    services = FakeServices(
        tasks={"current": make_task("current", "autoland", "current-build")},
        pushes={},
        jobs=[],
    )
    with pytest.raises(DetectBaseBuildError, match="no push was found"):
        find(services)


def try_services(pushes, jobs):
    return FakeServices(
        tasks={
            "current": make_task("current", "try", "current-build"),
            "decision": {"payload": {"env": {"GECKO_BASE_REV": "base"}}},
            "current-build": {"metadata": {"name": BUILD_LABEL}},
        },
        pushes=pushes,
        jobs=jobs,
    )


def test_try_uses_closest_trunk_build():
    services = try_services(
        pushes={("autoland", "base"): 200, ("mozilla-central", "base"): 260},
        jobs=[
            job("autoland", BUILD_LABEL, 190, "autoland-far"),
            job("autoland", BUILD_LABEL, 203, "autoland-after"),
            job("autoland", BUILD_LABEL, 196, "autoland-before"),
            job("autoland", BUILD_LABEL, 200, "autoland-failed", result="busted"),
            job("mozilla-central", BUILD_LABEL, 265, "central-near"),
            job("autoland", "build-linux64/opt", 200, "other-build"),
        ],
    )

    build = find(services)

    assert build["installer_url"] == installer_url("autoland-after")
    assert build["project"] == "autoland"
    assert build["revision"] == "autoland-rev-203"
    assert not build["exact"]


def test_try_tells_when_build_is_of_base_revision():
    services = try_services(
        pushes={("autoland", "base"): 200},
        jobs=[job("autoland", BUILD_LABEL, 200, "exact")],
    )
    services.revisions = {("autoland", "200"): "base"}

    build = find(services)

    assert build["task_id"] == "exact"
    assert build["exact"]


def test_try_logs_when_the_revision_of_the_build_is_unknown():
    services = try_services(
        pushes={("autoland", "base"): 200},
        jobs=[job("autoland", BUILD_LABEL, 200, "exact")],
    )

    def fetch(url):
        if "/push/200/" in url:
            raise urllib.error.URLError("unreachable")
        return services.fetch(url)

    messages = []
    build = DetectBaseBuildFinder(
        "current",
        installer_url("current-build"),
        root_url=ROOT_URL,
        fetch=fetch,
        log=messages.append,
    ).find()

    assert build["task_id"] == "exact"
    assert build["revision"] is None
    assert not build["exact"]
    assert any("unreachable" in message for message in messages)


def test_too_many_jobs_to_pick_from(monkeypatch):
    monkeypatch.setattr(raptor_detect, "MAX_JOBS", 2)
    services = try_services(
        pushes={("autoland", "base"): 200},
        jobs=[
            job("autoland", BUILD_LABEL, 199, "before"),
            job("autoland", BUILD_LABEL, 201, "after"),
        ],
    )
    with pytest.raises(DetectBaseBuildError, match="too many"):
        find(services)


def test_try_prefers_older_build_when_as_close():
    services = try_services(
        pushes={("autoland", "base"): 200},
        jobs=[
            job("autoland", BUILD_LABEL, 204, "after"),
            job("autoland", BUILD_LABEL, 196, "before"),
        ],
    )
    assert find(services)["task_id"] == "before"


def test_try_uses_project_the_base_revision_landed_on():
    # The autoland push merged the base revision from mozilla-central, so its
    # build holds more than the base revision even though it's part of it.
    services = try_services(
        pushes={("mozilla-central", "base"): 200, ("autoland", "base"): 260},
        jobs=[
            job("autoland", BUILD_LABEL, 260, "autoland-merge"),
            job("autoland", BUILD_LABEL, 201, "autoland-unrelated"),
            job("mozilla-central", BUILD_LABEL, 150, "central-before"),
        ],
    )

    build = find(services)

    assert build["installer_url"] == installer_url("central-before")
    assert build["project"] == "mozilla-central"
    assert build["revision"] == "mozilla-central-rev-150"


def test_try_falls_back_to_other_project():
    services = try_services(
        pushes={("mozilla-central", "base"): 200, ("autoland", "base"): 260},
        jobs=[job("autoland", BUILD_LABEL, 262, "autoland-merge")],
    )

    build = find(services)

    assert build["installer_url"] == installer_url("autoland-merge")
    assert build["project"] == "autoland"


def test_try_widens_search_for_build():
    services = try_services(
        pushes={("mozilla-central", "base"): 10000},
        jobs=[job("mozilla-central", BUILD_LABEL, 8000, "central-far")],
    )

    assert find(services)["task_id"] == "central-far"
    assert len(services.job_queries) == 2


def test_try_without_trunk_build():
    services = try_services(pushes={("autoland", "base"): 200}, jobs=[])
    with pytest.raises(DetectBaseBuildError, match="no build-linux64-shippable/opt"):
        find(services)


def test_try_with_unknown_base_revision():
    services = try_services(pushes={}, jobs=[])
    with pytest.raises(DetectBaseBuildError, match="no push was found for base"):
        find(services)


def test_try_with_installer_outside_of_a_task():
    services = try_services(pushes={("autoland", "base"): 200}, jobs=[])
    finder = DetectBaseBuildFinder(
        "current",
        "https://example.com/target.tar.xz",
        root_url=ROOT_URL,
        fetch=services.fetch,
    )
    with pytest.raises(DetectBaseBuildError, match="not a task artifact"):
        finder.find()


def test_fetch_json_retries_dropped_connections(monkeypatch):
    class Response:
        def __init__(self, body):
            self.body = body

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def read(self):
            if isinstance(self.body, Exception):
                raise self.body
            return self.body

    bodies = [http.client.IncompleteRead(b""), ConnectionResetError(), b'{"a": 1}']
    monkeypatch.setattr(
        raptor_detect.urllib.request,
        "urlopen",
        lambda request, timeout: Response(bodies.pop(0)),
    )

    assert raptor_detect.fetch_json("https://example.com", sleeptime=0) == {"a": 1}
    assert not bodies


def test_outside_of_a_task():
    with pytest.raises(DetectBaseBuildError, match="not running in a task"):
        DetectBaseBuildFinder(None, installer_url("build")).find()


if __name__ == "__main__":
    mozunit.main()
