# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.


import re
import unittest

import pytest
from mozunit import main
from taskgraph.graph import Graph
from taskgraph.parameters import Parameters
from taskgraph.target_tasks import get_method
from taskgraph.task import Task
from taskgraph.taskgraph import TaskGraph

from gecko_taskgraph import target_tasks
from gecko_taskgraph.filter_tasks import target_tasks_try_auto


class TestTargetTasks(unittest.TestCase):
    def default_matches_project(self, run_on_projects, project):
        return self.default_matches(
            attributes={
                "run_on_projects": run_on_projects,
            },
            parameters={
                "project": project,
                "repository_type": "hg",
                "hg_branch": "default",
                "level": "3",
            },
        )

    def default_matches_hg_branch(self, run_on_hg_branches, hg_branch):
        attributes = {"run_on_projects": ["all"]}
        if run_on_hg_branches is not None:
            attributes["run_on_hg_branches"] = run_on_hg_branches

        return self.default_matches(
            attributes=attributes,
            parameters={
                "project": "mozilla-central",
                "repository_type": "hg",
                "hg_branch": hg_branch,
            },
        )

    def default_matches(self, attributes, parameters):
        method = get_method("default")
        graph = TaskGraph(
            tasks={
                "a": Task(kind="build", label="a", attributes=attributes, task={}),
            },
            graph=Graph(nodes={"a"}, edges=set()),
        )
        return "a" in method(graph, parameters, {})

    def test_default_all(self):
        """run_on_projects=[all] includes release, integration, and other projects"""
        self.assertTrue(self.default_matches_project(["all"], "mozilla-central"))
        self.assertTrue(self.default_matches_project(["all"], "baobab"))

    def test_default_integration(self):
        """run_on_projects=[integration] includes integration projects"""
        self.assertFalse(
            self.default_matches_project(["integration"], "mozilla-central")
        )
        self.assertFalse(self.default_matches_project(["integration"], "baobab"))

    def test_default_release(self):
        """run_on_projects=[release] includes release projects"""
        self.assertTrue(self.default_matches_project(["release"], "mozilla-central"))
        self.assertFalse(self.default_matches_project(["release"], "baobab"))

    def test_default_nothing(self):
        """run_on_projects=[] includes nothing"""
        self.assertFalse(self.default_matches_project([], "mozilla-central"))
        self.assertFalse(self.default_matches_project([], "baobab"))

    def test_default_hg_branch(self):
        self.assertTrue(self.default_matches_hg_branch(None, "default"))
        self.assertTrue(self.default_matches_hg_branch(None, "GECKOVIEW_62_RELBRANCH"))

        self.assertFalse(self.default_matches_hg_branch([], "default"))
        self.assertFalse(self.default_matches_hg_branch([], "GECKOVIEW_62_RELBRANCH"))

        self.assertTrue(self.default_matches_hg_branch(["all"], "default"))
        self.assertTrue(
            self.default_matches_hg_branch(["all"], "GECKOVIEW_62_RELBRANCH")
        )

        self.assertTrue(self.default_matches_hg_branch(["default"], "default"))
        self.assertTrue(self.default_matches_hg_branch([r"default"], "default"))
        self.assertFalse(
            self.default_matches_hg_branch([r"default"], "GECKOVIEW_62_RELBRANCH")
        )

        self.assertTrue(
            self.default_matches_hg_branch(
                ["GECKOVIEW_62_RELBRANCH"], "GECKOVIEW_62_RELBRANCH"
            )
        )
        self.assertTrue(
            self.default_matches_hg_branch(
                [r"GECKOVIEW_\d+_RELBRANCH"], "GECKOVIEW_62_RELBRANCH"
            )
        )
        self.assertTrue(
            self.default_matches_hg_branch(
                [r"GECKOVIEW_\d+_RELBRANCH"], "GECKOVIEW_62_RELBRANCH"
            )
        )
        self.assertFalse(
            self.default_matches_hg_branch([r"GECKOVIEW_\d+_RELBRANCH"], "default")
        )

    def make_task_graph(self):
        tasks = {
            "a": Task(kind=None, label="a", attributes={}, task={}),
            "b": Task(kind=None, label="b", attributes={"at-at": "yep"}, task={}),
            "c": Task(
                kind=None, label="c", attributes={"run_on_projects": ["try"]}, task={}
            ),
            "ddd-1": Task(kind="test", label="ddd-1", attributes={}, task={}),
            "ddd-2": Task(kind="test", label="ddd-2", attributes={}, task={}),
            "ddd-1-cf": Task(kind="test", label="ddd-1-cf", attributes={}, task={}),
            "ddd-2-cf": Task(kind="test", label="ddd-2-cf", attributes={}, task={}),
            "ddd-var-1": Task(kind="test", label="ddd-var-1", attributes={}, task={}),
            "ddd-var-2": Task(kind="test", label="ddd-var-2", attributes={}, task={}),
            # Unlike ddd-*, eee-* had its manifests restricted to what try asked
            # for, so each of its chunks runs its own share of the request.
            "eee-1": Task(
                kind="test",
                label="eee-1",
                attributes={"test-manifests-restricted": True},
                task={},
            ),
            "eee-2": Task(
                kind="test",
                label="eee-2",
                attributes={"test-manifests-restricted": True},
                task={},
            ),
            # Not a test task, but its label ends with a number.
            "fetch-clang-14": Task(
                kind="fetch", label="fetch-clang-14", attributes={}, task={}
            ),
        }
        graph = Graph(
            nodes=set([
                "a",
                "b",
                "c",
                "ddd-1",
                "ddd-2",
                "ddd-1-cf",
                "ddd-2-cf",
                "ddd-var-1",
                "ddd-var-2",
                "eee-1",
                "eee-2",
                "fetch-clang-14",
            ]),
            edges=set(),
        )
        return TaskGraph(tasks, graph)

    def test_empty_try(self):
        "try_mode = None runs nothing"
        tg = self.make_task_graph()
        method = get_method("try_tasks")
        params = {
            "try_mode": None,
            "project": "try",
            "message": "",
        }
        # only runs the task with run_on_projects: try
        self.assertEqual(method(tg, params, {}), [])

    def test_try_task_config(self):
        "try_mode = try_task_config uses the try config"
        tg = self.make_task_graph()
        method = get_method("try_tasks")
        params = {
            "try_mode": "try_task_config",
            "try_task_config": {"tasks": ["a"]},
        }
        self.assertEqual(method(tg, params, {}), ["a"])

    def test_try_task_config_regex(self):
        "try_mode = try_task_config uses the try config with regex instead of chunk numbers"
        tg = self.make_task_graph()
        method = get_method("try_tasks")
        params = {
            "try_mode": "try_task_config",
            "try_task_config": {"new-test-config": True, "tasks": ["ddd-*"]},
            "project": "try",
        }
        self.assertEqual(sorted(method(tg, params, {})), ["ddd-1", "ddd-2"])

    def _try_task_config_params(self, tasks, **env):
        return {
            "try_mode": "try_task_config",
            "try_task_config": {
                "new-test-config": True,
                "tasks": tasks,
                "env": env,
            },
            "project": "try",
        }

    def test_try_task_config_regex_with_paths(self):
        """Only the first chunk of a task the taskgraph couldn't restrict to the
        requested paths is selected, as all of its chunks run the same tests."""
        method = get_method("try_tasks")
        params = self._try_task_config_params(
            ["ddd-*"], MOZHARNESS_TEST_PATHS='{"suite": ["foo/bar"]}'
        )
        self.assertEqual(sorted(method(self.make_task_graph(), params, {})), ["ddd-1"])

    def test_try_task_config_regex_with_paths_restricted(self):
        """Every chunk of a task whose manifests were restricted to the requested
        paths is selected, as each runs its own share of them."""
        method = get_method("try_tasks")
        params = self._try_task_config_params(
            ["eee-*"], MOZHARNESS_TEST_PATHS='{"suite": ["foo/bar"]}'
        )
        self.assertEqual(
            sorted(method(self.make_task_graph(), params, {})), ["eee-1", "eee-2"]
        )

    def test_try_task_config_regex_with_tag(self):
        """A test tag restricts the selection the same way test paths do."""
        method = get_method("try_tasks")
        tag = '["foo"]'
        self.assertEqual(
            sorted(
                method(
                    self.make_task_graph(),
                    self._try_task_config_params(["ddd-*"], MOZHARNESS_TEST_TAG=tag),
                    {},
                )
            ),
            ["ddd-1"],
        )
        self.assertEqual(
            sorted(
                method(
                    self.make_task_graph(),
                    self._try_task_config_params(["eee-*"], MOZHARNESS_TEST_TAG=tag),
                    {},
                )
            ),
            ["eee-1", "eee-2"],
        )

    def test_try_task_config_renumbered_chunk(self):
        """An explicitly requested chunk that no longer exists, because chunk
        counts were computed from the requested paths, is replaced by the chunks
        the task ended up with rather than dropped."""
        method = get_method("try_tasks")
        params = self._try_task_config_params(
            ["eee-7"], MOZHARNESS_TEST_PATHS='{"suite": ["foo/bar"]}'
        )
        self.assertEqual(
            sorted(method(self.make_task_graph(), params, {})), ["eee-1", "eee-2"]
        )

    def test_try_task_config_renumbered_chunk_of_unrestricted_task(self):
        """Substituting the chunks of a task that wasn't restricted to the
        request must not schedule the whole set of them: they all run the same
        tests, so only the first is kept."""
        method = get_method("try_tasks")
        params = self._try_task_config_params(
            ["ddd-7"], MOZHARNESS_TEST_PATHS='{"suite": ["foo/bar"]}'
        )
        self.assertEqual(sorted(method(self.make_task_graph(), params, {})), ["ddd-1"])

    def test_try_task_config_renumbered_chunk_only_for_tests(self):
        """A missing label that isn't a test task keeps being reported as
        missing, rather than pulling in whatever shares its prefix."""
        method = get_method("try_tasks")
        for tasks in (["fetch-clang-20"], ["fetch-clang"]):
            for env in ({}, {"MOZHARNESS_TEST_PATHS": '{"suite": ["foo/bar"]}'}):
                params = self._try_task_config_params(tasks, **env)
                self.assertEqual(sorted(method(self.make_task_graph(), params, {})), [])

    def test_try_task_config_renumbered_chunk_without_paths(self):
        """A stale chunk label is recovered on a push that didn't restrict the
        tests too, and there every chunk runs its own share of the suite."""
        method = get_method("try_tasks")
        params = self._try_task_config_params(["ddd-7"])
        self.assertEqual(
            sorted(method(self.make_task_graph(), params, {})), ["ddd-1", "ddd-2"]
        )

    def test_try_task_config_unchunked_label_now_chunked(self):
        """A task requested without a chunk suffix, because the graph the label
        was picked from had it unchunked, is replaced by the chunks the decision
        task split it into rather than dropped."""
        method = get_method("try_tasks")
        params = self._try_task_config_params(["ddd", "ddd-var"])
        self.assertEqual(
            sorted(method(self.make_task_graph(), params, {})),
            ["ddd-1", "ddd-2", "ddd-var-1", "ddd-var-2"],
        )

    def test_try_task_config_unchunked_label_now_chunked_with_paths(self):
        """Restricting the tests still keeps only the first chunk of a task the
        taskgraph couldn't restrict to the requested paths."""
        method = get_method("try_tasks")
        paths = '{"suite": ["foo/bar"]}'
        self.assertEqual(
            sorted(
                method(
                    self.make_task_graph(),
                    self._try_task_config_params(["ddd"], MOZHARNESS_TEST_PATHS=paths),
                    {},
                )
            ),
            ["ddd-1"],
        )
        self.assertEqual(
            sorted(
                method(
                    self.make_task_graph(),
                    self._try_task_config_params(["eee"], MOZHARNESS_TEST_PATHS=paths),
                    {},
                )
            ),
            ["eee-1", "eee-2"],
        )

    def test_try_task_config_unchunked_label_from_fuzzy(self):
        """`mach try fuzzy` builds its task list with `taskgraph.fast` set,
        which falls back to the hardcoded chunk counts, so it offers the
        unchunked name of a task the decision task then splits into chunks."""
        chunked = [
            f"{platform}-{suite}-{chunk}"
            for platform in (
                "test-android-em-14-x86_64-lite/opt",
                "test-android-em-14-x86_64/opt",
            )
            for suite in (
                "geckoview-mochitest-media",
                "geckoview-mochitest-media-nofis",
                "geckoview-mochitest-media-nogpu",
            )
            for chunk in (1, 2)
        ]
        tg = TaskGraph(
            {l: Task(kind="test", label=l, attributes={}, task={}) for l in chunked},
            Graph(nodes=set(chunked), edges=set()),
        )
        method = get_method("try_tasks")
        params = self._try_task_config_params(
            sorted({l.rsplit("-", 1)[0] for l in chunked})
        )
        self.assertEqual(sorted(method(tg, params, {})), sorted(chunked))

    def test_try_task_config_unknown_label(self):
        """A label that names no task at all, chunked or not, is still reported
        as missing."""
        method = get_method("try_tasks")
        params = self._try_task_config_params(["ddd-nosuchvariant", "a", "zzz"])
        self.assertEqual(sorted(method(self.make_task_graph(), params, {})), ["a"])

    def test_try_task_config_absolute(self):
        "try_mode = try_task_config uses the try config with full task labels"
        tg = self.make_task_graph()
        method = get_method("try_tasks")
        params = {
            "try_mode": "try_task_config",
            "try_task_config": {
                "new-test-config": True,
                "tasks": ["ddd-var-2", "ddd-1"],
            },
            "project": "try",
        }
        self.assertEqual(sorted(method(tg, params, {})), ["ddd-1", "ddd-var-2"])

    def test_try_task_config_regex_var(self):
        "try_mode = try_task_config uses the try config with regex instead of chunk numbers and a test variant"
        tg = self.make_task_graph()
        method = get_method("try_tasks")
        params = {
            "try_mode": "try_task_config",
            "try_task_config": {"new-test-config": True, "tasks": ["ddd-var-*"]},
            "project": "try",
        }
        self.assertEqual(sorted(method(tg, params, {})), ["ddd-var-1", "ddd-var-2"])


