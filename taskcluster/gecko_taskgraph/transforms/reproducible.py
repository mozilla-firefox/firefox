# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""
Generate a "reproduced" copy of each task with the ``reproducible`` attribute.

The copy runs the same work as its original, so that the ``diffoscope`` kind
can compare the artifacts of both and catch reproducibility regressions. The
copy is named after the original, with ``-reproduced`` appended before the
build type: ``linux64-shippable/opt`` yields
``linux64-shippable-reproduced/opt``. Both the original and the copy publish
the hashes of their Rust artifacts, for diffoscope to compare too.

The copy differs from the original only where it must not act as a shippable
task: it publishes no shippable index routes, carries none of the attributes
that make release tasks depend on it, and skips the work whose output
diffoscope does not compare (test packages and full symbols).
"""

from taskgraph.transforms.base import TransformSequence
from taskgraph.util.copy import deepcopy
from taskgraph.util.treeherder import add_suffix

transforms = TransformSequence()

DROPPED_ATTRIBUTES = (
    "reproducible",
    "shippable",
    "enable-full-crashsymbols",
    "skip-verify-test-packaging",
    "upload-generated-sources",
)

DROPPED_ENV = (
    "MOZ_AUTOMATION_PACKAGE_TESTS",
    "MOZ_ENABLE_FULL_SYMBOLS",
)


def reproduced_name(name):
    """Return the name, or label, of the reproduced copy of a task."""
    base, sep, rest = name.partition("/")
    return f"{base}-reproduced{sep}{rest}"


@transforms.add
def add_reproduced_tasks(config, tasks):
    for task in tasks:
        reproducible = task.get("attributes", {}).get("reproducible")
        if reproducible:
            env = task.setdefault("worker", {}).setdefault("env", {})
            env["MOZ_RUST_ARTIFACT_HASHES"] = "1"
        reproduced = deepcopy(task) if reproducible else None
        yield task
        if not reproduced:
            continue

        name = reproduced["name"]
        reproduced["name"] = reproduced_name(name)
        if "description" in reproduced:
            reproduced["description"] += " (reproduced)"

        if reproduced.get("use-pgo") is True:
            reproduced["use-pgo"] = name

        attributes = reproduced["attributes"]
        for attr in DROPPED_ATTRIBUTES:
            attributes.pop(attr, None)

        index = reproduced.get("index")
        if index:
            index.pop("type", None)
            index["job-name"] = reproduced["name"].replace("/", "-")

        treeherder = reproduced.get("treeherder")
        if treeherder and "symbol" in treeherder:
            treeherder["symbol"] = add_suffix(treeherder["symbol"], "repr")

        # Limited to trunk until bug 1596350 is fixed, and not on autoland
        # (bug 1599197).
        reproduced["run-on-projects"] = ["mozilla-central", "comm-central"]

        env = reproduced.get("worker", {}).get("env")
        if env is not None:
            for var in DROPPED_ENV:
                env.pop(var, None)
            options = env.get("PERFHERDER_EXTRA_OPTIONS", "").split()
            env["PERFHERDER_EXTRA_OPTIONS"] = " ".join(options + ["repr"])
        yield reproduced
