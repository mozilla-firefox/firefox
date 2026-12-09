# Any copyright is dedicated to the Public Domain.
# https://creativecommons.org/publicdomain/zero/1.0/
"""
Tests for the raptor test transforms
"""

from types import SimpleNamespace

import mozunit
import pytest

from gecko_taskgraph.transforms.test import raptor


def run_handle_detect_mode(env=None, gecko_profile=False, **test):
    try_config = {"env": env or {}}
    if gecko_profile:
        try_config["gecko-profile"] = True
    config = SimpleNamespace(params={"try_task_config": try_config})
    test = {
        "app": "firefox",
        "test-name": "browsertime-benchmark-firefox-speedometer3",
        "test-platform": "linux2404-64-shippable/opt",
        "max-run-time": 2100,
        **test,
        "mozharness": {
            "script": "raptor_script.py",
            "extra-options": [],
            **test.get("mozharness", {}),
        },
    }
    return next(raptor.handle_detect_mode(config, [test]))


@pytest.mark.parametrize(
    "env, test, expected",
    [
        ({}, {}, 2100),
        ({"MOZ_RAPTOR_DETECT_MODE": "sequence"}, {}, raptor.DETECT_MODE_MAX_RUN_TIME),
        ({"MOZ_RAPTOR_DETECT_MODE": ""}, {}, 2100),
        (
            {},
            {"mozharness": {"extra-options": ["--detect-mode=sequence"]}},
            raptor.DETECT_MODE_MAX_RUN_TIME,
        ),
        (
            {},
            {"mozharness": {"extra-options": ["--detect-mode", "sequence"]}},
            raptor.DETECT_MODE_MAX_RUN_TIME,
        ),
        ({}, {"mozharness": {"extra-options": ["--chimera"]}}, 2100),
        # Tasks that already have more time than that keep it.
        ({"MOZ_RAPTOR_DETECT_MODE": "sequence"}, {"max-run-time": 20000}, 20000),
        # The detect modes are for Firefox desktop only.
        ({"MOZ_RAPTOR_DETECT_MODE": "sequence"}, {"app": "chrome"}, 2100),
        (
            {"MOZ_RAPTOR_DETECT_MODE": "sequence"},
            {"test-platform": "android-hw-a55-14-0-aarch64-shippable/opt"},
            2100,
        ),
    ],
)
def test_detect_mode_max_run_time(env, test, expected):
    assert run_handle_detect_mode(env, **test)["max-run-time"] == expected


@pytest.mark.parametrize(
    "env, test, expected",
    [
        ({}, {}, "raptor_script.py"),
        ({"MOZ_RAPTOR_DETECT_MODE": "sequence"}, {}, raptor.MULTI_BUILD_SCRIPT),
        (
            {},
            {"mozharness": {"extra-options": ["--detect-mode=sequence"]}},
            raptor.MULTI_BUILD_SCRIPT,
        ),
        # The detect modes are for Firefox desktop only.
        ({"MOZ_RAPTOR_DETECT_MODE": "sequence"}, {"app": "chrome"}, "raptor_script.py"),
        # The tasks that profile the browser don't use them.
        (
            {"MOZ_RAPTOR_DETECT_MODE": "sequence"},
            {"mozharness": {"extra-options": ["--etw-profile"]}},
            "raptor_script.py",
        ),
        (
            {"MOZ_RAPTOR_DETECT_MODE": "sequence"},
            {"test-platform": "android-hw-a55-14-0-aarch64-shippable/opt"},
            "raptor_script.py",
        ),
    ],
)
def test_detect_mode_script(env, test, expected):
    assert run_handle_detect_mode(env, **test)["mozharness"]["script"] == expected


def test_detect_mode_is_not_used_by_a_try_push_that_profiles():
    test = run_handle_detect_mode(
        {"MOZ_RAPTOR_DETECT_MODE": "sequence"}, gecko_profile=True
    )

    assert test["mozharness"]["script"] == "raptor_script.py"
    assert test["max-run-time"] == 2100


def test_detect_mode_option_keeps_its_script_on_a_try_push_that_profiles():
    test = run_handle_detect_mode(
        gecko_profile=True,
        mozharness={"extra-options": ["--detect-mode=sequence"]},
    )

    assert test["mozharness"]["script"] == raptor.MULTI_BUILD_SCRIPT


