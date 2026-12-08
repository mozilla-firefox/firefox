# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.


from ..cli import BaseTryParser
from ..push import generate_try_task_config, push_to_try


class EmptyParser(BaseTryParser):
    name = "empty"
    task_configs = [
        "artifact",
        "chemspill-prio",
        "disable-pgo",
        "env",
        "extensions",
        "gecko-profile",
        "pernosco",
        "pushdate",
        "routes",
        "target-tasks-method",
        "worker-overrides",
    ]


def run(
    metrics,
    message="{msg}",
    try_config_params=None,
    stage_changes=False,
    dry_run=False,
    write_task_config=False,
    closed_tree=False,
    push_to_vcs=False,
):
    msg = 'No try selector specified, use "Add New Jobs" to select tasks.'
    if try_config_params and (method := try_config_params.get("target_tasks_method")):
        msg = f"Selecting tasks with the '{method}' target method."

    return push_to_try(
        "empty",
        message.format(msg=msg),
        metrics,
        try_task_config=generate_try_task_config("empty", [], params=try_config_params),
        stage_changes=stage_changes,
        dry_run=dry_run,
        write_task_config=write_task_config,
        closed_tree=closed_tree,
        push_to_vcs=push_to_vcs,
    )
