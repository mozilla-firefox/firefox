# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.


import io
import os
from functools import partial
from unittest import mock

import pytest
import requests
from mozunit import main
from taskcluster.exceptions import TaskclusterConnectionError, TaskclusterRestFailure
from taskgraph.util import json

from gecko_taskgraph.actions import backfill
from gecko_taskgraph.actions.backfill import (
    _is_perf_task,
    _lower_priority,
    _raise_priority,
    add_task_with_original_manifests,
    backfill_action,
    backfill_modifier,
    failing_groups_symbol,
    get_failing_groups,
    groups_run_standalone,
    input_for_support_action,
)

here = os.path.abspath(os.path.dirname(__file__))


@pytest.mark.parametrize(
    "current,max_priority,expected",
    [
        ("high", "very-low", "very-low"),
        ("low", "very-low", "very-low"),
        ("very-low", "very-low", "very-low"),
        ("lowest", "very-low", "lowest"),
        (None, "very-low", "very-low"),
        ("high", "unknown", "high"),
    ],
)
def test_lower_priority(current, max_priority, expected):
    assert _lower_priority(current, max_priority) == expected


@pytest.mark.parametrize(
    "current,max_priority,expected",
    [
        ("very-low", "high", "low"),
        ("medium", "high", "high"),
        ("high", "high", "high"),
        ("very-high", "high", "very-high"),
    ],
)
def test_raise_priority(current, max_priority, expected):
    assert _raise_priority(current, max_priority) == expected


@pytest.mark.parametrize(
    "kind,attributes,expected_perf",
    [
        ("test", {"unittest_suite": "talos"}, True),
        ("browsertime", {"unittest_suite": "raptor"}, True),
        ("perftest", {}, True),
        ("test", {"unittest_suite": "mochitest-browser-chrome"}, False),
        ("test", {"unittest_suite": "xpcshell"}, False),
        ("build", {}, False),
    ],
)
def test_is_perf_task(kind, attributes, expected_perf):
    task = mock.MagicMock()
    task.kind = kind
    task.attributes = attributes
    assert _is_perf_task(task) == expected_perf


def _make_task(label, priority):
    task = mock.MagicMock()
    task.label = label
    task.task = {"priority": priority}
    return task


LOWER_TO_VERY_LOW = partial(_lower_priority, max_priority="very-low")


def test_backfill_modifier_adjusts_priority_for_all_tasks():
    target = _make_task("test-raptor", "low")
    dependency = _make_task("build-opt", "high")
    for task in (target, dependency):
        backfill_modifier(
            task, input={"label": "test-raptor"}, adjust_priority=LOWER_TO_VERY_LOW
        )
    assert target.task["priority"] == "very-low"
    assert dependency.task["priority"] == "very-low"


def test_backfill_modifier_keeps_priority_without_adjustment():
    target = _make_task("test-mochitest", "low")
    dependency = _make_task("build-opt", "high")
    for task in (target, dependency):
        backfill_modifier(task, input={"label": "test-mochitest"}, adjust_priority=None)
    assert target.task["priority"] == "low"
    assert dependency.task["priority"] == "high"


def test_backfill_modifier_does_not_raise_when_already_lowest():
    task = _make_task("test-raptor", "lowest")
    backfill_modifier(
        task, input={"label": "test-raptor"}, adjust_priority=LOWER_TO_VERY_LOW
    )
    assert task.task["priority"] == "lowest"


def _make_test_task(label, own_manifests):
    task = mock.MagicMock()
    task.label = label
    task.attributes = {}
    env = {}
    if own_manifests is not None:
        env["MOZHARNESS_TEST_PATHS"] = json.dumps(own_manifests, sort_keys=True)
    task.task = {
        "priority": "low",
        "payload": {"env": env},
        "metadata": {"name": label},
        "extra": {"treeherder": {"symbol": "bc7", "groupSymbol": "M"}},
        "tags": {},
    }
    return task


