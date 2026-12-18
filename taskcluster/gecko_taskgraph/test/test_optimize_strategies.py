# Any copyright is dedicated to the public domain.
# http://creativecommons.org/publicdomain/zero/1.0/


import json
import math
from collections import defaultdict
from datetime import datetime
from time import mktime

import pytest
import requests
from mozunit import main
from taskgraph.graph import Graph
from taskgraph.optimize.base import OptimizationStrategy, registry
from taskgraph.task import Task
from taskgraph.taskgraph import TaskGraph
from taskgraph.util.copy import deepcopy
from taskgraph.util.python_path import find_object
from taskgraph.util.yaml import load_yaml

from gecko_taskgraph import GECKO
from gecko_taskgraph.optimize import bugbug as bugbug_strategies
from gecko_taskgraph.optimize import experimental, perf_batching, project, tryselect
from gecko_taskgraph.optimize.backstop import SkipUnlessBackstop, SkipUnlessPushInterval
from gecko_taskgraph.optimize.bugbug import (
    FALLBACK,
    BugBugPushSchedules,
    DisperseGroups,
    SkipUnlessDebug,
    _fallback_cost,
)
from gecko_taskgraph.optimize.docs import SkipUnlessSphinxJs
from gecko_taskgraph.optimize.mozlint import SkipUnlessMozlint
from gecko_taskgraph.optimize.perf_batching import (
    PERF_CADENCE_STRATEGIES,
    SkipUnlessPushesSinceLastBatch,
    SkipUnlessRiskThreshold,
    SkipUnlessTimeSinceLastBatch,
)
from gecko_taskgraph.optimize.strategies import SkipUnlessMissing, SkipUnlessSchedules
from gecko_taskgraph.util import bugbug, chunking
from gecko_taskgraph.util.backstop import BACKSTOP_PUSH_INTERVAL
from gecko_taskgraph.util.bugbug import (
    BUGBUG_BASE_URL,
    CT_LOW,
    CT_MEDIUM,
    CT_VERY_HIGH,
    CT_VERY_LOW,
    BugbugTimeoutException,
    merge_bugbug_replies,
    previous_push_schedules,
    push_schedules,
)


@pytest.fixture(autouse=True)
def clear_push_schedules_memoize():
    push_schedules.cache_clear()
    previous_push_schedules.cache_clear()


@pytest.fixture
def params():
    return {
        "branch": "autoland",
        "bugbug_confidence_threshold": "low",
        "bugbug_num_pushes": 1,
        "head_repository": "https://hg.mozilla.org/integration/autoland",
        "head_rev": "abcdef",
        "project": "autoland",
        "pushlog_id": 1,
        "pushdate": mktime(datetime.now().timetuple()),
    }


def generate_tasks(*tasks):
    for i, task in enumerate(tasks):
        task.setdefault("label", f"task-{i}-label")
        task.setdefault("kind", "test")
        task.setdefault("task", {})
        task.setdefault("attributes", {})
        task["attributes"].setdefault("e10s", True)

        for attr in (
            "optimization",
            "dependencies",
            "soft_dependencies",
        ):
            task.setdefault(attr, None)

        task["task"].setdefault("label", task["label"])
        yield Task.from_json(task)


# task sets

default_tasks = list(
    generate_tasks(
        {"attributes": {"test_manifests": ["foo/test.ini", "bar/test.ini"]}},
        {"attributes": {"test_manifests": ["bar/test.ini"], "build_type": "debug"}},
        {"attributes": {"build_type": "debug"}},
        {"attributes": {"test_manifests": [], "build_type": "opt"}},
        {"attributes": {"build_type": "opt"}},
    )
)


disperse_tasks = list(
    generate_tasks(
        {
            "attributes": {
                "test_manifests": ["foo/test.ini", "bar/test.ini"],
                "test_platform": "linux/opt",
            }
        },
        {
            "attributes": {
                "test_manifests": ["bar/test.ini"],
                "test_platform": "linux/opt",
            }
        },
        {
            "attributes": {
                "test_manifests": ["bar/test.ini"],
                "test_platform": "windows/debug",
            }
        },
        {
            "attributes": {
                "test_manifests": ["bar/test.ini"],
                "test_platform": "linux/opt",
                "unittest_variant": "no-fission",
            }
        },
        {
            "attributes": {
                "e10s": False,
                "test_manifests": ["bar/test.ini"],
                "test_platform": "linux/opt",
            }
        },
    )
)


def idfn(param):
    if isinstance(param, tuple):
        try:
            return param[0].__name__
        except AttributeError:
            return None
    return None


@pytest.mark.parametrize(
    "opt,tasks,arg,expected",
    [
        # debug
        pytest.param(
            SkipUnlessDebug(),
            default_tasks,
            None,
            ["task-0-label", "task-1-label", "task-2-label"],
        ),
        # disperse with no supplied importance
        pytest.param(
            DisperseGroups(),
            disperse_tasks,
            None,
            [t.label for t in disperse_tasks],
        ),
        # disperse with low importance
        pytest.param(
            DisperseGroups(),
            disperse_tasks,
            {"bar/test.ini": "low"},
            ["task-0-label", "task-2-label"],
        ),
        # disperse with medium importance
        pytest.param(
            DisperseGroups(),
            disperse_tasks,
            {"bar/test.ini": "medium"},
            ["task-0-label", "task-1-label", "task-2-label"],
        ),
        # disperse with high importance
        pytest.param(
            DisperseGroups(),
            disperse_tasks,
            {"bar/test.ini": "high"},
            ["task-0-label", "task-1-label", "task-2-label", "task-3-label"],
        ),
    ],
    ids=idfn,
)
def test_optimization_strategy_remove(params, opt, tasks, arg, expected):
    labels = [t.label for t in tasks if not opt.should_remove_task(t, params, arg)]
    assert sorted(labels) == sorted(expected)