# tests for specific filters


@pytest.mark.parametrize(
    "name,params,expected",
    (
        pytest.param(
            "filter_tests_without_manifests",
            {
                "task": Task(kind="test", label="a", attributes={}, task={}),
                "parameters": None,
            },
            True,
            id="filter_tests_without_manifests_not_in_attributes",
        ),
        pytest.param(
            "filter_tests_without_manifests",
            {
                "task": Task(
                    kind="test",
                    label="a",
                    attributes={"test_manifests": ["foo"]},
                    task={},
                ),
                "parameters": None,
            },
            True,
            id="filter_tests_without_manifests_has_test_manifests",
        ),
        pytest.param(
            "filter_tests_without_manifests",
            {
                "task": Task(
                    kind="build",
                    label="a",
                    attributes={"test_manifests": None},
                    task={},
                ),
                "parameters": None,
            },
            True,
            id="filter_tests_without_manifests_not_a_test",
        ),
        pytest.param(
            "filter_tests_without_manifests",
            {
                "task": Task(
                    kind="test", label="a", attributes={"test_manifests": None}, task={}
                ),
                "parameters": None,
            },
            False,
            id="filter_tests_without_manifests_has_no_test_manifests",
        ),
        pytest.param(
            "filter_by_regex",
            {
                "task_label": "build-linux64-debug",
                "regexes": [re.compile("build")],
                "mode": "include",
            },
            True,
            id="filter_regex_simple_include",
        ),
        pytest.param(
            "filter_by_regex",
            {
                "task_label": "build-linux64-debug",
                "regexes": [re.compile("linux(.+)debug")],
                "mode": "include",
            },
            True,
            id="filter_regex_re_include",
        ),
        pytest.param(
            "filter_by_regex",
            {
                "task_label": "build-linux64-debug",
                "regexes": [re.compile("nothing"), re.compile("linux(.+)debug")],
                "mode": "include",
            },
            True,
            id="filter_regex_re_include_multiple",
        ),
        pytest.param(
            "filter_by_regex",
            {
                "task_label": "build-linux64-debug",
                "regexes": [re.compile("build")],
                "mode": "exclude",
            },
            False,
            id="filter_regex_simple_exclude",
        ),
        pytest.param(
            "filter_by_regex",
            {
                "task_label": "build-linux64-debug",
                "regexes": [re.compile("linux(.+)debug")],
                "mode": "exclude",
            },
            False,
            id="filter_regex_re_exclude",
        ),
        pytest.param(
            "filter_by_regex",
            {
                "task_label": "build-linux64-debug",
                "regexes": [re.compile("linux(.+)debug"), re.compile("nothing")],
                "mode": "exclude",
            },
            False,
            id="filter_regex_re_exclude_multiple",
        ),
        pytest.param(
            "filter_for_repo_type",
            {
                "task": Task(kind="test", label="a", attributes={}, task={}),
                "parameters": {
                    "repository_type": "hg",
                },
            },
            True,
            id="filter_for_repo_type_default_hg_not_removed",
        ),
        pytest.param(
            "filter_for_repo_type",
            {
                "task": Task(kind="test", label="a", attributes={}, task={}),
                "parameters": {
                    "repository_type": "git",
                },
            },
            True,
            id="filter_for_repo_type_default_git_not_removed",
        ),
        pytest.param(
            "filter_for_repo_type",
            {
                "task": Task(
                    kind="test",
                    label="a",
                    attributes={"run_on_repo_type": ["hg"]},
                    task={},
                ),
                "parameters": {
                    "repository_type": "git",
                },
            },
            False,
            id="filter_for_repo_type_no_match_removed",
        ),
        pytest.param(
            "filter_for_repo_type",
            {
                "task": Task(
                    kind="test",
                    label="a",
                    attributes={"run_on_repo_type": ["git"]},
                    task={},
                ),
                "parameters": {
                    "repository_type": "git",
                },
            },
            True,
            id="filter_for_repo_type_match_not_removed",
        ),
        pytest.param(
            "filter_for_repo_type",
            {
                "task": Task(
                    kind="test",
                    label="a",
                    attributes={"run_on_repo_type": ["all"]},
                    task={},
                ),
                "parameters": {
                    "repository_type": "git",
                },
            },
            True,
            id="filter_for_repo_type_all_not_removed",
        ),
    ),
)
def test_filters(name, params, expected):
    func = getattr(target_tasks, name)
    assert func(**params) is expected