@pytest.mark.parametrize(
    "own_manifests,injected,expected",
    [
        # Same manifests as the push's own chunk.
        ({"suite": ["a.toml", "b.toml"]}, {"suite": ["a.toml", "b.toml"]}, "full"),
        # Same manifests in a different order.
        ({"suite": ["a.toml", "b.toml"]}, {"suite": ["b.toml", "a.toml"]}, "full"),
        # Subset of the push's own chunk.
        ({"suite": ["a.toml", "b.toml"]}, {"suite": ["a.toml"]}, "partial"),
        # Chunking shifted between pushes.
        ({"suite": ["a.toml", "b.toml"]}, {"suite": ["b.toml", "c.toml"]}, "partial"),
        # Label not scheduled with manifests on the target push.
        (None, {"suite": ["a.toml"]}, "partial"),
    ],
)
def test_backfill_modifier_tags_manifests_scope(own_manifests, injected, expected):
    task = _make_test_task("test-mochitest-browser-chrome-7", own_manifests)
    backfill_modifier(
        task,
        input={
            "label": "test-mochitest-browser-chrome-7",
            "revision": "f57af6c7a39f00000000",
            "test_manifests": injected,
        },
        adjust_priority=None,
    )
    assert task.task["tags"]["manifests"] == expected
    assert task.task["tags"]["action"] == "backfill-task"
    assert json.loads(task.task["payload"]["env"]["MOZHARNESS_TEST_PATHS"]) == injected


def test_backfill_modifier_no_manifests_tag_without_test_manifests():
    task = _make_test_task("test-raptor", None)
    backfill_modifier(task, input={"label": "test-raptor"}, adjust_priority=None)
    assert "manifests" not in task.task["tags"]


LINUX_OPT_TASK = {
    "metadata": {"name": "test-linux2404-64/opt-xpcshell"},
    "extra": {
        "test-setting": {
            "build": {"type": "opt"},
            "runtime": {},
            "platform": {"os": {"name": "linux", "version": "2404"}, "arch": "64"},
        }
    },
}


@pytest.mark.parametrize(
    "manifest,expected",
    [
        ('["test_a.js"]', True),
        ('["test_a.js"]\nskip-if = ["standalone"]', False),
        ('["test_a.js"]\nfail-if = ["standalone"]', False),
        ('["test_a.js"]\nrun-if = ["!standalone"]', False),
        # run-if alternatives: the test runs if any of them matches.
        ('["test_a.js"]\nrun-if = ["!standalone", "os == \'linux\'"]', True),
        ('["test_a.js"]\nrun-if = ["!standalone", "os == \'win\'"]', False),
        (
            '["test_a.js"]\nrun-if = ["unknown_key && standalone", "os == \'linux\'"]',
            True,
        ),
        ('["test_a.js"]\nrun-if = ["!standalone", "unknown_key"]', False),
        ('["test_a.js"]\nrun-if = ["os == \'win\'"]', True),
        ('["test_a.js"]\nskip-if = ["os == \'linux\' && standalone"]', False),
        ('["test_a.js"]\nskip-if = ["os == \'win\' && standalone"]', True),
        ('["test_a.js"]\nskip-if = ["os == \'linux\' && verify-standalone"]', True),
        ('["test_a.js"]\nskip-if = ["os == \'linux\'"]', True),
        ('[DEFAULT]\nskip-if = ["standalone"]\n\n["test_a.js"]', False),
        # Conditions that can't be evaluated are treated as blocking.
        ('["test_a.js"]\nskip-if = ["unknown_key && standalone"]', False),
    ],
)
def test_groups_run_standalone(tmp_path, monkeypatch, manifest, expected):
    monkeypatch.setattr(backfill, "GECKO", str(tmp_path))
    (tmp_path / "xpcshell.toml").write_text(manifest + "\n")
    assert groups_run_standalone(LINUX_OPT_TASK, ["xpcshell.toml"], {}) == expected