@pytest.mark.parametrize(
    "args,data,expected",
    [
        # empty
        pytest.param(
            (0.1,),
            {},
            [],
        ),
        # only tasks without test manifests selected
        pytest.param(
            (0.1,),
            {"tasks": {"task-1-label": 0.9, "task-2-label": 0.1, "task-3-label": 0.5}},
            ["task-2-label"],
        ),
        # tasks which are unknown to bugbug are selected
        pytest.param(
            (0.1,),
            {
                "tasks": {"task-1-label": 0.9, "task-3-label": 0.5},
                "known_tasks": ["task-1-label", "task-3-label", "task-4-label"],
            },
            ["task-2-label"],
        ),
        # tasks containing groups selected
        pytest.param(
            (0.1,),
            {"groups": {"foo/test.ini": 0.4}},
            ["task-0-label"],
        ),
        # tasks matching "tasks" or "groups" selected
        pytest.param(
            (0.1,),
            {
                "tasks": {"task-2-label": 0.2},
                "groups": {"foo/test.ini": 0.25, "bar/test.ini": 0.75},
            },
            ["task-0-label", "task-1-label", "task-2-label"],
        ),
        # tasks matching "tasks" or "groups" selected, when they exceed the confidence threshold
        pytest.param(
            (0.5,),
            {
                "tasks": {"task-2-label": 0.2, "task-4-label": 0.5},
                "groups": {"foo/test.ini": 0.65, "bar/test.ini": 0.25},
            },
            ["task-0-label", "task-4-label"],
        ),
        # tasks matching "reduced_tasks" are selected, when they exceed the confidence threshold
        pytest.param(
            (0.7, True, True),
            {
                "tasks": {"task-2-label": 0.7, "task-4-label": 0.7},
                "reduced_tasks": {"task-4-label": 0.7},
                "groups": {"foo/test.ini": 0.75, "bar/test.ini": 0.25},
            },
            ["task-4-label"],
        ),
        # tasks matching "groups" selected, only on specific platforms.
        pytest.param(
            (0.1, False, False, None, 1, True),
            {
                "tasks": {"task-2-label": 0.2},
                "groups": {"foo/test.ini": 0.25, "bar/test.ini": 0.75},
                "config_groups": {
                    "foo/test.ini": ["task-1-label", "task-0-label"],
                    "bar/test.ini": ["task-0-label"],
                },
            },
            ["task-0-label", "task-2-label"],
        ),
        pytest.param(
            (0.1, False, False, None, 1, True),
            {
                "tasks": {"task-2-label": 0.2},
                "groups": {"foo/test.ini": 0.25, "bar/test.ini": 0.75},
                "config_groups": {
                    "foo/test.ini": ["task-1-label", "task-0-label"],
                    "bar/test.ini": ["task-1-label"],
                },
            },
            ["task-0-label", "task-1-label", "task-2-label"],
        ),
        pytest.param(
            (0.1, False, False, None, 1, True),
            {
                "tasks": {"task-2-label": 0.2},
                "groups": {"foo/test.ini": 0.25, "bar/test.ini": 0.75},
                "config_groups": {
                    "foo/test.ini": ["task-1-label"],
                    "bar/test.ini": ["task-0-label"],
                },
            },
            ["task-0-label", "task-2-label"],
        ),
        pytest.param(
            (0.1, False, False, None, 1, True),
            {
                "tasks": {"task-2-label": 0.2},
                "groups": {"foo/test.ini": 0.25, "bar/test.ini": 0.75},
                "config_groups": {
                    "foo/test.ini": ["task-1-label"],
                    "bar/test.ini": ["task-3-label"],
                },
            },
            ["task-2-label"],
        ),
        # the groups thresholds returned by bugbug replace the preset ones
        pytest.param(
            (CT_LOW,),
            {
                "groups": {"foo/test.ini": 0.35, "bar/test.ini": 0.25},
                "confidence_thresholds": {
                    "groups": {"low": 0.3, "medium": 0.4, "high": 0.5}
                },
            },
            ["task-0-label"],
        ),
        # the tasks thresholds returned by bugbug replace the preset ones
        pytest.param(
            (CT_MEDIUM, True),
            {
                "tasks": {"task-2-label": 0.35, "task-4-label": 0.25},
                "confidence_thresholds": {"tasks": {"medium": 0.3}},
            },
            ["task-2-label"],
        ),
        # the very low groups threshold returned by bugbug replaces the preset one
        pytest.param(
            (CT_VERY_LOW,),
            {
                "groups": {"foo/test.ini": 0.65, "bar/test.ini": 0.55},
                "confidence_thresholds": {"groups": {"very_low": 0.6, "low": 0.7}},
            },
            ["task-0-label"],
        ),
        # the very high groups threshold returned by bugbug replaces the preset one,
        # and only the configs it selected for the groups exceeding it are kept
        pytest.param(
            (CT_VERY_HIGH, False, True, None, 1, True),
            {
                "groups": {"foo/test.ini": 0.65, "bar/test.ini": 0.55},
                "config_groups": {
                    "foo/test.ini": ["task-0-label"],
                    "bar/test.ini": ["task-1-label"],
                },
                "confidence_thresholds": {"groups": {"high": 0.5, "very_high": 0.6}},
            },
            ["task-0-label"],
        ),
        # the very high tasks threshold returned by bugbug replaces the preset one
        pytest.param(
            (CT_VERY_HIGH, False, True, None, 1, True),
            {
                "tasks": {"task-2-label": 0.45, "task-4-label": 0.45},
                "reduced_tasks": {"task-2-label": 0.45, "task-4-label": 0.35},
                "confidence_thresholds": {"tasks": {"high": 0.3, "very_high": 0.4}},
            },
            ["task-2-label"],
        ),
        # without a very high tasks threshold from bugbug, the preset one is used
        pytest.param(
            (CT_VERY_HIGH, False, True, None, 1, True),
            {
                "tasks": {"task-2-label": 0.96, "task-4-label": 0.9},
                "reduced_tasks": {"task-2-label": 0.96, "task-4-label": 0.9},
                "confidence_thresholds": {"tasks": {"high": 0.6}},
            },
            ["task-2-label"],
        ),
        # the thresholds returned by bugbug are only used for the preset ones
        pytest.param(
            (0.5,),
            {
                "groups": {"foo/test.ini": 0.35},
                "confidence_thresholds": {"groups": {"low": 0.3}},
            },
            [],
        ),
    ],
    ids=idfn,
)
def test_bugbug_push_schedules(responses, params, args, data, expected):
    query = "/push/{branch}/{head_rev}/schedules".format(**params)
    url = BUGBUG_BASE_URL + query

    responses.add(
        responses.GET,
        url,
        json=data,
        status=200,
    )

    opt = BugBugPushSchedules(*args)
    labels = [
        t.label for t in default_tasks if not opt.should_remove_task(t, params, {})
    ]
    assert sorted(labels) == sorted(expected)


def test_bugbug_max_groups_and_tasks(responses, params):
    responses.add(
        responses.GET,
        BUGBUG_BASE_URL + "/push/{branch}/{head_rev}/schedules".format(**params),
        json={
            "tasks": {
                "build-linux64/opt": 0.6,
                "task-2-label": 0.7,
                "task-3-label": 0.9,
                "task-4-label": 0.8,
                "task-6-label": 1.0,
            },
            "groups": {
                "foo/test.ini": 0.8,
                "bar/test.ini": 0.9,
                "baz/test.ini": 0.2,
                "qux/test.ini": 1.0,
            },
        },
        status=200,
    )

    tasks = list(
        generate_tasks(
            {"attributes": {"test_manifests": ["foo/test.ini"]}},
            {"attributes": {"test_manifests": ["bar/test.ini"]}},
            {},
            {},
            {},
            {"label": "build-linux64/opt", "kind": "build"},
            {},
            {"attributes": {"test_manifests": ["qux/test.ini"]}},
        )
    )

    opt = BugBugPushSchedules(0.5, max_groups=1, max_tasks=2)
    labels = [t.label for t in tasks if not opt.should_remove_task(t, params, {})]
    assert sorted(labels) == [
        "build-linux64/opt",
        "task-1-label",
        "task-3-label",
        "task-4-label",
        "task-6-label",
        "task-7-label",
    ]


# Tasks used by the tests of the fallback of the configuration selection.
# Browser-chrome tasks (BC_*) run a/browser.toml, plain mochitest tasks run
# c/mochitest.toml and web-platform-tests tasks (WPT_*) run the /dom/foo group.
BC_LINUX_X11_OPT = "test-linux2404-64/opt-mochitest-browser-chrome-1"
BC_LINUX_X11_DEBUG = "test-linux2404-64/debug-mochitest-browser-chrome-1"
BC_LINUX_WAYLAND_OPT = "test-linux2404-64-wayland/opt-mochitest-browser-chrome-1"
BC_WINDOWS_OPT = "test-windows11-64-24h2/opt-mochitest-browser-chrome-1"
BC_MAC_OPT = "test-macosx1500-aarch64/opt-mochitest-browser-chrome-1"
PLAIN_LINUX_OPT = "test-linux2404-64/opt-mochitest-plain-1"
PLAIN_GPU_LINUX_OPT = "test-linux2404-64/opt-mochitest-plain-gpu-1"
WPT_LINUX_OPT = "test-linux2404-64/opt-web-platform-tests-1"
WPT_WINDOWS_OPT = "test-windows11-64-24h2/opt-web-platform-tests-1"


def _config_selection_task(
    label,
    os_name,
    os_version,
    build_type,
    suite="mochitest-browser-chrome",
    manifests=("a/browser.toml",),
    **platform,
):
    return {
        "label": label,
        "attributes": {
            "test_manifests": list(manifests),
            "unittest_suite": suite,
        },
        "task": {
            "extra": {
                "test-setting": {
                    "platform": {
                        "arch": "x86_64",
                        "os": {"name": os_name, "version": os_version},
                        **platform,
                    },
                    "build": {"type": build_type},
                    "runtime": {},
                }
            },
            "payload": {"env": {}},
        },
    }


config_selection_tasks = list(
    generate_tasks(
        _config_selection_task(BC_LINUX_X11_OPT, "linux", "2404", "opt", display="x11"),
        _config_selection_task(
            BC_LINUX_X11_DEBUG, "linux", "2404", "debug", display="x11"
        ),
        _config_selection_task(
            BC_LINUX_WAYLAND_OPT, "linux", "2404", "opt", display="wayland"
        ),
        _config_selection_task(BC_WINDOWS_OPT, "windows", "11", "opt"),
        _config_selection_task(BC_MAC_OPT, "macosx", "1500", "opt", arch="aarch64"),
        _config_selection_task(
            PLAIN_LINUX_OPT,
            "linux",
            "2404",
            "opt",
            suite="mochitest-plain",
            manifests=["c/mochitest.toml"],
            display="x11",
        ),
        _config_selection_task(
            PLAIN_GPU_LINUX_OPT,
            "linux",
            "2404",
            "opt",
            suite="mochitest-plain-gpu",
            manifests=["c/mochitest.toml"],
            display="x11",
        ),
        _config_selection_task(
            WPT_LINUX_OPT,
            "linux",
            "2404",
            "opt",
            suite="web-platform-tests",
            manifests=["/dom/foo"],
            display="x11",
        ),
        _config_selection_task(
            WPT_WINDOWS_OPT,
            "windows",
            "11",
            "opt",
            suite="web-platform-tests",
            manifests=["/dom/foo"],
        ),
    )
)