def _os_integration_params(**overrides):
    params = {
        "project": "mozilla-central",
        "tasks_for": "cron",
        "target_tasks_method": "os-integration",
        "try_mode": None,
        "repository_type": "hg",
        "hg_branch": "default",
        "level": "3",
    }
    params.update(overrides)
    return params


def _snap_test_task(
    label,
    *,
    snap_test_type="basic",
    snap_test_release="2404",
    primary_dependency_label=None,
    run_on_projects=None,
):
    if primary_dependency_label is None:
        primary_dependency_label = f"snap-upstream-build-{label.split('-', 5)[5]}"

    if run_on_projects is None:
        run_on_projects = ["all"]

    return Task(
        kind="snap-upstream-test",
        label=label,
        attributes={
            "kind": "snap-upstream-test",
            "snap_test_type": snap_test_type,
            "snap_test_release": snap_test_release,
            "primary-dependency-label": primary_dependency_label,
            "cron": True,
            "run_on_projects": run_on_projects,
        },
        task={},
    )


def test_os_integration_includes_snap_basic_2404():
    """target_tasks_os_integration must surface snap-upstream-test basic-2404 on m-c cron.

    Guards against regressions in either the kind allow-list in target_tasks.py
    or the attrmatch entry in os-integration.yml; see bug 1941642.
    """
    tasks = {
        "snap-upstream-test-basic-2404-amd64-nightly/opt": _snap_test_task(
            "snap-upstream-test-basic-2404-amd64-nightly/opt"
        ),
        "snap-upstream-test-basic-2404-amd64-local/opt": _snap_test_task(
            "snap-upstream-test-basic-2404-amd64-local/opt"
        ),
        "snap-upstream-test-basic-2404-amd64-nightly/debug": _snap_test_task(
            "snap-upstream-test-basic-2404-amd64-nightly/debug"
        ),
        "snap-upstream-test-basic-2404-amd64-beta/opt": _snap_test_task(
            "snap-upstream-test-basic-2404-amd64-beta/opt"
        ),
        "snap-upstream-test-qa-2404-amd64-nightly/opt": _snap_test_task(
            "snap-upstream-test-qa-2404-amd64-nightly/opt", snap_test_type="qa"
        ),
        "snap-upstream-test-basic-2204-amd64-nightly/opt": _snap_test_task(
            "snap-upstream-test-basic-2204-amd64-nightly/opt", snap_test_release="2204"
        ),
        "snap-upstream-test-basic-2404-amd64-try-only/opt": _snap_test_task(
            "snap-upstream-test-basic-2404-amd64-try-only/opt",
            run_on_projects=["try"],
        ),
    }
    graph = TaskGraph(tasks, Graph(nodes=set(tasks), edges=set()))

    method = get_method("os-integration")
    selected = set(method(graph, _os_integration_params(), {}))

    assert "snap-upstream-test-basic-2404-amd64-nightly/opt" in selected
    assert "snap-upstream-test-basic-2404-amd64-local/opt" not in selected
    assert "snap-upstream-test-basic-2404-amd64-nightly/debug" not in selected
    assert "snap-upstream-test-basic-2404-amd64-beta/opt" not in selected
    assert "snap-upstream-test-qa-2404-amd64-nightly/opt" not in selected
    assert "snap-upstream-test-basic-2204-amd64-nightly/opt" not in selected
    assert "snap-upstream-test-basic-2404-amd64-try-only/opt" not in selected