@pytest.mark.parametrize(
    "app_version,expected",
    [("150.0a1", False), ("149.0", True)],
)
def test_groups_run_standalone_uses_app_version(
    tmp_path, monkeypatch, app_version, expected
):
    monkeypatch.setattr(backfill, "GECKO", str(tmp_path))
    (tmp_path / "xpcshell.toml").write_text(
        '["test_a.js"]\nskip-if = ["standalone && nightly_build"]\n'
    )
    parameters = {"app_version": app_version, "head_repository": "https://repo"}
    assert (
        groups_run_standalone(LINUX_OPT_TASK, ["xpcshell.toml"], parameters) == expected
    )


@pytest.mark.parametrize("group", ["/css/foo", "missing.toml"])
def test_groups_run_standalone_unsupported_group(tmp_path, monkeypatch, group):
    monkeypatch.setattr(backfill, "GECKO", str(tmp_path))
    assert not groups_run_standalone(LINUX_OPT_TASK, [group], {})


def _failures(*groups):
    return {"dirs": [], "tests": [{"path": f"{g}/test.js", "group": g} for g in groups]}


@pytest.mark.parametrize(
    "test_manifests,failures,standalone,expected",
    [
        (
            {"xpcshell": ["a.toml", "b.toml"]},
            _failures("a.toml"),
            True,
            {"xpcshell": ["a.toml"]},
        ),
        # Failing groups that can't run standalone.
        ({"xpcshell": ["a.toml", "b.toml"]}, _failures("a.toml"), False, None),
        # No failing groups.
        ({"xpcshell": ["a.toml", "b.toml"]}, _failures(), True, None),
        # Too many failing groups.
        (
            {"xpcshell": ["a.toml", "b.toml", "c.toml", "d.toml", "e.toml"]},
            _failures("a.toml", "b.toml", "c.toml", "d.toml"),
            True,
            None,
        ),
        # All of the original manifests failed.
        ({"xpcshell": ["a.toml"]}, _failures("a.toml"), True, None),
        ({"xpcshell": ["a.toml", "b.toml"]}, _failures("a.toml", "b.toml"), True, None),
        # Tests of included manifests run as part of their scheduled parent.
        (
            {"xpcshell": ["a.toml", "b.toml"]},
            _failures("a.toml:child.toml"),
            True,
            {"xpcshell": ["a.toml"]},
        ),
        (
            {"xpcshell": ["a.toml", "b.toml"]},
            _failures("a.toml:sub/child.toml:sub/grandchild.toml"),
            True,
            {"xpcshell": ["a.toml"]},
        ),
        (
            {"xpcshell": ["a.toml", "b.toml", "c.toml"]},
            _failures("a.toml:child.toml", "a.toml"),
            True,
            {"xpcshell": ["a.toml"]},
        ),
        # Included manifest whose parent isn't part of the original manifests.
        (
            {"xpcshell": ["a.toml", "b.toml"]},
            _failures("c.toml:child.toml"),
            True,
            None,
        ),
        # Failures resolve to the only original manifest.
        ({"xpcshell": ["a.toml"]}, _failures("a.toml:child.toml"), True, None),
        # Failing group not part of the original task's manifests.
        ({"xpcshell": ["a.toml", "b.toml"]}, _failures("c.toml"), True, None),
        # Failing test without a group.
        (
            {"xpcshell": ["a.toml", "b.toml", "c.toml"]},
            _failures("a.toml", ""),
            True,
            None,
        ),
        # More than one suite.
        (
            {"xpcshell": ["a.toml"], "other": ["b.toml"]},
            _failures("a.toml"),
            True,
            None,
        ),
        # No manifests.
        (None, _failures("a.toml"), True, None),
        # Failures were cut short, so the failing groups may be incomplete.
        (
            {"xpcshell": ["a.toml", "b.toml"]},
            _failures(*["a.toml"] * 10),
            True,
            None,
        ),
        (
            {"xpcshell": ["a.toml", "b.toml"]},
            {
                "dirs": [{"path": "", "group": f"a.toml:{i}.toml"} for i in range(10)],
                "tests": [],
            },
            True,
            None,
        ),
    ],
)
def test_get_failing_groups(test_manifests, failures, standalone, expected):
    with mock.patch.multiple(
        backfill,
        get_failures=mock.Mock(return_value=failures),
        groups_run_standalone=mock.Mock(return_value=standalone),
    ):
        assert get_failing_groups("taskid", {}, test_manifests, {}) == expected