# Only BC_LINUX_WAYLAND_OPT and BC_MAC_OPT run the tests with this annotation.
WAYLAND_AND_MAC_ONLY = {
    "skip-if": "debug\nos == 'linux' && display == 'x11'\nos == 'win'"
}


def _test(path, manifest, **annotations):
    return {
        "name": path,
        "srcdir_relpath": path,
        "manifest_relpath": manifest,
        **annotations,
    }


# The tests run by each suite, as returned by DefaultLoader.get_tests.
config_selection_tests = {
    "mochitest-browser-chrome": [
        _test("a/browser_runs_everywhere.js", "a/browser.toml"),
        _test(
            "a/browser_wayland_and_mac_only.js",
            "a/browser.toml",
            **WAYLAND_AND_MAC_ONLY,
        ),
        _test(
            "a/browser_skipped_everywhere.js", "a/browser.toml", **{"skip-if": "true"}
        ),
        # A test listed in a/browser.toml from outside of its directory.
        _test(
            "shared/browser_wayland_and_mac_only.js",
            "a/browser.toml",
            **WAYLAND_AND_MAC_ONLY,
        ),
    ],
    # c/mochitest.toml contains tests run by different suites.
    "mochitest-plain": [_test("c/test_plain.html", "c/mochitest.toml")],
    "mochitest-plain-gpu": [
        _test("c/test_gpu.html", "c/mochitest.toml", subsuite="gpu"),
    ],
    "web-platform-tests": [
        {
            "name": "/dom/foo/test.html",
            "srcdir_relpath": "testing/web-platform/tests/dom/foo/test.html",
            "manifest": "/dom/foo",
            "manifest_relpath": "testing/web-platform/tests/dom/foo",
        }
    ],
}


class FakeLoader:
    def get_tests(self, suite):
        return config_selection_tests.get(suite, [])


@pytest.fixture
def config_selection_metadata(monkeypatch):
    # Like the real tests metadata, it doesn't contain web-platform-tests.
    tests_by_path = defaultdict(list)
    for suite, tests in config_selection_tests.items():
        if suite != "web-platform-tests":
            for test in tests:
                tests_by_path[test["srcdir_relpath"]].append(test)

    monkeypatch.setattr(chunking.resolver, "_tests_by_path", tests_by_path)
    monkeypatch.setattr(
        chunking, "get_manifest_loader", lambda name, params: FakeLoader()
    )


# The configurations bugbug selects for each group, unless a test case overrides
# them. Each matches the Linux x11 opt task of the group, so BC_LINUX_X11_OPT is
# the only selected task running a/browser.toml.
DEFAULT_CONFIG_GROUPS = {
    "a/browser.toml": ["test-linux2404-64/opt-mochitest-browser-chrome"],
    "c/mochitest.toml": ["test-linux2404-64/opt-mochitest-plain"],
    "/dom/foo": ["test-linux2404-64/opt-web-platform-tests"],
}


def _add_config_selection_response(responses, params, config_groups):
    responses.add(
        responses.GET,
        BUGBUG_BASE_URL + "/push/{branch}/{head_rev}/schedules".format(**params),
        json={
            "groups": {g: 0.9 for g in config_groups},
            "config_groups": config_groups,
        },
        status=200,
    )


def _config_selection_graph():
    return TaskGraph(
        {t.label: t for t in config_selection_tasks},
        Graph(frozenset(t.label for t in config_selection_tasks), frozenset()),
    )


@pytest.mark.parametrize(
    "files_changed,config_groups,fallback",
    [
        pytest.param(
            ["a/browser_wayland_and_mac_only.js"],
            {},
            # The cheapest of the configurations running the test.
            [BC_LINUX_WAYLAND_OPT],
            id="modified test skipped on the selected config",
        ),
        pytest.param(
            ["a/browser_wayland_and_mac_only.js"],
            {
                "a/browser.toml": [
                    "test-macosx1500-aarch64/opt-mochitest-browser-chrome"
                ]
            },
            [],
            id="modified test run on the selected config",
        ),
        pytest.param(
            ["a/browser_runs_everywhere.js", "a/browser_wayland_and_mac_only.js"],
            {},
            [],
            id="one of the modified tests run on the selected config",
        ),
        pytest.param(
            ["a/head.js"],
            {},
            [],
            id="no test of the manifest modified",
        ),
        pytest.param(
            ["a/browser_skipped_everywhere.js"],
            {},
            [],
            id="modified test skipped everywhere",
        ),
        pytest.param(
            ["a/browser_wayland_and_mac_only.js"],
            {"a/browser.toml": ["test-unknown/opt-mochitest-browser-chrome"]},
            [BC_LINUX_WAYLAND_OPT],
            id="selected config matching no task",
        ),
        pytest.param(
            ["shared/browser_wayland_and_mac_only.js"],
            {},
            [BC_LINUX_WAYLAND_OPT],
            id="modified test outside of the manifest directory",
        ),
        pytest.param(
            ["c/test_gpu.html"],
            {},
            [PLAIN_GPU_LINUX_OPT],
            id="modified test of a subsuite the selected config doesn't run",
        ),
        pytest.param(
            ["c/test_plain.html"],
            {},
            [],
            id="modified test of the subsuite the selected config runs",
        ),
        pytest.param(
            ["testing/web-platform/tests/dom/foo/test.html"],
            {"/dom/foo": ["test-unknown/opt-web-platform-tests"]},
            [WPT_LINUX_OPT],
            id="modified web-platform-test, selected config matching no task",
        ),
    ],
)
def test_bugbug_select_configs_fallback(
    config_selection_metadata,
    responses,
    params,
    files_changed,
    config_groups,
    fallback,
):
    """Check the tasks kept, besides the ones matching the configurations
    selected by bugbug, so that a task runs the modified tests."""
    params["files_changed"] = files_changed
    _add_config_selection_response(
        responses, params, {**DEFAULT_CONFIG_GROUPS, **config_groups}
    )

    graph = _config_selection_graph()
    labels = list(graph.tasks)
    args = {label: {} for label in labels}
    opt = BugBugPushSchedules(0.1, False, True, None, 1, True)
    removed_by_config = OptimizationStrategy.should_remove_tasks(
        opt, graph, labels, params, args
    )
    removed = opt.should_remove_tasks(graph, labels, params, args)

    assert removed <= removed_by_config
    assert sorted(removed_by_config - removed) == sorted(fallback)
    for label in fallback:
        assert args[label]


def test_bugbug_select_configs_fallback_failure(
    config_selection_metadata, monkeypatch, responses, params
):
    def raise_error(*args, **kwargs):
        raise KeyError("test-setting")

    monkeypatch.setattr(chunking, "guess_mozinfo_from_task", raise_error)
    params["files_changed"] = ["a/browser_wayland_and_mac_only.js"]
    _add_config_selection_response(responses, params, DEFAULT_CONFIG_GROUPS)

    graph = _config_selection_graph()
    labels = list(graph.tasks)
    args = {label: {} for label in labels}
    opt = BugBugPushSchedules(0.1, False, True, None, 1, True)

    assert opt.should_remove_tasks(
        graph, labels, params, args
    ) == OptimizationStrategy.should_remove_tasks(opt, graph, labels, params, args)


