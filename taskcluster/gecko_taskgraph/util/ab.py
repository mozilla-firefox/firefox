# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""Find the builds that AB tasks compare.

An AB task runs a perf test for two builds back to back on one machine. Both
the AB tasks of the browsertime kind and the ab-tasks actions read where a task
gets the build under test from, and look up the matching build of a base push.

On a push from `mach try perf --ab`, try_task_config's "ab" names the base
push's revision. The base push's decision task creates the base builds, so this
push's decision task waits for it and records the build task ids in the
parameters, where the AB tasks' transform finds them. Recording them also lets
`./mach taskgraph` reproduce this push's graph from its parameters.
"""

import json
import logging
import re
import time

from taskcluster.exceptions import TaskclusterRestFailure
from taskgraph.util.taskcluster import get_artifact

from .taskgraph import find_decision_task

logger = logging.getLogger(__name__)

# What the native profilers look for in MOZ_FETCHES_DIR, on every platform.
SYMBOLS_ARTIFACT_NAME = "target.crashreporter-symbols.zip"

ARTIFACT_REFERENCE = re.compile(r"^<([^/>]+)/(.+)>$")
TASK_REFERENCE = re.compile(r"^<([^/>]+)>$")
FULL_REVISION = re.compile(r"^[0-9a-f]{40}$")

# The base push is pushed first, so its decision task has usually finished by
# the time this one gets here. Leave plenty of the decision task's maxRunTime
# for the rest of its work.
BASE_DECISION_TIMEOUT = 10 * 60
POLL_INTERVAL = 15


def build_references(label, env):
    """Where a task gets the build under test and its symbols from.

    Both are task-references in the task's environment, `env`, so reading them
    avoids hardcoding artifact paths that differ per platform: target.zip on
    Windows, target.tar.xz on Linux, target.dmg on macOS.

    Returns the name of the dependency that provides them, the installer's
    artifact path and the symbols' artifact path.
    """
    extra_config = json.loads(env["EXTRA_MOZHARNESS_CONFIG"]["artifact-reference"])
    match = ARTIFACT_REFERENCE.match(extra_config["installer_url"])
    if not match:
        raise Exception(
            f"Cannot tell which task provides {label}'s installer: "
            f"{extra_config['installer_url']!r}. AB tasks need the installer "
            "to come from a task in this push."
        )
    installer_upstream, installer_artifact = match.groups()

    fetches = json.loads(env["MOZ_FETCHES"]["task-reference"])
    symbols = [f for f in fetches if f["artifact"].endswith(SYMBOLS_ARTIFACT_NAME)]
    if not symbols:
        raise Exception(
            f"{label} does not fetch {SYMBOLS_ARTIFACT_NAME}, so its profiles "
            "would not be symbolicated."
        )
    match = TASK_REFERENCE.match(symbols[0]["task"])
    if not match:
        raise Exception(
            f"Cannot tell which task provides {label}'s symbols: "
            f"{symbols[0]['task']!r}."
        )
    symbols_upstream = match.group(1)

    if installer_upstream != symbols_upstream:
        raise Exception(
            f"{label} takes its installer from {installer_upstream} but its "
            f"symbols from {symbols_upstream}. AB tasks assume one task "
            "provides both, which holds on desktop but not on Android."
        )

    return installer_upstream, installer_artifact, symbols[0]["artifact"]


def check_full_revision(revision):
    # The index only knows full revisions, so anything else would only fail
    # once waiting for the base push's decision task times out.
    if not isinstance(revision, str) or not FULL_REVISION.match(revision):
        raise Exception(
            f"The base revision {revision!r} is not a full 40-character revision hash."
        )


def base_push_tasks(graph_config, project, revision, timeout=0):
    """Return the label-to-taskid mapping of the base push's decision task.

    The index lists a decision task only once it has finished, so this waits
    for up to `timeout` seconds for that.
    """
    check_full_revision(revision)
    head_rev_param = "{}head_rev".format(graph_config["project-repo-param-prefix"])
    deadline = time.monotonic() + timeout
    while True:
        try:
            decision_task_id = find_decision_task(
                {"project": project, head_rev_param: revision}, graph_config
            )
            return get_artifact(decision_task_id, "public/label-to-taskid.json")
        except TaskclusterRestFailure as e:
            if e.status_code != 404 and (e.status_code or 0) < 500:
                raise
            if time.monotonic() >= deadline:
                waited = f" within {timeout // 60} minutes" if timeout else ""
                raise Exception(
                    f"Found no finished decision task for revision {revision} "
                    f"on {project}{waited}. Check the revision and the project, "
                    "and wait for the base push's decision task to finish."
                ) from e
        logger.info(f"Waiting for the decision task of the base push {revision}.")
        time.sleep(POLL_INTERVAL)


def resolve_ab_base_builds(parameters, graph_config):
    """Record the base push's build task ids in try_task_config's "ab"."""
    config = parameters["try_task_config"].get("ab")
    if not config or "base-builds" in config:
        return
    project = config.get("base-project") or parameters["project"]
    revision = config.get("base-revision")
    label_to_taskid = base_push_tasks(
        graph_config, project, revision, timeout=BASE_DECISION_TIMEOUT
    )
    config["base-builds"] = {
        label: task_id
        for label, task_id in label_to_taskid.items()
        if label.startswith("build-")
    }
    logger.info(
        f"Base builds of the AB tasks, from {revision} on {project}: "
        f"{config['base-builds']}"
    )