_MACOS = "macosx1470-64-shippable/opt"


def _raptor_label(try_name, platform):
    return f"test-{platform}-{try_name}"


def _raptor_task(try_name, platform):
    return Task(
        kind="test",
        label=_raptor_label(try_name, platform),
        attributes={
            "unittest_suite": "raptor",
            "raptor_try_name": try_name,
            "test_platform": platform,
        },
        task={},
    )


def _general_perf_selection(*tasks):
    graph = TaskGraph(
        {t.label: t for t in tasks}, Graph(nodes={t.label for t in tasks}, edges=set())
    )
    return set(get_method("general_perf_testing")(graph, {}, {}))


def test_general_perf_testing_selects_safari_video_playback_latency():
    """The perf cron must select Safari for the video playback latency suite."""
    vpl_safari = "browsertime-video-playback-latency-safari-vpl-h264"
    selected = _general_perf_selection(_raptor_task(vpl_safari, _MACOS))

    assert _raptor_label(vpl_safari, _MACOS) in selected


_SP3 = "browsertime-benchmark-firefox-speedometer3"
_DETECT_PLATFORMS = (
    "linux2404-64-shippable/opt",
    "macosx1500-aarch64-shippable/opt",
    "windows11-64-24h2-shippable/opt",
)


@pytest.mark.parametrize(
    "method", ["general_perf_testing", "daily_beta_perf", "weekly_release_perf"]
)
@pytest.mark.parametrize("platform", _DETECT_PLATFORMS)
def test_perf_crons_leave_the_detect_tasks_out(monkeypatch, method, platform):
    monkeypatch.setattr(target_tasks, "cron_index_exists", lambda *args: False)
    tasks = [_raptor_task(_SP3, platform), _raptor_task(f"{_SP3}-detect", platform)]
    graph = TaskGraph(
        {t.label: t for t in tasks}, Graph(nodes={t.label for t in tasks}, edges=set())
    )

    assert set(get_method(method)(graph, {}, {})) == {_raptor_label(_SP3, platform)}