def test_bugbug_select_configs_fallback_cost():
    def task(label, os, opt=True, tier=1, provisioner="gecko-t", variant=None):
        return (
            {
                "label": label,
                "attributes": {"unittest_variant": variant},
                "task": {
                    "provisionerId": provisioner,
                    "extra": {"treeherder": {"tier": tier}},
                },
            },
            {"os": os, "opt": opt},
        )

    tasks = [
        task("mac-opt", "mac", provisioner="releng-hardware"),
        task("linux-opt-tier2", "linux", tier=2),
        task("android-hw-opt", "android", provisioner="proj-autophone"),
        task("linux-debug", "linux", opt=False),
        task("android-opt", "android"),
        task("windows-opt", "win"),
        task("linux-opt-variant", "linux", variant="headless"),
        task("linux-opt", "linux"),
    ]
    mozinfos = {definition["label"]: mozinfo for definition, mozinfo in tasks}
    ranked = sorted(
        generate_tasks(*(definition for definition, _ in tasks)),
        key=lambda t: _fallback_cost(t, mozinfos[t.label]),
    )

    assert [t.label for t in ranked] == [
        "linux-opt",
        "linux-opt-variant",
        "windows-opt",
        "android-opt",
        "linux-debug",
        "android-hw-opt",
        "mac-opt",
        "linux-opt-tier2",
    ]


def test_bugbug_multiple_pushes(monkeypatch, responses, params):
    monkeypatch.setenv("TASKCLUSTER_ROOT_URL", "https://tc.example.com")
    monkeypatch.delenv("TASKCLUSTER_PROXY_URL", raising=False)

    # The results for the previous push come from its decision task.
    responses.add(
        responses.GET,
        "https://tc.example.com/api/index/v1/task/gecko.v2.{}.pushlog-id.9.decision"
        "/artifacts/public/bugbug-push-schedules.json".format(params["project"]),
        json={
            "tasks": {"task-2-label": 0.2, "task-4-label": 0.5},
            "groups": {"foo/test.ini": 0.2, "bar/test.ini": 0.25},
            "config_groups": {"foo/test.ini": ["linux-*"], "bar/test.ini": ["task-*"]},
            "known_tasks": ["task-4-label"],
        },
        status=200,
    )

    # Tasks with a lower confidence don't override task with a higher one.
    # Tasks with a higher confidence override tasks with a lower one.
    # Known tasks are merged.
    responses.add(
        responses.GET,
        BUGBUG_BASE_URL + "/push/{branch}/{head_rev}/schedules".format(**params),
        json={
            "tasks": {"task-2-label": 0.2, "task-4-label": 0.2},
            "groups": {"foo/test.ini": 0.65, "bar/test.ini": 0.25},
            "config_groups": {
                "foo/test.ini": ["task-*"],
                "bar/test.ini": ["windows-*"],
            },
            "known_tasks": ["task-1-label", "task-3-label"],
        },
        status=200,
    )

    params["pushlog_id"] = 10

    opt = BugBugPushSchedules(0.3, False, False, False, 2)
    labels = [
        t.label for t in default_tasks if not opt.should_remove_task(t, params, {})
    ]
    assert sorted(labels) == sorted(["task-0-label", "task-2-label", "task-4-label"])

    opt = BugBugPushSchedules(0.3, False, False, False, 2, True)
    labels = [
        t.label for t in default_tasks if not opt.should_remove_task(t, params, {})
    ]
    assert sorted(labels) == sorted(["task-0-label", "task-2-label", "task-4-label"])

    opt = BugBugPushSchedules(0.2, False, False, False, 2, True)
    labels = [
        t.label for t in default_tasks if not opt.should_remove_task(t, params, {})
    ]
    assert sorted(labels) == sorted([
        "task-0-label",
        "task-1-label",
        "task-2-label",
        "task-4-label",
    ])


def test_bugbug_group_importance_thresholds(responses, params):
    responses.add(
        responses.GET,
        BUGBUG_BASE_URL + "/push/{branch}/{head_rev}/schedules".format(**params),
        json={
            "groups": {"foo/test.ini": 0.45, "bar/test.ini": 0.35},
            "confidence_thresholds": {
                "groups": {"low": 0.3, "medium": 0.4, "high": 0.5}
            },
        },
        status=200,
    )

    importance = {}
    opt = BugBugPushSchedules(CT_LOW)
    assert not opt.should_remove_task(default_tasks[0], params, importance)
    assert importance == {"foo/test.ini": "medium", "bar/test.ini": "low"}


def test_merge_bugbug_replies_confidence_thresholds():
    data = {}
    merge_bugbug_replies(
        data,
        {"tasks": {"a": 0.5}, "confidence_thresholds": {"tasks": {"low": 0.3}}},
    )
    merge_bugbug_replies(
        data,
        {"tasks": {"a": 0.4}, "confidence_thresholds": {"tasks": {"low": 0.2}}},
    )
    # A reply without thresholds doesn't remove them.
    merge_bugbug_replies(data, {"tasks": {}, "confidence_thresholds": {}})
    assert data["tasks"] == {"a": 0.5}
    assert data["confidence_thresholds"] == {"tasks": {"low": 0.2}}


def test_merge_bugbug_replies_sets():
    """Merged replies, which hold sets, merge like the replies of bugbug, without
    sharing their sets."""
    previous = {}
    merge_bugbug_replies(
        previous,
        {"known_tasks": ["a"], "config_groups": {"foo.toml": ["test-linux*"]}},
    )
    data = {}
    merge_bugbug_replies(data, previous)
    merge_bugbug_replies(
        data, {"known_tasks": ["b"], "config_groups": {"foo.toml": ["test-mac*"]}}
    )
    assert data["known_tasks"] == {"a", "b"}
    assert data["config_groups"] == {"foo.toml": {"test-linux*", "test-mac*"}}
    assert previous["config_groups"] == {"foo.toml": {"test-linux*"}}


def test_bugbug_previous_push_known_tasks(monkeypatch, params):
    """A task bugbug only knows from a previous push is removed if its confidence
    is below the threshold."""
    replies = {
        "rev9": {"tasks": {"task-0-label": 0.1}, "known_tasks": ["task-0-label"]},
        params["head_rev"]: {"tasks": {}, "known_tasks": ["task-1-label"]},
    }
    monkeypatch.setattr(
        bugbug,
        "_fetch_decision_push_schedules",
        lambda _, push_id, deadline: replies["rev9"],
    )
    monkeypatch.setattr(bugbug, "push_schedules", lambda _, rev: replies[rev])
    params.update({"pushlog_id": 10, "bugbug_num_pushes": 2})

    tasks = list(generate_tasks({}, {}, {}))
    opt = BugBugPushSchedules(None)
    scheduled = {t.label for t in tasks if not opt.should_remove_task(t, params, {})}
    assert scheduled == {"task-2-label"}


def test_bugbug_timeout(monkeypatch, responses, params):
    query = "/push/{branch}/{head_rev}/schedules".format(**params)
    url = BUGBUG_BASE_URL + query
    responses.add(
        responses.GET,
        url,
        json={"ready": False},
        status=202,
    )

    # Make sure the test runs fast.
    monkeypatch.setattr("gecko_taskgraph.util.bugbug.RETRY_TIMEOUT", 0)

    opt = BugBugPushSchedules(0.5)
    with pytest.raises(BugbugTimeoutException):
        opt.should_remove_task(default_tasks[0], params, None)


def test_bugbug_fallback(monkeypatch, responses, params):
    query = "/push/{branch}/{head_rev}/schedules".format(**params)
    url = BUGBUG_BASE_URL + query
    responses.add(
        responses.GET,
        url,
        json={"ready": False},
        status=202,
    )

    opt = BugBugPushSchedules(0.5, fallback=FALLBACK)

    # Make sure the test runs fast.
    monkeypatch.setattr("gecko_taskgraph.util.bugbug.RETRY_TIMEOUT", 0)

    def fake_should_remove_task(task, params, _):
        return task.label == default_tasks[0].label

    monkeypatch.setattr(
        registry[FALLBACK], "should_remove_task", fake_should_remove_task
    )

    assert opt.should_remove_task(default_tasks[0], params, None)

    # Make sure we don't hit bugbug more than once.
    responses.reset()

    assert not opt.should_remove_task(default_tasks[1], params, None)


def test_backstop(params):
    all_labels = {t.label for t in default_tasks}
    opt = SkipUnlessBackstop()

    params["backstop"] = False
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, None)
    }
    assert scheduled == set()

    params["backstop"] = True
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, None)
    }
    assert scheduled == all_labels


def test_push_interval(params):
    all_labels = {t.label for t in default_tasks}
    opt = SkipUnlessPushInterval(10)  # every 10th push

    # Only multiples of 10 schedule tasks.
    params["pushlog_id"] = 9
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, None)
    }
    assert scheduled == set()

    params["pushlog_id"] = 10
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, None)
    }
    assert scheduled == all_labels


