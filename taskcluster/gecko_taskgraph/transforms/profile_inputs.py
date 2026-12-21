# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""
Derive the tasks collecting a profile for the shippable builds from these
builds and from the tasks profiling them, so that their code stays the same as
the code the profile is applied to.
"""

from taskgraph.transforms.base import TransformSequence

from gecko_taskgraph.transforms.reproducible import DROPPED_ATTRIBUTES, DROPPED_ENV

cs_instrumented_build = TransformSequence()
cs_profile = TransformSequence()


def make_unshipped_copy(task, description, symbol, perfherder_option):
    """Turn the definition of a shippable build into one of a build that isn't
    shipped, and doesn't report to the Perfherder series of the original."""
    task["description"] += f" ({description})"
    attributes = task.setdefault("attributes", {})
    for attr in DROPPED_ATTRIBUTES:
        attributes.pop(attr, None)
    task.pop("index", None)
    env = task["worker"]["env"]
    for var in DROPPED_ENV:
        env.pop(var, None)
    env["PERFHERDER_EXTRA_OPTIONS"] = perfherder_option
    task["treeherder"]["symbol"] = symbol
    task["run-on-projects"] = []


@cs_instrumented_build.add
def make_cs_instrumented_builds(config, tasks):
    """Instrument the builds that use a context-sensitive profile, on top of
    their regular profile."""
    for task in tasks:
        if not task.pop("use-cs-pgo", False):
            continue
        use_pgo = task.pop("use-pgo")
        profile = task["name"] if use_pgo is True else use_pgo
        make_unshipped_copy(
            task,
            "context-sensitive PGO instrumented",
            "Bpgo(cs-instr)",
            "cs-instrumented",
        )
        task["mozconfig"]["variant"] = "cs-profile-generate"
        task.setdefault("dependencies", {})["generate-profile"] = (
            f"generate-profile-{profile}"
        )
        task.setdefault("fetches", {})["generate-profile"] = ["profdata.tar.xz"]
        task["worker"]["env"].update({
            "DISABLE_CLANG_PLUGIN": "1",
            # LTO linkage needs more open files than the default from run-task.
            "MOZ_LIMIT_NOFILE": "8192",
        })
        # The instrumented LTO link of libxul doesn't print anything for more
        # than the default 40 minutes.
        task["run"].setdefault("extra-config", {})["max_build_output_timeout"] = 3600
        yield task


@cs_profile.add
def make_cs_profiles(config, tasks):
    """Profile the context-sensitive instrumented builds like the regular
    instrumented builds."""
    for task in tasks:
        if (
            f"cs-instrumented-build-{task['name']}"
            not in config.kind_dependencies_tasks
        ):
            continue
        task["description"] += " (context-sensitive)"
        task.pop("index", None)
        task["treeherder"]["symbol"] = "Bpgo(cs-run)"
        yield task