def test_autoland_retriggers_leave_the_detect_tasks_out():
    platform = "windows11-64-24h2-shippable/opt"
    tasks = [_raptor_task(_SP3, platform), _raptor_task(f"{_SP3}-detect", platform)]
    graph = TaskGraph(
        {t.label: t for t in tasks}, Graph(nodes={t.label for t in tasks}, edges=set())
    )

    selected = set(get_method("retrigger-perftests-autoland")(graph, {}, {}))

    assert selected == {_raptor_label(_SP3, platform)}
    assert "task_duplicates" not in tasks[1].attributes


def test_only_the_car_cron_selects_ab_profiles_tasks():
    platform = "windows11-64-24h2-shippable/opt"
    car = _raptor_task("browsertime-benchmark-custom-car-speedometer3", platform)
    ab = _raptor_task(
        "browsertime-benchmark-firefox-speedometer3-native-profiling-vs-custom-car",
        platform,
    )
    ab.attributes["ab_profiles"] = True
    graph = TaskGraph(
        {t.label: t for t in (car, ab)},
        Graph(nodes={car.label, ab.label}, edges=set()),
    )

    assert set(get_method("custom-car_perf_testing")(graph, {}, {})) == {
        car.label,
        ab.label,
    }
    assert ab.label not in _general_perf_selection(car, ab)