def test_expanded(params):
    all_labels = {t.label for t in default_tasks}
    opt = registry["skip-unless-expanded"]

    params["backstop"] = False
    params["pushlog_id"] = BACKSTOP_PUSH_INTERVAL / 2
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, None)
    }
    assert scheduled == all_labels

    params["pushlog_id"] += 1
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, None)
    }
    assert scheduled == set()

    params["backstop"] = True
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, None)
    }
    assert scheduled == all_labels


def test_bugbug_manifest_strategies_use_parameters():
    """The strategies selecting manifests select them like the manifest loader."""
    for name, strategy in registry.items():
        if isinstance(strategy, BugBugPushSchedules) and not strategy.tasks_only:
            assert strategy.confidence_threshold is None, name


@pytest.mark.parametrize(
    "threshold,num_pushes,expected",
    [
        pytest.param("low", 1, {"task-0-label", "task-1-label"}, id="low"),
        pytest.param("medium", 1, {"task-0-label"}, id="medium"),
        pytest.param(
            "very_low",
            10,
            {"task-0-label", "task-1-label", "task-2-label"},
            id="expanded",
        ),
    ],
)
def test_bugbug_selection_parameters(
    monkeypatch, params, threshold, num_pushes, expected
):
    def fake_get_push_schedules(params, num_pushes):
        groups = {"foo.toml": 0.9, "bar.toml": 0.75, "baz.toml": 0.35}
        if num_pushes == 1:
            del groups["baz.toml"]
        return {"groups": groups}

    monkeypatch.setattr(
        bugbug_strategies, "get_push_schedules", fake_get_push_schedules
    )
    params.update({
        "bugbug_confidence_threshold": threshold,
        "bugbug_num_pushes": num_pushes,
    })
    tasks = list(
        generate_tasks(
            {"attributes": {"test_manifests": ["foo.toml"]}},
            {"attributes": {"test_manifests": ["bar.toml"]}},
            {"attributes": {"test_manifests": ["baz.toml"]}},
        )
    )
    opt = registry["bugbug"]
    scheduled = {t.label for t in tasks if not opt.should_remove_task(t, params, {})}
    assert scheduled == expected


def test_project_autoland_test_very_low_manifests(monkeypatch, params):
    """On expanded pushes, the manifests selected below the low threshold run on
    some configuration."""
    monkeypatch.setattr(SkipUnlessSchedules, "should_remove_task", lambda *args: False)
    monkeypatch.setattr(
        bugbug_strategies,
        "get_push_schedules",
        lambda params, num_pushes: {"groups": {"high.toml": 0.95, "low.toml": 0.35}},
    )
    disperse = registry["platform-disperse"]
    monkeypatch.setattr(disperse, "count", defaultdict(int))
    monkeypatch.setattr(disperse, "seen_configurations", set())
    params.update({
        "backstop": False,
        "bugbug_confidence_threshold": "very_low",
        "bugbug_num_pushes": 10,
        "pushlog_id": 10,
    })

    tasks = list(
        generate_tasks(
            {"attributes": {"test_manifests": ["high.toml"], "test_platform": "a"}},
            {"attributes": {"test_manifests": ["low.toml"], "test_platform": "a"}},
        )
    )
    opt = project.autoland["test"]
    scheduled = {t.label for t in tasks if not opt.should_remove_task(t, params, {})}
    assert scheduled == {"task-0-label", "task-1-label"}


def test_bugbug_config_selection_at_threshold(monkeypatch, params):
    """A manifest at the threshold, which the manifest loader keeps, selects its
    configurations, and one without recommended configurations selects none."""
    monkeypatch.setattr(
        bugbug_strategies,
        "get_push_schedules",
        lambda params, num_pushes: {
            "groups": {"foo.toml": CT_LOW, "bar.toml": CT_LOW},
            "config_groups": {"foo.toml": ["test-linux/opt-*"]},
        },
    )
    tasks = list(
        generate_tasks(
            {
                "label": "test-linux/opt-mochitest-1",
                "attributes": {"test_manifests": ["foo.toml"]},
            },
            {
                "label": "test-windows/opt-mochitest-1",
                "attributes": {"test_manifests": ["foo.toml"]},
            },
            {
                "label": "test-linux/opt-mochitest-2",
                "attributes": {"test_manifests": ["bar.toml"]},
            },
        )
    )
    opt = registry["bugbug-reduced-manifests-config-selection"]
    scheduled = {t.label for t in tasks if not opt.should_remove_task(t, params, {})}
    assert scheduled == {"test-linux/opt-mochitest-1"}


def test_bugbug_previous_pushes_unavailable(monkeypatch, params):
    """The previous pushes whose results can't be retrieved are skipped, rather
    than using the fallback."""
    params["pushlog_id"] = 10

    def raise_connection_error(*args):
        raise requests.ConnectionError("refused")

    monkeypatch.setattr(
        bugbug, "_fetch_decision_push_schedules", raise_connection_error
    )
    monkeypatch.setattr(
        bugbug,
        "push_schedules",
        lambda *args: {"groups": {"foo/test.ini": 0.9}},
    )
    monkeypatch.setattr(
        registry[FALLBACK], "should_remove_task", lambda task, params, _: False
    )

    opt = BugBugPushSchedules(CT_VERY_LOW, False, False, FALLBACK, 10)
    assert not opt.should_remove_task(default_tasks[0], params, {})
    assert opt.should_remove_task(default_tasks[1], params, {})


@pytest.mark.parametrize(
    "strategy",
    [
        "skip-unless-backstop",
        "skip-unless-expanded",
        "perf-cadence-backstop",
        "perf-cadence-expanded",
    ],
)
def test_tryselect_backstop_expanded(responses, params, strategy):
    params.update({"project": "try", "backstop": False, "pushlog_id": 11})
    responses.add(
        responses.GET,
        BUGBUG_BASE_URL + "/push/{project}/{head_rev}/schedules".format(**params),
        json={
            "tasks": {"task-0-label": 0.9, "task-1-label": 0.9},
            "reduced_tasks": {"task-0-label": 0.9},
            "known_tasks": ["task-0-label", "task-1-label", "task-2-label"],
        },
        status=200,
    )

    tasks = list(generate_tasks({}, {}, {}))
    opt = tryselect.bugbug_reduced_manifests_config_selection[strategy]
    scheduled = {t.label for t in tasks if not opt.should_remove_task(t, params, None)}
    assert scheduled == {"task-0-label"}


def test_tryselect_changed(responses, params):
    params.update({
        "project": "try",
        "files_changed": ["js/src/foo.cpp"],
        "base_rev": "123456",
    })
    responses.add(
        responses.GET,
        BUGBUG_BASE_URL + "/push/{project}/{head_rev}/schedules".format(**params),
        json={
            "tasks": {"task-1-label": 0.9},
            "reduced_tasks": {"task-1-label": 0.9},
            "known_tasks": ["task-0-label", "task-1-label", "task-2-label"],
        },
        status=200,
    )

    tasks = list(generate_tasks({}, {}, {}))
    opt = tryselect.bugbug_reduced_manifests_config_selection["skip-unless-changed"]
    patterns = {
        "task-0-label": ["js/src/**"],
        "task-1-label": ["dom/**"],
        "task-2-label": ["dom/**"],
    }
    scheduled = {
        t.label
        for t in tasks
        if not opt.should_remove_task(t, params, patterns[t.label])
    }
    assert scheduled == {"task-0-label", "task-1-label"}


def test_project_autoland_test(monkeypatch, responses, params):
    """Tests the behaviour of the `project.autoland["test"]` strategy on
    various types of pushes.
    """
    # This is meant to test the composition of substrategies, and not the
    # actual optimization implementations. So mock them out for simplicity.
    monkeypatch.setattr(SkipUnlessSchedules, "should_remove_task", lambda *args: False)
    monkeypatch.setattr(DisperseGroups, "should_remove_task", lambda *args: False)

    def fake_bugbug_should_remove_task(self, task, params, importance):
        if params["bugbug_num_pushes"] > 1:
            return task.label == "task-4-label"
        return task.label in ("task-2-label", "task-3-label", "task-4-label")

    monkeypatch.setattr(
        BugBugPushSchedules, "should_remove_task", fake_bugbug_should_remove_task
    )

    opt = project.autoland["test"]

    # On backstop pushes, nothing gets optimized.
    params["backstop"] = True
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, {})
    }
    assert scheduled == {t.label for t in default_tasks}

    # On expanded pushes, some things are optimized.
    params["backstop"] = False
    params["pushlog_id"] = 10
    params["bugbug_confidence_threshold"] = "very_low"
    params["bugbug_num_pushes"] = 10
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, {})
    }
    assert scheduled == {"task-0-label", "task-1-label", "task-2-label", "task-3-label"}

    # On regular pushes, more things are optimized.
    params["pushlog_id"] = 11
    params["bugbug_confidence_threshold"] = "low"
    params["bugbug_num_pushes"] = 1
    scheduled = {
        t.label for t in default_tasks if not opt.should_remove_task(t, params, {})
    }
    assert scheduled == {"task-0-label", "task-1-label"}


