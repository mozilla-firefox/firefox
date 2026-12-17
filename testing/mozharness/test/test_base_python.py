import os
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import mozunit
import pytest
from mozharness.base import python

here = os.path.dirname(os.path.abspath(__file__))


class TestVirtualenvMixin(unittest.TestCase):
    def test_package_versions(self):
        example = os.path.join(here, "pip-freeze.example.txt")
        output = open(example).read()
        mixin = python.VirtualenvMixin()
        packages = mixin.package_versions(output)

        # from the file
        expected = {
            "MakeItSo": "0.2.6",
            "PyYAML": "3.10",
            "Tempita": "0.5.1",
            "WebOb": "1.2b3",
            "coverage": "3.5.1",
            "logilab-astng": "0.23.1",
            "logilab-common": "0.57.1",
            "mozdevice": "0.2",
            "mozhttpd": "0.3",
            "mozinfo": "0.3.3",
            "nose": "1.1.2",
            "pyflakes": "0.5.0",
            "pylint": "0.25.1",
            "virtualenv": "1.7.1.2",
            "wsgiref": "0.1.2",
        }

        self.assertEqual(packages, expected)


@pytest.mark.parametrize("uv", [None, "/tools/uv"])
@pytest.mark.parametrize("offline", [False, True])
def test_install_module_package_sources(tmp_path, uv, offline):
    config = {
        options["dest"]: options["default"]
        for _, options in python.virtualenv_config_options
        if "default" in options
    }
    if offline:
        config.update(pip_index=False, find_links=[str(tmp_path)])
    harness = Mock(config=config)
    harness.query_python_constraints.return_value = [str(tmp_path / "constraints.txt")]
    harness.query_abs_dirs.return_value = {"abs_work_dir": str(tmp_path)}
    harness.query_env.return_value = {}
    harness.query_virtualenv_path.return_value = str(tmp_path / "venv")
    harness.query_python_path.return_value = str(tmp_path / "venv/bin/python")
    with patch.object(python, "get_uv_executable", return_value=uv), patch(
        "urllib.request.urlopen", side_effect=AssertionError("Unexpected source probe")
    ):
        python.VirtualenvMixin.install_module(harness, module="six==1.16.0")
    command = harness.retry.call_args.kwargs["args"][0]
    assert ("--no-index" in command) == offline
    assert ("--find-links" in command) == offline
    if offline:
        assert command[command.index("--find-links") + 1] == str(tmp_path)
    assert not any("pypi.pub.build.mozilla.org" in arg for arg in command)
    assert command[command.index("--constraint") + 1] == str(
        tmp_path / "constraints.txt"
    )
    assert command[-1] == "six==1.16.0"


@pytest.mark.parametrize("uv", [None, "/tools/uv"])
def test_create_virtualenv_seed_wheels(tmp_path, uv):
    wheels = tmp_path / "src" / "third_party" / "python" / "_venv" / "wheels"
    wheels.mkdir(parents=True)
    for name in ("pip-26.3", "setuptools-82.0.1", "wheel-0.45.1"):
        (wheels / f"{name}-py3-none-any.whl").touch()
    harness = Mock(config={"virtualenv_path": "venv"}, _virtualenv_modules=[])
    harness.query_abs_dirs.return_value = {
        "abs_work_dir": str(tmp_path),
        "abs_src_dir": str(tmp_path / "src"),
    }
    harness.query_virtualenv_path.return_value = str(tmp_path / "venv")
    harness.query_python_path.return_value = str(tmp_path / "venv/bin/python")
    harness._is_windows.return_value = False
    harness._is_darwin.return_value = False
    with patch.object(python, "get_uv_executable", return_value=uv):
        python.VirtualenvMixin.create_virtualenv(harness)
    seed = [
        call.args[0]
        for call in harness.run_command.call_args_list
        if "--only-binary" in call.args[0]
    ][0]
    seeded = [os.path.basename(arg) for arg in seed if arg.endswith(".whl")]
    expected = ["setuptools-82.0.1-py3-none-any.whl", "wheel-0.45.1-py3-none-any.whl"]
    if not uv:
        expected.insert(0, "pip-26.3-py3-none-any.whl")
    assert seeded == expected