def test_get_failing_groups_includes_group_only_failure(mocker):
    # Real ErrorSummaryFormatter output, where dom/crashing/xpcshell.toml only
    # fails through a shutdown crash and dom/empty/xpcshell.toml is skipped.
    path = os.path.join(here, "data", "errorsummary_group_only_failure.log")
    with open(path, "rb") as f:
        errorsummary = f.read()
    mocker.patch(
        "gecko_taskgraph.actions.confirm_failure.list_artifacts",
        return_value=[{"name": "public/test_info/xpcshell_errorsummary.log"}],
    )
    mocker.patch(
        "gecko_taskgraph.actions.confirm_failure.get_artifact",
        return_value=io.BytesIO(errorsummary),
    )
    mocker.patch.object(backfill, "groups_run_standalone", return_value=True)
    test_manifests = {
        "xpcshell": [
            "dom/passing/xpcshell.toml",
            "dom/crashing/xpcshell.toml",
            "dom/failing/xpcshell.toml",
            "dom/empty/xpcshell.toml",
        ]
    }

    failing_groups = get_failing_groups(
        "taskid", {"extra": {"suite": "xpcshell"}}, test_manifests, {}
    )

    assert failing_groups == {
        "xpcshell": ["dom/crashing/xpcshell.toml", "dom/failing/xpcshell.toml"]
    }


def _run_backfill_task(input, project="autoland", kind="test"):
    label = input["label"]
    full_task_graph = mock.MagicMock()
    full_task_graph.tasks = {label: mock.MagicMock()}
    full_task_graph.__getitem__.return_value = mock.MagicMock(
        kind=kind,
        attributes={},
        task={"extra": {"treeherder": {"symbol": "X"}}},
    )
    create = mock.Mock(return_value={label: "id", "build": "build-id"})
    combine = mock.Mock()
    with mock.patch.multiple(
        backfill,
        fetch_graph_and_labels=mock.Mock(
            return_value=("decision", full_task_graph, {}, {})
        ),
        create_tasks=create,
        combine_task_graph_files=combine,
    ):
        add_task_with_original_manifests({"project": project}, {}, input, "group", None)
    return create, combine


@pytest.mark.parametrize(
    "project,kind,expected",
    [
        ("autoland", "test", "high"),
        ("autoland", "perftest", "very-low"),
        ("mozilla-central", "test", "medium"),
        ("try", "test", "medium"),
        ("try", "perftest", "very-low"),
    ],
)
def test_backfill_task_priority(project, kind, expected):
    label = "test-linux2404-64/opt-xpcshell"
    create, _ = _run_backfill_task(
        {"label": label, "revision": "6ce2d89601c7e960cefa"},
        project=project,
        kind=kind,
    )
    task = _make_task("build-opt", "medium")
    create.call_args.kwargs["modifier"](task)
    assert task.task["priority"] == expected


def test_backfill_task_also_runs_failing_groups():
    label = "test-linux2404-64/opt-xpcshell"
    create, combine = _run_backfill_task({
        "label": label,
        "revision": "6ce2d89601c7e960cefa",
        "symbol": "X",
        "test_manifests": {"xpcshell": ["a.toml", "b.toml"]},
        "failing_groups": {"xpcshell": ["a.toml"]},
    })

    assert [c.kwargs["suffix"] for c in create.call_args_list] == ["failing", "0"]
    combine.assert_called_once_with(["failing", "0"])

    tasks = []
    for call in create.call_args_list:
        task = _make_test_task(label, {"xpcshell": ["a.toml", "b.toml"]})
        call.kwargs["modifier"](task)
        tasks.append(task.task)
    failing, full = tasks

    assert json.loads(failing["payload"]["env"]["MOZHARNESS_TEST_PATHS"]) == {
        "xpcshell": ["a.toml"]
    }
    assert failing["extra"]["treeherder"]["symbol"] == "X-f-6ce2d89601c-bk"
    assert json.loads(full["payload"]["env"]["MOZHARNESS_TEST_PATHS"]) == {
        "xpcshell": ["a.toml", "b.toml"]
    }
    assert full["extra"]["treeherder"]["symbol"] == "X-6ce2d89601c-bk"
    assert "dependencies" not in full

    # Dependencies created for the failing groups task are reused.
    assert create.call_args_list[0].args[3] == {}
    assert create.call_args_list[1].args[3] == {label: "id", "build": "build-id"}


