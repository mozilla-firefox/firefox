# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

from pathlib import Path
from unittest.mock import Mock, patch

import mozunit
import pytest
from mozharness.base.log import FATAL
from mozharness.mozilla.testing import raptor_multi_build
from mozharness.mozilla.testing.raptor import Raptor
from mozharness.mozilla.testing.raptor_detect import NoPreviousRunError
from mozharness.mozilla.testing.raptor_multi_build import RaptorMultiBuild

SEQUENCE = {"detect_mode": "sequence"}
BASE_URL = "https://example.com/base.tar.xz"


@pytest.fixture(autouse=True)
def no_detect_mode_env(monkeypatch):
    monkeypatch.delenv("MOZ_RAPTOR_DETECT_MODE", raising=False)


@pytest.fixture
def finder():
    finder = Mock()
    finder.return_value.find.return_value = {"installer_url": "found-url"}
    with patch.dict(raptor_multi_build.EXTRA_BUILDS["base"], finder=finder):
        yield finder


def multi_build_harness(tmp_path, config=None):
    harness = RaptorMultiBuild.__new__(RaptorMultiBuild)
    harness.config = config or {}
    harness.app = "firefox"
    harness.gecko_profile = False
    harness.raptor_path = str(tmp_path / "raptor")
    harness.installer_url = "https://example.com/task/build/artifacts/target.tar.xz"
    harness.extra_binaries = {}
    harness.query_abs_dirs = Mock(return_value={"abs_work_dir": str(tmp_path)})
    harness.is_python_package_installed = Mock(return_value=False)
    harness.install_module = Mock()
    harness.info = Mock()
    harness.warning = Mock()
    harness.fatal = Mock(side_effect=SystemExit)
    harness.download_file = Mock(return_value=__file__)
    harness.install_app = Mock(return_value="path/to/base/firefox")
    return harness


@pytest.mark.parametrize(
    "config, env, app, expected",
    [
        ({}, {}, "firefox", {}),
        (SEQUENCE, {}, "firefox", {"base": None}),
        ({}, {"MOZ_RAPTOR_DETECT_MODE": "sequence"}, "firefox", {"base": None}),
        (
            {**SEQUENCE, "extra_builds": [f"base={BASE_URL}"]},
            {},
            "firefox",
            {"base": BASE_URL},
        ),
        # The extra builds are only tested when a detect mode is used.
        ({"extra_builds": [f"base={BASE_URL}"]}, {}, "firefox", {}),
        ({**SEQUENCE, "extra_builds": [f"base={BASE_URL}"]}, {}, "chrome", {}),
        (
            {**SEQUENCE, "extra_builds": [f"base={BASE_URL}"], "etw_profile": True},
            {},
            "firefox",
            {},
        ),
    ],
)
def test_extra_builds(tmp_path, monkeypatch, config, env, app, expected):
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    harness = multi_build_harness(tmp_path, config)
    harness.app = app

    assert harness.query_extra_builds() == expected


@pytest.mark.parametrize(
    "gecko_profile, config, expected",
    [
        (False, {}, "sequence"),
        (True, {}, None),
        (False, {"etw_profile": True}, None),
        (False, {"samply_profile": True}, None),
        (False, {"perf_profile": True}, None),
    ],
)
def test_no_detect_mode_when_profiling(tmp_path, gecko_profile, config, expected):
    harness = multi_build_harness(tmp_path, {**SEQUENCE, **config})
    harness.gecko_profile = gecko_profile

    assert harness.query_detect_mode() == expected


def test_extra_builds_have_to_be_known(tmp_path):
    harness = multi_build_harness(tmp_path, {"extra_builds": [f"other={BASE_URL}"]})

    with pytest.raises(SystemExit):
        harness.query_extra_builds()

    assert "Unknown extra builds: other" in harness.fatal.call_args.args[0]


@pytest.mark.parametrize(
    "config, app, installed, expected",
    [
        (SEQUENCE, "firefox", False, True),
        (SEQUENCE, "firefox", True, False),
        (SEQUENCE, "chrome", False, False),
        # mozdetect is what compares the builds of a detect mode.
        ({"extra_builds": [f"base={BASE_URL}"]}, "firefox", False, False),
    ],
)
def test_detect_mode_installs_mozdetect(tmp_path, config, app, installed, expected):
    harness = multi_build_harness(tmp_path, config)
    harness.app = app
    harness.is_python_package_installed.return_value = installed

    with patch.object(Raptor, "create_virtualenv") as create_virtualenv:
        harness.create_virtualenv()

    create_virtualenv.assert_called_once()
    assert harness.install_module.called == expected
    if expected:
        assert harness.install_module.call_args.kwargs["requirements"] == [
            str(tmp_path / "raptor" / "requirements-detect.txt")
        ]


