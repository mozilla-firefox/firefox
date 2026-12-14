# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""
Add AB tasks, which run a perf test for two Firefox builds back to back on one
machine, so that machine-to-machine differences affect the comparison less.

Each task with a `supports_ab_profiles` attribute gets two AB tasks: one that runs the base build first (label and symbol suffix
"-ab") and one that runs the new build first ("-ba"). Running both orders
equally often keeps the machine warming up during the task from favouring one
build.

For now, both sides run this push's build, which makes an A/A comparison: it
shows how much the two sides of an AB task differ when the builds are the same.

The tasks run ``raptor_ab_script.py``; see ``mozharness/mozilla/testing/raptor_ab.py``.
"""

import json
from copy import deepcopy

from taskgraph.transforms.base import TransformSequence
from taskgraph.util.treeherder import join_symbol, split_symbol

from gecko_taskgraph.util.perftest import use_raptor_ab_script

transforms = TransformSequence()

ORDERS = {"-ab": ["base", "new"], "-ba": ["new", "base"]}


def ab_mode(attributes):
    if attributes.get("supports_ab_profiles"):
        return "profiles"
    return None


def make_ab_task(task, suffix, order):
    mode = ab_mode(task["attributes"])
    task = deepcopy(task)
    task["label"] += suffix
    task["run-on-projects"] = []

    attributes = task["attributes"]
    del attributes[f"supports_ab_{mode}"]
    attributes["ab_task"] = mode

    runs = {
        "base": {"browser": "firefox", "description": "the same build"},
        "new": {"browser": "firefox", "description": "this push's build"},
    }
    worker = task["worker"]
    worker["env"]["RAPTOR_AB_CONFIG"] = json.dumps({"order": order, "runs": runs})
    worker["command"] = use_raptor_ab_script(worker["command"])
    # The task's allowance already has headroom over how long one run takes,
    # so doubling it covers the second run.
    worker["max-run-time"] *= 2

    # Like the symbols of the tasks they derive from, an AB profiles task's
    # symbol ends in "-p".
    group, symbol = split_symbol(task["treeherder"]["symbol"])
    task["treeherder"]["symbol"] = join_symbol(
        group, f"{symbol.removesuffix('-p')}{suffix}-p"
    )
    task["description"] = (
        f"AB {mode}, base: {runs['base']['description']}, "
        f"new: {runs['new']['description']}, run order: {','.join(order)}. "
        + task["description"]
    )
    return task


@transforms.add
def add_ab_tasks(config, tasks):
    tasks = list(tasks)
    # Derive the new tasks before yielding any task: the transforms after this
    # one modify the yielded tasks in place.
    ab_tasks = [
        make_ab_task(task, suffix, order)
        for task in tasks
        if ab_mode(task["attributes"])
        for suffix, order in ORDERS.items()
    ]
    yield from tasks
    yield from ab_tasks