def test_perftest_applink_profiling_selects_only_the_applink_tasks():
    """Only the applink startup tasks are selected, the perftest transforms
    then run them with profiling enabled."""
    labels = target_tasks.APPLINK_PROFILING_LABELS | {
        "perftest-android-hw-a55-aarch64-shippable-startup-fenix-homeview-startup",
        "test-linux1804-64/opt-mochitest-1",
    }
    tasks = {
        label: Task(kind="perftest", label=label, attributes={}, task={})
        for label in labels
    }
    graph = TaskGraph(tasks, Graph(nodes=set(tasks), edges=set()))

    selected = set(get_method("perftest-applink-profiling")(graph, {}, {}))

    assert selected == target_tasks.APPLINK_PROFILING_LABELS


def _autoland_task(label, kind="test", shippable=True, optimization=None):
    return Task(
        kind=kind,
        label=label,
        attributes={
            "run_on_projects": ["trunk"],
            "build_type": "opt",
            "shippable": shippable,
        },
        task={},
        optimization=optimization,
    )


AUTOLAND_TASKS = {
    "talos-shippable": _autoland_task(
        "talos-shippable", optimization={"perf-cadence-default": ["talos"]}
    ),
    "browsertime-shippable": _autoland_task(
        "browsertime-shippable",
        kind="browsertime",
        optimization={"perf-cadence-backstop": None},
    ),
    "mochitest-shippable": _autoland_task(
        "mochitest-shippable", optimization={"test": ["mochitest"]}
    ),
    "mochitest": _autoland_task(
        "mochitest", shippable=False, optimization={"test": ["mochitest"]}
    ),
    "build-shippable": _autoland_task(
        "build-shippable", kind="build", optimization={"build": ["firefox"]}
    ),
}


