# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json

import pytest
from mozunit import main
from taskgraph.util.taskcluster import get_root_url

from gecko_taskgraph.transforms.ab_tasks import task_transforms, transforms

LABEL = "test-linux2404-64-shippable/opt-browsertime-benchmark-firefox-speedometer3"
BUILD = "build-linux64-shippable/opt"
BASE_REVISION = "ba5eba5e" * 5
SYMBOLS_FETCH = {
    "artifact": "public/build/target.crashreporter-symbols.zip",
    "task": "<build>",
}


@pytest.fixture(autouse=True)
def root_url(monkeypatch):
    # get_artifact_url caches the root URL, which other tests set themselves.
    monkeypatch.setenv("TASKCLUSTER_ROOT_URL", "https://tc.example.com")
    monkeypatch.delenv("TASKCLUSTER_PROXY_URL", raising=False)
    get_root_url.cache_clear()
    yield
    get_root_url.cache_clear()


def make_task(attributes, symbol="Btime(sp3)", fetches=(SYMBOLS_FETCH,)):
    return {
        "label": LABEL,
        "description": "Raptor speedometer3",
        "attributes": {"raptor_try_name": "speedometer3", **attributes},
        "run-on-projects": ["autoland-only"],
        "dependencies": {"build": BUILD},
        "treeherder": {"symbol": symbol},
        "worker": {
            "max-run-time": 2100,
            "env": {
                "EXTRA_MOZHARNESS_CONFIG": {
                    "artifact-reference": json.dumps({
                        "installer_url": "<build/public/build/target.tar.xz>"
                    })
                },
                "MOZ_FETCHES": {"task-reference": json.dumps(list(fetches))},
            },
            "command": [["python3", "mozharness/scripts/raptor_script.py", "--cfg"]],
        },
    }


def params(ab=None):
    return {"project": "try", "try_task_config": {"ab": ab} if ab else {}}


def ab_config(task):
    return json.loads(task["worker"]["env"]["RAPTOR_AB_CONFIG"])


def test_adds_both_orders(run_transform):
    original = make_task({"supports_ab_profiles": True}, symbol="Btime(sp3-p)")
    tasks = {
        t["label"]: t for t in run_transform(transforms, [original], params=params())
    }

    assert set(tasks) == {LABEL, f"{LABEL}-ab", f"{LABEL}-ba"}
    assert "ab_task" not in tasks[LABEL]["attributes"]
    for suffix, order in (("-ab", ["base", "new"]), ("-ba", ["new", "base"])):
        task = tasks[f"{LABEL}{suffix}"]
        assert task["run-on-projects"] == []
        assert task["attributes"]["ab_task"] == "profiles"
        assert "supports_ab_profiles" not in task["attributes"]
        assert task["attributes"]["raptor_try_name"] == "speedometer3"
        assert task["treeherder"]["symbol"] == f"Btime(sp3{suffix}-p)"
        assert task["worker"]["max-run-time"] == 4200
        assert (
            task["worker"]["command"][0][1] == "mozharness/scripts/raptor_ab_script.py"
        )
        config = ab_config(task)
        assert config["order"] == order
        # Without a base push, both sides run this push's build.
        assert "installer_url" not in config["runs"]["base"]


def test_base_build_from_another_push(run_transform):
    p = params({"base-revision": BASE_REVISION, "base-builds": {BUILD: "basebuildtid"}})
    tasks = list(
        run_transform(transforms, [make_task({"supports_ab_profiles": True})], params=p)
    )
    ab = next(t for t in tasks if t["label"].endswith("-ab"))
    base = ab_config(ab)["runs"]["base"]
    assert base["description"] == "ba5eba5eba5e (try)"
    assert base["installer_url"].endswith(
        "/task/basebuildtid/artifacts/public/build/target.tar.xz"
    )
    assert base["symbols_url"].endswith(
        "/task/basebuildtid/artifacts/public/build/target.crashreporter-symbols.zip"
    )

    final = {
        "label": ab["label"],
        "attributes": ab["attributes"],
        "dependencies": ab["dependencies"],
        "task": {},
    }
    (final,) = run_transform(task_transforms, [final], params=p)
    assert final["task"]["dependencies"] == ["basebuildtid"]


def test_base_push_without_the_build(run_transform):
    p = params({"base-revision": BASE_REVISION, "base-builds": {}})
    tasks = list(
        run_transform(transforms, [make_task({"supports_ab_profiles": True})], params=p)
    )
    ab = next(t for t in tasks if t["label"].endswith("-ab"))
    assert (
        ab_config(ab)["runs"]["base"]["error"] == f"The base push has no {BUILD} task."
    )


def test_no_symbols_fetch(run_transform):
    task = make_task({"supports_ab_profiles": True}, fetches=())
    with pytest.raises(Exception, match="does not fetch"):
        list(run_transform(transforms, [task], params=params()))


if __name__ == "__main__":
    main()
