# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json

from mozunit import main

from gecko_taskgraph.transforms.ab_tasks import transforms

LABEL = "test-linux2404-64-shippable/opt-browsertime-benchmark-firefox-speedometer3"
BUILD = "build-linux64-shippable/opt"
SYMBOLS_FETCH = {
    "artifact": "public/build/target.crashreporter-symbols.zip",
    "task": "<build>",
}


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


def ab_config(task):
    return json.loads(task["worker"]["env"]["RAPTOR_AB_CONFIG"])


def test_adds_both_orders(run_transform):
    original = make_task({"supports_ab_profiles": True}, symbol="Btime(sp3-p)")
    tasks = {t["label"]: t for t in run_transform(transforms, [original])}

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


if __name__ == "__main__":
    main()