@pytest.mark.parametrize(
    "method,backstop,expected",
    (
        pytest.param(
            "autoland_tasks",
            False,
            {"mochitest", "build-shippable"},
            id="autoland_drops_shippable_tests_on_non_backstop",
        ),
        pytest.param(
            "autoland_tasks",
            True,
            set(AUTOLAND_TASKS),
            id="autoland_keeps_everything_on_backstop",
        ),
        pytest.param(
            "autoland_perf_shadow_scheduler_tasks",
            False,
            {
                "talos-shippable",
                "browsertime-shippable",
                "mochitest",
                "build-shippable",
            },
            id="perf_shadow_scheduler_keeps_perf_tests_on_non_backstop",
        ),
        pytest.param(
            "autoland_perf_shadow_scheduler_tasks",
            True,
            set(AUTOLAND_TASKS),
            id="perf_shadow_scheduler_keeps_everything_on_backstop",
        ),
    ),
)
def test_autoland_target_tasks(method, backstop, expected):
    graph = TaskGraph(AUTOLAND_TASKS, Graph(nodes=set(AUTOLAND_TASKS), edges=set()))
    params = {
        "project": "autoland",
        "repository_type": "hg",
        "hg_branch": "default",
        "tasks_for": "hg-push",
        "backstop": backstop,
    }
    assert set(get_method(method)(graph, params, {})) == expected