@pytest.mark.parametrize(
    "filename", ["requirements-mozbase.txt", "requirements-marionette.txt"]
)
def test_testing_constraints_path(tmp_path, filename):
    from mozharness.mozilla.testing.testbase import TestingMixin

    harness = TestingMixin.__new__(TestingMixin)
    harness.python_constraints = filename
    harness.query_abs_dirs = Mock(return_value={"abs_test_install_dir": str(tmp_path)})
    assert harness.query_python_constraints() == [str(tmp_path / "config" / filename)]
    assert python.VirtualenvMixin().query_python_constraints() == []


@pytest.mark.parametrize("fetched", [True, False])
def test_ondemand_symbols_use_fetched_zip(tmp_path, fetched):
    from mozharness.mozilla.testing.testbase import TestingMixin

    url = "https://example.com/target.crashreporter-symbols.zip"
    symbols_zip = tmp_path / "target.crashreporter-symbols.zip"
    if fetched:
        symbols_zip.write_bytes(b"")
    harness = TestingMixin.__new__(TestingMixin)
    harness.config = {"download_symbols": "ondemand"}
    harness.symbols_url = url
    harness.query_abs_dirs = Mock(return_value={"abs_fetches_dir": str(tmp_path)})
    harness.retry = lambda action, kwargs=None, **_: action(**(kwargs or {}))

    harness._download_and_extract_symbols()

    assert harness.symbols_url == url
    assert harness.symbols_path == (symbols_zip.as_uri() if fetched else url)


EN_US_SYMBOLS = (
    "https://tc.example/artifacts/public/build/en-US/target.crashreporter-symbols.zip"
)
ROOT_SYMBOLS = (
    "https://tc.example/artifacts/public/build/target.crashreporter-symbols.zip"
)


def _symbols_harness(responses, symbols_url=EN_US_SYMBOLS):
    from mozharness.mozilla.testing.testbase import TestingMixin

    harness = TestingMixin.__new__(TestingMixin)
    harness.symbols_url = None
    harness.installer_url = "https://tc.example/artifacts/public/build/target.apk"
    harness.query_prefixed_build_dir_url = Mock(return_value=symbols_url)
    harness.info = harness.warning = Mock()
    opened = []

    def urlopen(url, **_):
        opened.append(url)
        code = responses.get(url, 200)
        if code != 200:
            raise HTTPError(url, code, "", {}, None)

    harness._urlopen = urlopen
    return harness, opened


def test_symbols_url_en_us_found():
    harness, opened = _symbols_harness({})
    assert harness.query_symbols_url(raise_on_failure=True) == EN_US_SYMBOLS
    assert opened == [EN_US_SYMBOLS]


def test_symbols_url_en_us_missing_uses_root():
    harness, opened = _symbols_harness({EN_US_SYMBOLS: 404})
    assert harness.query_symbols_url(raise_on_failure=True) == ROOT_SYMBOLS
    assert opened == [EN_US_SYMBOLS, ROOT_SYMBOLS]


@pytest.mark.parametrize(
    "responses",
    [{EN_US_SYMBOLS: 503}, {EN_US_SYMBOLS: 404, ROOT_SYMBOLS: 404}],
    ids=["en-us-503-not-fallback", "both-404"],
)
def test_symbols_url_failure_raises(responses):
    harness, opened = _symbols_harness(responses)
    with pytest.raises(HTTPError):
        harness.query_symbols_url(raise_on_failure=True)
    assert harness.symbols_url is None
    assert opened == list(responses)


def test_symbols_url_root_missing_raises_without_fallback():
    harness, opened = _symbols_harness({ROOT_SYMBOLS: 404}, symbols_url=ROOT_SYMBOLS)
    with pytest.raises(HTTPError):
        harness.query_symbols_url(raise_on_failure=True)
    assert harness.symbols_url is None
    assert opened == [ROOT_SYMBOLS]


def test_symbols_url_fallback_failure_warns_with_fallback_url():
    harness, opened = _symbols_harness({EN_US_SYMBOLS: 404, ROOT_SYMBOLS: 503})
    harness.warning = Mock()
    with pytest.raises(HTTPError):
        harness.query_symbols_url(raise_on_failure=True)
    assert opened == [EN_US_SYMBOLS, ROOT_SYMBOLS]
    message = harness.warning.call_args.args[0]
    assert f"Cannot open symbols url {ROOT_SYMBOLS} " in message
    assert "503" in message


if __name__ == "__main__":
    mozunit.main()