perf_batch_tasks = list(
    generate_tasks(
        {"attributes": {"unittest_suite": "raptor"}},
        {"attributes": {"unittest_suite": "talos"}},
        {"attributes": {"unittest_suite": "awsy"}},
        {"attributes": {"perftest_name": "browsertime"}},
        {"attributes": {"unittest_suite": "mochitest-plain"}},
        {"attributes": {"build_type": "opt"}},
    )
)


def test_perf_cadence_aliases(params):
    """The perf-cadence aliases behave identically to the strategies they
    wrap, so assigning them to perf tasks changes nothing until a shadow
    scheduler (or later, production) overrides them."""
    task = perf_batch_tasks[0]
    pairs = [
        ("perf-cadence-android", "skip-unless-android-perftest-backstop"),
        ("perf-cadence-backstop", "skip-unless-backstop"),
        ("perf-cadence-expanded", "skip-unless-expanded"),
    ]
    for backstop in (True, False):
        for pushlog_id in (10, 11, 20):
            params["backstop"] = backstop
            params["android_perftest_backstop"] = backstop
            params["pushlog_id"] = pushlog_id
            for alias, original in pairs:
                assert bool(
                    registry[alias].should_remove_task(task, params, None)
                ) == bool(registry[original].should_remove_task(task, params, None))

    # perf-cadence-default forwards to the default `test` strategy.
    assert registry["perf-cadence-default"].substrategies[0] is registry["test"]


def test_perf_cadence_default_mirrors_test():
    """Wherever `test` is overridden, talos/awsy (judged through
    perf-cadence-default) get the identical override."""
    assert project.autoland["perf-cadence-default"] is project.autoland["test"]
    assert project.beta["perf-cadence-default"] is project.beta["test"]
    assert (
        experimental.bugbug_reduced["perf-cadence-default"]
        is experimental.bugbug_reduced["test"]
    )


def test_perf_batch_overrides():
    overrides = experimental.perf_fixed_batch
    assert overrides["build"] is project.autoland["build"]
    assert overrides["test"] is project.autoland["test"]

    batch = overrides["perf-cadence-expanded"]
    assert isinstance(batch, SkipUnlessPushesSinceLastBatch)
    for name in PERF_CADENCE_STRATEGIES:
        assert overrides[name] is batch


HOUR = 3600
PUSHDATE = 1000000


class FakeBatchState:
    """Stands in for the artifacts carrying the perf batching state:
    `loaded` is what load_state returns and `saved` collects what save_state
    is given."""

    def __init__(self, monkeypatch):
        self.loaded = None
        self.saved = []
        monkeypatch.setattr(perf_batching, "load_state", lambda *args: self.loaded)
        monkeypatch.setattr(perf_batching, "save_state", self.saved.append)

    def set_batches(self, *batches):
        """Make the loaded state record batches at the given
        (pushlog_id, pushdate) pairs."""
        self.loaded = {
            "batches": [
                {"pushlog_id": pushlog_id, "pushdate": pushdate, "head_rev": None}
                for pushlog_id, pushdate in batches
            ]
        }


@pytest.fixture
def batch_state(monkeypatch):
    return FakeBatchState(monkeypatch)


class FakePushlog(dict):
    """Push dates served in place of the pushlog, keyed by pushlog id. The
    revision of push N is "revN"; pushes in `dontbuild` say DONTBUILD."""

    def __init__(self):
        super().__init__()
        self.dontbuild = set()

    def get_push_data(self, repository, project, start, end, full=False):
        assert full
        return {
            pushlog_id: {
                "date": self[pushlog_id],
                "changesets": [
                    {
                        "node": f"rev{pushlog_id}",
                        "desc": "Bug 1 - Change"
                        + (" DONTBUILD" if pushlog_id in self.dontbuild else ""),
                    }
                ],
            }
            for pushlog_id in range(start, end + 1)
        }


@pytest.fixture
def pushlog(monkeypatch):
    pushdates = FakePushlog()
    monkeypatch.setattr(perf_batching, "get_push_data", pushdates.get_push_data)
    return pushdates


@pytest.fixture
def risks(monkeypatch):
    """Commit risk scores served in place of bugbug's, keyed by push
    revision. None stands for a commit bugbug ignores."""
    risks = {}

    def push_perf_risk(branch, rev):
        return {
            "commits": [
                {
                    "risk_score": risk,
                    "ignored_reason": "backout" if risk is None else None,
                }
                for risk in risks.get(rev, [])
            ]
        }

    monkeypatch.setattr(perf_batching, "push_perf_risk", push_perf_risk)
    return risks


def batch_ids(state):
    return [batch["pushlog_id"] for batch in state["batches"]]


def test_push_batch_cold_start(batch_state, params):
    opt = SkipUnlessPushesSinceLastBatch(64, "perf_fixed_batch")
    params["pushlog_id"] = 100
    assert not opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert state["batched"] and state["cold_start"]
    assert state["config"] == {"push_interval": 64}
    assert batch_ids(state) == [100]


@pytest.mark.parametrize("pushes,batched", [(63, False), (64, True)])
def test_push_batch_interval(batch_state, params, pushes, batched):
    opt = SkipUnlessPushesSinceLastBatch(64, "perf_fixed_batch")
    batch_state.set_batches((100, PUSHDATE))
    params["pushlog_id"] = 100 + pushes
    assert opt.should_remove_task(perf_batch_tasks[0], params, None) != batched
    state = batch_state.saved[-1]
    assert state["batched"] == batched and not state["cold_start"]
    assert state["score"] == pushes


def test_push_batch_replay_skips_dontbuild_pushes(batch_state, params, pushlog):
    """A batch due on a DONTBUILD push is deferred, not lost: the count
    restarts from the push that batched instead."""
    opt = SkipUnlessPushesSinceLastBatch(3, "perf_fixed_batch")
    batch_state.set_batches((90, PUSHDATE))
    pushlog.update({pushlog_id: PUSHDATE for pushlog_id in range(91, 97)})
    pushlog.dontbuild.add(93)
    params["pushlog_id"] = 97
    assert not opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert batch_ids(state) == [90, 94, 97]
    assert state["score"] == 3


def test_time_batch_cold_start(batch_state, params):
    opt = SkipUnlessTimeSinceLastBatch(5.5, "perf_time_batch")
    params["pushlog_id"] = 100
    assert not opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert state["batched"] and state["cold_start"]
    assert batch_ids(state) == [100]


@pytest.mark.parametrize("elapsed_hours,batched", [(5.4, False), (5.5, True)])
def test_time_batch_interval(batch_state, params, elapsed_hours, batched):
    opt = SkipUnlessTimeSinceLastBatch(5.5, "perf_time_batch")
    batch_state.set_batches((99, PUSHDATE - int(elapsed_hours * HOUR)))
    params["pushlog_id"] = 100
    params["pushdate"] = PUSHDATE
    assert opt.should_remove_task(perf_batch_tasks[0], params, None) != batched
    state = batch_state.saved[-1]
    assert state["batched"] == batched and not state["cold_start"]
    assert state["score"] == pytest.approx(elapsed_hours)


def test_time_batch_replays_batches_of_other_runs(batch_state, params, pushlog):
    """A batch made by the run of an earlier push, whose state this run
    could not load, is re-derived rather than batched again."""
    opt = SkipUnlessTimeSinceLastBatch(5.5, "perf_time_batch")
    batch_state.set_batches((90, PUSHDATE))
    pushlog.update({
        91: PUSHDATE + 2 * HOUR,
        92: PUSHDATE + 6 * HOUR,
        93: PUSHDATE + 7 * HOUR,
    })
    params["pushlog_id"] = 94
    params["pushdate"] = PUSHDATE + 8 * HOUR
    assert opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert state["replayed_from"] == 90
    assert batch_ids(state) == [90, 92]
    assert state["score"] == pytest.approx(2)