@pytest.mark.parametrize(
    "project,release_type,run_on_projects,expected",
    (
        pytest.param("pine", "nightly-pine", ["release"], True, id="pine"),
        pytest.param(
            "pine",
            "nightly-pine",
            ["mozilla-central-only"],
            False,
            id="pine_uses_own_run_on_projects",
        ),
        pytest.param("try", "nightly", ["mozilla-central-only"], True, id="try"),
    ),
)
def test_desktop_nightly_filter_on_project_branches(
    project, release_type, run_on_projects, expected
):
    task = Task(
        kind="build",
        label="build-macosx64-shippable/opt",
        attributes={
            "build_platform": "macosx64-shippable",
            "shippable": True,
            "shipping_product": "firefox",
            "run_on_projects": run_on_projects,
        },
        task={},
    )
    params = {
        "project": project,
        "release_type": release_type,
        "level": "3",
        "repository_type": "hg",
        "hg_branch": "default",
    }
    nightly_filter = target_tasks.make_desktop_nightly_filter(
        {"macosx64-shippable"}, {"trust-domain": "gecko"}
    )
    assert nightly_filter(task, params) == expected


@pytest.mark.parametrize(
    "platform", ["linux64", "macosx64", "win32", "win64", "android-aarch64"]
)
def test_try_auto_excludes_beetmover_integration(platform):
    build_label = f"build-{platform}/opt"
    beetmover_label = f"beetmover-integration-{platform}/opt"
    tasks = {
        label: Task(
            kind=kind,
            label=label,
            attributes={"run_on_projects": ["autoland-only"]},
            task={},
        )
        for label, kind in (
            (build_label, "build"),
            (beetmover_label, "beetmover-integration"),
        )
    }
    graph = TaskGraph(tasks, Graph(nodes=set(tasks), edges=set()))
    params = Parameters(
        project="try",
        repository_type="git",
        tasks_for="github-push",
        head_ref="refs/heads/main",
        hg_branch="default",
        try_task_config={},
    )

    assert set(target_tasks_try_auto(graph, params, {})) == {build_label}
    assert set(
        target_tasks.target_tasks_default(graph, dict(params, project="autoland"), {})
    ) == set(tasks)


@pytest.mark.parametrize(
    "repack,attribution,expected",
    [(True, False, {"repack"}), (False, True, {"attribution"}), (False, False, set())],
)
def test_partner_targets_are_phase_specific(repack, attribution, expected):
    from pytest_taskgraph import make_graph, make_task

    from gecko_taskgraph import target_tasks

    graph = make_graph(
        make_task(
            label="repack",
            kind="release-partner-repack",
            attributes={"shipping_phase": "promote"},
        ),
        make_task(
            label="attribution",
            kind="release-partner-attribution",
            attributes={"shipping_phase": "promote"},
        ),
        make_task(
            label="firefox-push-to-release",
            kind="release-beetmover-push-to-release",
            attributes={"shipping_phase": "push"},
        ),
        make_task(
            label="unrelated", kind="build", attributes={"shipping_phase": "promote"}
        ),
    )
    params = {
        "release_enable_partner_repack": repack,
        "release_enable_partner_attribution": attribution,
    }
    assert set(target_tasks.target_tasks_promote_partner(graph, params, {})) == expected
    assert target_tasks.target_tasks_push_partner(graph, params, {}) == [
        "firefox-push-to-release"
    ]


@pytest.mark.parametrize(
    "env,expected",
    [
        ({"MOZ_AUTOMATION": "1"}, True),
        ({"MOZ_AUTOMATION": "1", "TASKGRAPH_SKIP_CRON_INDEX_CHECK": "1"}, False),
        ({}, False),
    ],
)
def test_cron_index_exists(monkeypatch, env, expected):
    looked_up = []

    def fake_index_exists(index_path, reason=""):
        looked_up.append(index_path)
        return True

    monkeypatch.setattr(target_tasks, "index_exists", fake_index_exists)
    for name in ("MOZ_AUTOMATION", "TASKGRAPH_SKIP_CRON_INDEX_CHECK"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)

    params = {"project": "mozilla-central", "head_rev": "abcdef"}
    assert (
        target_tasks.cron_index_exists({"trust-domain": "gecko"}, params, "nightly-all")
        is expected
    )
    assert looked_up == (
        ["gecko.v2.mozilla-central.revision.abcdef.taskgraph.decision-nightly-all"]
        if expected
        else []
    )


if __name__ == "__main__":
    main()