@pytest.mark.parametrize(
    "test, options",
    [
        ({"app": "chrome"}, []),
        ({"test-platform": "android-hw-a55-14-0-aarch64-shippable/opt"}, []),
        ({}, ["--etw-profile"]),
    ],
)
def test_detect_mode_option_on_a_task_that_cannot_use_one(test, options):
    mozharness = {"extra-options": ["--detect-mode=sequence", *options]}

    with pytest.raises(Exception, match="can't use one"):
        run_handle_detect_mode(mozharness=mozharness, **test)


EXTRA_BUILD = "--extra-build=base=https://example.com/target.tar.xz"


def test_extra_build_with_a_detect_mode():
    test = run_handle_detect_mode(
        mozharness={"extra-options": ["--detect-mode=sequence", EXTRA_BUILD]}
    )

    assert test["mozharness"]["script"] == raptor.MULTI_BUILD_SCRIPT


@pytest.mark.parametrize(
    "env, test",
    [
        ({}, {}),
        # A detect mode that the task can't use is no better.
        ({"MOZ_RAPTOR_DETECT_MODE": "sequence"}, {"app": "chrome"}),
    ],
)
def test_extra_build_without_a_detect_mode(env, test):
    test["mozharness"] = {"extra-options": [EXTRA_BUILD]}

    with pytest.raises(Exception, match="doesn't use a detect mode"):
        run_handle_detect_mode(env, **test)


def test_detect_mode_without_try_config():
    config = SimpleNamespace(params={})
    test = {
        "app": "firefox",
        "test-platform": "linux2404-64-shippable/opt",
        "max-run-time": 2100,
    }
    assert next(raptor.handle_detect_mode(config, [test]))["max-run-time"] == 2100


def run_add_detect_tasks(**test):
    test = {
        "test-name": "browsertime-benchmark-firefox-speedometer3",
        "try-name": "browsertime-benchmark-firefox-speedometer3",
        "test-platform": "linux2404-64-shippable/opt",
        "treeherder-symbol": "Btime(sp3)",
        "run-on-projects": ["trunk"],
        "tier": 1,
        "mozharness": {"extra-options": ["--test=speedometer3"]},
        **test,
    }
    return list(raptor.add_detect_tasks(SimpleNamespace(params={}), [test]))


@pytest.mark.parametrize("platform", raptor.DETECT_TASK_PLATFORMS)
def test_detect_task_is_added(platform):
    detect_test, test = run_add_detect_tasks(**{"test-platform": platform})

    assert test["test-name"] == "browsertime-benchmark-firefox-speedometer3"
    assert test["run-on-projects"] == ["trunk"]
    assert test["mozharness"]["extra-options"] == ["--test=speedometer3"]

    assert detect_test["test-name"] == test["test-name"] + "-detect"
    assert detect_test["try-name"] == test["try-name"] + "-detect"
    assert detect_test["treeherder-symbol"] == "Btime(sp3-detect)"
    assert detect_test["run-on-projects"] == ["autoland-only"]
    assert detect_test["tier"] == test["tier"]
    # It runs the same test, with the same options.
    assert detect_test["mozharness"]["extra-options"] == [
        "--test=speedometer3",
        "--detect-mode=sequence",
    ]


@pytest.mark.parametrize(
    "test",
    [
        {"test-name": "browsertime-benchmark-firefox-speedometer3-a11y"},
        {"test-name": "browsertime-benchmark-firefox-speedometer3-native-profiling"},
        {"test-name": "browsertime-benchmark-chrome-speedometer3"},
        {"test-platform": "windows11-64-24h2-hw-ref-shippable/opt"},
        {"test-platform": "linux2404-64/opt"},
    ],
)
def test_detect_task_is_only_added_for_its_test_and_platform(test):
    assert len(run_add_detect_tasks(**test)) == 1


@pytest.mark.parametrize(
    "label, expected",
    [
        (raptor.SP3_CRITICAL_TESTS[1], 12),
        (raptor.SP3_CRITICAL_TESTS[1] + "-detect", None),
    ],
)
def test_detect_task_is_not_duplicated_on_autoland(label, expected):
    config = SimpleNamespace(params={"project": "autoland"})
    (task,) = raptor.setup_autoland_retriggers(config, [{"label": label}])

    assert task["attributes"].get("task_duplicates") == expected


if __name__ == "__main__":
    mozunit.main()