def test_time_batch_ignores_batches_after_push(batch_state, params, pushlog):
    """The state of a run for a later push that finished first is replayed
    from its last batch before this push."""
    opt = SkipUnlessTimeSinceLastBatch(5.5, "perf_time_batch")
    batch_state.set_batches((90, PUSHDATE), (95, PUSHDATE + 6 * HOUR))
    pushlog.update({91: PUSHDATE + HOUR, 92: PUSHDATE + 2 * HOUR})
    params["pushlog_id"] = 93
    params["pushdate"] = PUSHDATE + 3 * HOUR
    assert opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert state["replayed_from"] == 90
    assert batch_ids(state) == [90]


def test_time_batch_replay_skips_dontbuild_pushes(batch_state, params, pushlog):
    """No task runs on a DONTBUILD push, so a batch due there waits for the
    next push."""
    opt = SkipUnlessTimeSinceLastBatch(5.5, "perf_time_batch")
    batch_state.set_batches((90, PUSHDATE))
    pushlog.update({
        91: PUSHDATE + 2 * HOUR,
        92: PUSHDATE + 6 * HOUR,
        93: PUSHDATE + 7 * HOUR,
    })
    pushlog.dontbuild.add(92)
    params["pushlog_id"] = 94
    params["pushdate"] = PUSHDATE + 8 * HOUR
    assert opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert batch_ids(state) == [90, 93]
    assert state["score"] == pytest.approx(1)


def test_risk_threshold_replay_skips_dontbuild_pushes(
    batch_state, params, pushlog, risks
):
    """The commits of a DONTBUILD push count towards the next decision,
    even though the push itself is never a batch."""
    opt = SkipUnlessRiskThreshold(0.32, "product", "perf_risk")
    batch_state.set_batches((90, PUSHDATE))
    pushlog.update({91: PUSHDATE, 92: PUSHDATE, 93: PUSHDATE})
    pushlog.dontbuild.add(92)
    risks.update({
        "rev91": [0.1],
        "rev92": [0.3],
        "rev93": [0.0],
        params["head_rev"]: [0.1],
    })
    params["pushlog_id"] = 94
    params["pushdate"] = PUSHDATE
    assert opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    # Push 92 brings the risk to 1 - 0.9 * 0.7 = 0.37, over the threshold,
    # but cannot run anything; push 93 batches instead.
    assert batch_ids(state) == [90, 93]
    assert state["score"] == pytest.approx(0.1)


def test_batch_too_many_pushes_to_replay(batch_state, params):
    opt = SkipUnlessTimeSinceLastBatch(5.5, "perf_time_batch")
    batch_state.set_batches((1, PUSHDATE))
    params["pushlog_id"] = 2 + perf_batching.MAX_REPLAYED_PUSHES
    assert not opt.should_remove_task(perf_batch_tasks[0], params, None)
    assert batch_state.saved[-1]["cold_start"]


def test_batch_decision_once_per_push(batch_state, params):
    opt = SkipUnlessTimeSinceLastBatch(5.5, "perf_time_batch")
    params["pushlog_id"] = 100
    for task in perf_batch_tasks:
        assert not opt.should_remove_task(task, params, None)
    assert len(batch_state.saved) == 1


@pytest.mark.parametrize(
    "aggregation,threshold,commit_risks,batched,score",
    [
        pytest.param("product", 0.32, [0.2, 0.2], True, 0.36, id="product-due"),
        pytest.param(
            "product", 0.32, [0.1, 0.1, 0.1], False, 0.271, id="product-not-due"
        ),
        pytest.param("product", 0.32, [1.0], True, 1.0, id="product-certain"),
        pytest.param("linear", 0.368, [0.2, 0.2], True, 0.4, id="linear-due"),
        pytest.param("linear", 0.368, [0.1, 0.1, 0.1], False, 0.3, id="linear-not-due"),
        pytest.param(
            "linear", 0.368, [0.3, None, 0.05], False, 0.35, id="ignored-commit"
        ),
    ],
)
def test_risk_threshold_aggregation(
    batch_state, params, risks, aggregation, threshold, commit_risks, batched, score
):
    opt = SkipUnlessRiskThreshold(threshold, aggregation, "perf_risk")
    batch_state.set_batches((99, PUSHDATE))
    params["pushlog_id"] = 100
    params["pushdate"] = PUSHDATE
    risks[params["head_rev"]] = commit_risks
    assert opt.should_remove_task(perf_batch_tasks[0], params, None) != batched
    state = batch_state.saved[-1]
    assert state["batched"] == batched
    assert state["score"] == pytest.approx(score)
    assert len(state["risk_prediction"]["commits"]) == len(commit_risks)


def test_risk_threshold_accumulates_pushes_since_last_batch(
    batch_state, params, pushlog, risks
):
    opt = SkipUnlessRiskThreshold(0.32, "product", "perf_risk")
    batch_state.set_batches((97, PUSHDATE))
    pushlog.update({98: PUSHDATE, 99: PUSHDATE})
    risks.update({"rev98": [0.15], "rev99": [0.15], params["head_rev"]: [0.15]})
    params["pushlog_id"] = 100
    params["pushdate"] = PUSHDATE
    assert not opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert state["score"] == pytest.approx(1 - 0.85**3)
    assert batch_ids(state) == [97, 100]


def test_risk_threshold_replays_batches_of_other_runs(
    batch_state, params, pushlog, risks
):
    """Push 92 brings the risk over the threshold, so only the risk of the
    pushes after it counts on push 94."""
    opt = SkipUnlessRiskThreshold(0.32, "product", "perf_risk")
    batch_state.set_batches((90, PUSHDATE))
    pushlog.update({91: PUSHDATE, 92: PUSHDATE, 93: PUSHDATE})
    risks.update({
        "rev91": [0.1],
        "rev92": [0.3],
        "rev93": [0.1],
        params["head_rev"]: [0.1],
    })
    params["pushlog_id"] = 94
    params["pushdate"] = PUSHDATE
    assert opt.should_remove_task(perf_batch_tasks[0], params, None)
    state = batch_state.saved[-1]
    assert batch_ids(state) == [90, 92]
    assert state["score"] == pytest.approx(1 - 0.9**2)


@pytest.mark.parametrize(
    "aging_rate,waited_hours,batched",
    [(0.018, 81, False), (0.018, 82, True), (0, 1000, False)],
)
def test_risk_threshold_aging(
    batch_state, params, pushlog, risks, aging_rate, waited_hours, batched
):
    """With aging, a commit without risk is eventually tested: its score
    1 - exp(-0.018 * w) reaches 0.77 after about 81.65 hours."""
    opt = SkipUnlessRiskThreshold(0.77, "product", "perf_risk", aging_rate=aging_rate)
    batch_state.set_batches((98, PUSHDATE))
    pushlog[99] = PUSHDATE
    risks["rev99"] = [0.0]
    params["pushlog_id"] = 100
    params["pushdate"] = PUSHDATE + waited_hours * HOUR
    assert opt.should_remove_task(perf_batch_tasks[0], params, None) != batched
    assert batch_state.saved[-1]["score"] == pytest.approx(
        -math.expm1(-aging_rate * waited_hours)
    )


@pytest.mark.parametrize("commits,batched", [(2, False), (3, True)])
def test_linear_risk_threshold_aging_saturates(
    batch_state, params, pushlog, risks, commits, batched
):
    """Aged scores rise towards 1 each, so a linear threshold above 2 takes
    at least 3 waiting commits to reach."""
    opt = SkipUnlessRiskThreshold(2.773, "linear", "perf_risk", aging_rate=0.018)
    batch_state.set_batches((98, PUSHDATE))
    pushlog[99] = PUSHDATE
    risks["rev99"] = [0.0] * commits
    params["pushlog_id"] = 100
    params["pushdate"] = PUSHDATE + 1000 * HOUR
    assert opt.should_remove_task(perf_batch_tasks[0], params, None) != batched


def test_risk_threshold_bugbug_timeout(monkeypatch, batch_state, params):
    def push_perf_risk(branch, rev):
        raise BugbugTimeoutException("timed out")

    monkeypatch.setattr(perf_batching, "push_perf_risk", push_perf_risk)
    opt = SkipUnlessRiskThreshold(0.32, "product", "perf_risk")
    batch_state.set_batches((99, PUSHDATE))
    params["pushlog_id"] = 100
    with pytest.raises(BugbugTimeoutException):
        opt.should_remove_task(perf_batch_tasks[0], params, None)
    assert batch_state.saved == []