@pytest.mark.parametrize(
    "config, env, expected",
    [
        ({}, {}, "application"),
        (SEQUENCE, {}, "extra-builds/main/application"),
        ({}, {"MOZ_RAPTOR_DETECT_MODE": "sequence"}, "extra-builds/main/application"),
    ],
)
def test_build_being_tested_is_installed_next_to_the_extra_builds(
    tmp_path, monkeypatch, config, env, expected
):
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    harness = multi_build_harness(tmp_path, config)
    del harness.query_abs_dirs
    dirs = {
        "abs_work_dir": str(tmp_path),
        "abs_app_install_dir": str(tmp_path / "application"),
    }

    with patch.object(Raptor, "query_abs_dirs", return_value=dirs):
        assert harness.query_abs_dirs()["abs_app_install_dir"] == str(
            tmp_path / expected
        )


def test_builds_are_installed_at_paths_of_the_same_length():
    assert {len(name) for name in raptor_multi_build.EXTRA_BUILDS} == {
        len(raptor_multi_build.MAIN_BUILD)
    }


def test_extra_builds_are_installed(tmp_path):
    harness = multi_build_harness(tmp_path, SEQUENCE)
    harness.install_extra_build = Mock()

    with patch.object(Raptor, "install") as install:
        harness.install()

    install.assert_called_once()
    harness.install_extra_build.assert_called_once_with("base", None)


def test_extra_build_is_installed_from_url(tmp_path, finder):
    harness = multi_build_harness(tmp_path)

    harness.install_extra_build("base", BASE_URL)

    finder.assert_not_called()
    assert harness.download_file.call_args.args == (BASE_URL,)
    assert harness.download_file.call_args.kwargs["error_level"] == FATAL
    assert harness.extra_binaries == {"base": "path/to/base/firefox"}
    install = harness.install_app.call_args.kwargs
    assert install["installer_path"] == str(Path(__file__).resolve())
    assert install["target_dir"] == str(
        tmp_path / "extra-builds" / "base" / "application"
    )


def test_extra_build_is_found(tmp_path, monkeypatch, finder):
    monkeypatch.setenv("TASK_ID", "current-task")
    harness = multi_build_harness(tmp_path)

    harness.install_extra_build("base")

    assert finder.call_args.args == ("current-task", harness.installer_url)
    assert harness.download_file.call_args.args == ("found-url",)
    assert harness.download_file.call_args.kwargs["error_level"] == FATAL
    assert harness.extra_binaries == {"base": "path/to/base/firefox"}
    harness.warning.assert_not_called()


def test_inexact_extra_build_is_warned_about(tmp_path, finder):
    finder.return_value.find.return_value = {
        "installer_url": "found-url",
        "exact": False,
    }
    harness = multi_build_harness(tmp_path)

    harness.install_extra_build("base")

    assert harness.extra_binaries == {"base": "path/to/base/firefox"}
    assert "not a build of the revision" in harness.warning.call_args.args[0]


def test_task_fails_when_extra_build_is_not_found(tmp_path, finder):
    finder.return_value.find.side_effect = Exception("nothing found")
    harness = multi_build_harness(tmp_path)

    with pytest.raises(SystemExit):
        harness.install_extra_build("base")

    assert "nothing found" in harness.fatal.call_args.args[0]
    harness.download_file.assert_not_called()


def test_extra_build_is_skipped_on_the_first_run_of_a_task(tmp_path, finder):
    finder.return_value.find.side_effect = NoPreviousRunError("no earlier run")
    harness = multi_build_harness(tmp_path, SEQUENCE)

    harness.install_extra_build("base")

    assert harness.extra_binaries == {}
    harness.fatal.assert_not_called()
    harness.download_file.assert_not_called()
    assert "no earlier run" in harness.warning.call_args.args[0]
    assert harness.info.call_args.args[0].startswith("TinderboxPrint: base build")
    with patch.object(Raptor, "raptor_options", return_value=[]):
        assert harness.raptor_options() == []


@pytest.mark.parametrize(
    "config, binaries, expected",
    [
        (SEQUENCE, {}, []),
        (
            SEQUENCE,
            {"base": "path/to/base/firefox"},
            [
                "--base-binary",
                "path/to/base/firefox",
                "--detect-mode",
                "sequence",
            ],
        ),
    ],
)
def test_extra_builds_are_given_to_raptor(tmp_path, config, binaries, expected):
    harness = multi_build_harness(tmp_path, config)
    harness.extra_binaries = binaries

    with patch.object(Raptor, "raptor_options", return_value=["--test", "a-test"]):
        assert harness.raptor_options() == ["--test", "a-test"] + expected


if __name__ == "__main__":
    mozunit.main()