def test_backfill_task_failing_groups_without_symbol():
    label = "test-linux2404-64/opt-xpcshell"
    create, _ = _run_backfill_task({
        "label": label,
        "revision": "6ce2d89601c7e960cefa",
        "test_manifests": {"xpcshell": ["a.toml", "b.toml"]},
        "failing_groups": {"xpcshell": ["a.toml"]},
    })

    task = _make_test_task(label, {"xpcshell": ["a.toml", "b.toml"]})
    create.call_args_list[0].kwargs["modifier"](task)
    assert task.task["extra"]["treeherder"]["symbol"] == "X-f-6ce2d89601c-bk"


def test_backfill_task_without_failing_groups():
    create, combine = _run_backfill_task({
        "label": "test-linux2404-64/opt-xpcshell",
        "revision": "6ce2d89601c7e960cefa",
        "symbol": "X",
        "test_manifests": {"xpcshell": ["a.toml", "b.toml"]},
    })
    assert [c.kwargs["suffix"] for c in create.call_args_list] == ["0"]
    combine.assert_called_once_with(["0"])


@pytest.mark.parametrize(
    "symbol,expected",
    [
        ("X", "X-f"),
        ("X-abcdefghijk-bk", "X-f-abcdefghijk-bk"),
        ("X-f", "X-f"),
        ("X-f-abcdefghijk-bk", "X-f-abcdefghijk-bk"),
    ],
)
def test_failing_groups_symbol(symbol, expected):
    assert failing_groups_symbol(symbol) == expected


FAILING_GROUPS_TASK = {
    "metadata": {"name": "test-linux2404-64/opt-xpcshell"},
    "extra": {"treeherder": {"symbol": "X"}},
    "payload": {"env": {"MOZHARNESS_TEST_PATHS": json.dumps({"xpcshell": ["a.toml"]})}},
}


@pytest.mark.parametrize(
    "error",
    [
        TaskclusterRestFailure("artifact expired", None, status_code=404),
        TaskclusterConnectionError("connection failed", None),
        requests.ConnectionError("connection failed"),
    ],
)
def test_input_for_support_action_ignores_failure_fetch_errors(error):
    with mock.patch.object(backfill, "get_failures", side_effect=error):
        input = input_for_support_action(
            "rev", FAILING_GROUPS_TASK, task_id="taskid", run_failing_groups=True
        )
    assert input["test_manifests"] == {"xpcshell": ["a.toml"]}
    assert "failing_groups" not in input


def test_input_for_support_action_raises_other_errors():
    with mock.patch.object(backfill, "get_failures", side_effect=KeyError("group")):
        with pytest.raises(KeyError):
            input_for_support_action(
                "rev", FAILING_GROUPS_TASK, task_id="taskid", run_failing_groups=True
            )


@pytest.mark.parametrize(
    "input,expected",
    [({}, True), ({"run_failing_groups": False}, False)],
)
def test_backfill_action_runs_failing_groups_by_default(input, expected):
    task = {"metadata": {"name": "test-linux2404-64/opt-xpcshell"}}
    support_input = mock.Mock(return_value={"label": task["metadata"]["name"]})
    with mock.patch.multiple(
        backfill,
        get_task_definition=mock.Mock(return_value=task),
        input_for_support_action=support_input,
        get_pushes_from_params_input=mock.Mock(return_value=[]),
    ):
        backfill_action({"head_rev": "rev"}, {}, input, "group", "taskid")
    assert support_input.call_args.kwargs["run_failing_groups"] == expected


if __name__ == "__main__":
    main()