def test_risk_threshold_invalid_arguments():
    with pytest.raises(ValueError):
        SkipUnlessRiskThreshold(0.5, "max", "perf_risk")
    with pytest.raises(ValueError):
        SkipUnlessRiskThreshold(2, "product", "perf_risk")


def test_save_state(monkeypatch, tmp_path):
    monkeypatch.delenv(perf_batching.STATE_PATH_ENVVAR, raising=False)
    perf_batching.save_state({"batched": True})

    state_path = tmp_path / "state" / "state.json"
    monkeypatch.setenv(perf_batching.STATE_PATH_ENVVAR, str(state_path))
    perf_batching.save_state({"batched": True})
    assert json.loads(state_path.read_text()) == {"batched": True}


def test_shadow_scheduler_strategies_resolve():
    """Every strategy referenced by a shadow scheduler task resolves to a
    non-empty strategy override dict."""
    tasks = load_yaml(
        GECKO, "taskcluster", "kinds", "source-test", "shadow-scheduler.yml"
    )
    strategies = {
        name: task["worker"]["env"]["TASKGRAPH_OPTIMIZE_STRATEGIES"]
        for name, task in tasks.items()
        if name != "task-defaults"
    }
    assert strategies

    for name, strategy_path in strategies.items():
        overrides = find_object(strategy_path)
        assert isinstance(overrides, dict), name
        assert overrides, name


def test_shadow_scheduler_bugbug_parameters():
    """Every shadow scheduler sets the bugbug parameters, rather than using the
    ones the decision task sets on expanded pushes."""
    tasks = load_yaml(
        GECKO, "taskcluster", "kinds", "source-test", "shadow-scheduler.yml"
    )
    defaults = tasks.pop("task-defaults")
    for name, task in tasks.items():
        command = task.get("run", {}).get("command", defaults["run"]["command"])
        assert "--set bugbug_confidence_threshold=" in command, name
        assert "--set bugbug_num_pushes=" in command, name


@pytest.mark.parametrize(
    "pushed_files,to_lint,expected",
    [
        pytest.param(
            ["a/b/c.txt"],
            [],
            True,
        ),
        pytest.param(
            ["python/mozlint/a/support_file.txt", "b/c/d.txt"],
            ["python/mozlint/a/support_file.txt"],
            False,
        ),
    ],
    ids=idfn,
)
def test_mozlint_should_remove_task(
    monkeypatch, params, pushed_files, to_lint, expected
):
    import mozlint.pathutils

    class MockParser:
        def __call__(self, *args, **kwargs):
            return []

    def mock_filterpaths(*args, **kwargs):
        return to_lint, None

    monkeypatch.setattr(mozlint.pathutils, "filterpaths", mock_filterpaths)

    opt = SkipUnlessMozlint("")
    monkeypatch.setattr(opt, "mozlint_parser", MockParser())
    params["files_changed"] = pushed_files

    result = opt.should_remove_task(default_tasks[0], params, "")
    assert result == expected


@pytest.mark.parametrize(
    "pushed_files,linter_config,expected",
    [
        pytest.param(
            ["a/b/c.txt"],
            [{"include": ["b/c"]}],
            True,
        ),
        pytest.param(
            ["a/b/c.txt"],
            [{"include": ["a/b"], "exclude": ["a/b/c.txt"]}],
            True,
        ),
        pytest.param(
            ["python/mozlint/a/support_file.txt", "b/c/d.txt"],
            [{}],
            False,
        ),
    ],
    ids=idfn,
)
def test_mozlint_should_remove_task2(
    monkeypatch, params, pushed_files, linter_config, expected
):
    class MockParser:
        def __call__(self, *args, **kwargs):
            return linter_config

    opt = SkipUnlessMozlint("")
    monkeypatch.setattr(opt, "mozlint_parser", MockParser())
    params["files_changed"] = pushed_files

    result = opt.should_remove_task(default_tasks[0], params, "")
    assert result == expected


def test_skip_unless_missing(monkeypatch, responses, params):
    opt = SkipUnlessMissing()
    task = deepcopy(default_tasks[0])
    task.task["deadline"] = "2024-01-02T00:00:00.000Z"
    index = "foo.bar.baz"
    task_id = "abc"
    root_url = "https://taskcluster.example.com"
    monkeypatch.delenv("TASKCLUSTER_PROXY_URL", raising=False)
    monkeypatch.setenv("TASKCLUSTER_ROOT_URL", root_url)

    # Task is missing, don't optimize
    responses.add(
        responses.GET,
        f"{root_url}/api/index/v1/task/{index}",
        status=404,
    )
    result = opt.should_remove_task(task, params, index)
    assert result is False

    # Task is found but failed, don't optimize
    responses.replace(
        responses.GET,
        f"{root_url}/api/index/v1/task/{index}",
        json={"taskId": task_id},
        status=200,
    )
    responses.add(
        responses.GET,
        f"{root_url}/api/queue/v1/task/{task_id}/status",
        json={"status": {"state": "failed"}},
        status=200,
    )
    result = opt.should_remove_task(task, params, index)
    assert result is False

    # Task is found and passed but expires before deadline, don't optimize
    responses.replace(
        responses.GET,
        f"{root_url}/api/index/v1/task/{index}",
        json={"taskId": task_id},
        status=200,
    )
    responses.replace(
        responses.GET,
        f"{root_url}/api/queue/v1/task/{task_id}/status",
        json={"status": {"state": "completed", "expires": "2024-01-01T00:00:00.000Z"}},
        status=200,
    )
    result = opt.should_remove_task(task, params, index)
    assert result is False

    # Task is found and passed and expires after deadline, optimize
    responses.replace(
        responses.GET,
        f"{root_url}/api/index/v1/task/{index}",
        json={"taskId": task_id},
        status=200,
    )
    responses.replace(
        responses.GET,
        f"{root_url}/api/queue/v1/task/{task_id}/status",
        json={"status": {"state": "completed", "expires": "2024-01-03T00:00:00.000Z"}},
        status=200,
    )
    result = opt.should_remove_task(task, params, index)
    assert result is True

    # Task has parameterized deadline, does not raise
    task.task["deadline"] = {"relative-datestamp": "1 day"}
    responses.replace(
        responses.GET,
        f"{root_url}/api/index/v1/task/{index}",
        json={"taskId": task_id},
        status=200,
    )
    responses.replace(
        responses.GET,
        f"{root_url}/api/queue/v1/task/{task_id}/status",
        json={"status": {"state": "completed", "expires": "2024-01-03T00:00:00.000Z"}},
        status=200,
    )
    opt.should_remove_task(task, params, index)


@pytest.mark.parametrize(
    "files_changed,js_source_paths,expected",
    [
        pytest.param(
            [],
            ["browser/components/urlbar"],
            True,
            id="no_files_changed",
        ),
        pytest.param(
            ["browser/components/urlbar/UrlbarView.sys.mjs"],
            ["browser/components/urlbar"],
            False,
            id="matching_file",
        ),
        pytest.param(
            ["browser/components/urlbar/content/quickactions.js"],
            ["browser/components/urlbar", "browser/components/urlbar/content"],
            False,
            id="matching_nested_file",
        ),
        pytest.param(
            ["browser/components/migration/MigrationUtils.sys.mjs"],
            ["browser/components/urlbar"],
            True,
            id="non_matching_file",
        ),
        pytest.param(
            ["README.md", "browser/components/urlbar/UrlbarInput.sys.mjs"],
            ["browser/components/urlbar"],
            False,
            id="one_matching_one_not",
        ),
        pytest.param(
            ["toolkit/actors/AutoScrollChild.sys.mjs"],
            ["toolkit/actors", "browser/components/urlbar"],
            False,
            id="matches_first_path",
        ),
    ],
)
def test_skip_unless_sphinx_js(
    monkeypatch, params, files_changed, js_source_paths, expected
):
    opt = SkipUnlessSphinxJs()

    def mock_get_js_source_paths():
        return js_source_paths

    monkeypatch.setattr(opt, "_get_js_source_paths", mock_get_js_source_paths)
    params["files_changed"] = files_changed

    result = opt.should_remove_task(default_tasks[0], params, None)
    assert result == expected


if __name__ == "__main__":
    main()
