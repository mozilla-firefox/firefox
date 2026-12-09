# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
# ---
import traceback
from contextlib import ExitStack
from os import environ
from pathlib import Path
from shutil import copyfile

import mozfile
import mozinfo
import mozinstall
import yaml
from mach.decorators import Command, CommandArgument

dte_root = Path("testing") / "dte-ui-test"
test_root = Path("tests")
DEFAULT_KEY = "key.yaml"


def hydrate_result(entry: dict) -> str:
    result = entry["result"]
    if not isinstance(result, dict):
        return result
    return result[mozinfo.os]


def hydrate_subtests(entry: dict, prefix: str, manifest: dict):
    for subtest in entry:
        entry[subtest]["result"] = hydrate_result(entry[subtest])
        key = prefix + ".py::" + subtest
        if "exclusions" in entry[subtest]:
            if exclude_test(entry[subtest]["exclusions"]):
                print(f"Excluding {key} for above reason.")
                continue
        manifest[key] = entry[subtest]


def exclude_test(exclusions: list) -> bool:
    # This will need to be expanded as we find more ways to exclude tests
    if mozinfo.os in exclusions:
        print(f"Test excluded because os is {mozinfo.os}")
        return True
    return False


def hydrate(manifest: dict) -> dict:
    hydrated = {}
    for suite in manifest:
        for testname in manifest[suite]:
            prefix = str(test_root / suite / testname)
            if "exclusions" in manifest[suite][testname]:
                if exclude_test(manifest[suite][testname]["exclusions"]):
                    print(f"Excluding {prefix} for above reason.")
                    continue
            if "result" not in manifest[suite][testname]:
                hydrate_subtests(manifest[suite][testname], prefix, hydrated)
                continue
            entry = manifest[suite][testname]
            entry["result"] = hydrate_result(entry)
            hydrated[prefix + ".py"] = entry
    return hydrated


def find_selected(manifest: dict, conditions: str) -> dict:
    hydrated_manifest = hydrate(manifest)
    for condition in conditions.split(","):
        status_name, status_value = condition.split("=")
        if status_value.isdigit():
            status_value = int(status_value)
        hydrated_manifest = {
            k: v for k, v in hydrated_manifest.items() if v[status_name] == status_value
        }
    return hydrated_manifest


def select(manifest: dict, conditions: str) -> list:
    return list(find_selected(manifest, conditions).keys())


def select_by_split(manifest: dict, splits: list, conditions="") -> list:
    if conditions:
        hydrated_manifest = find_selected(manifest, conditions)
    else:
        hydrated_manifest = hydrate(manifest)

    selected = []
    for split in splits:
        selected.extend([
            test
            for test in hydrated_manifest
            if split in hydrated_manifest[test]["splits"]
        ])
    return selected


def move_tests(manifest: dict, condition: str, overwrite=False) -> list:
    print(f"#{condition}#")
    src = environ.get("DTE_TEST_ORIGIN")
    if not src:
        raise ValueError("DTE_TEST_ORIGIN must exist in env to copy files.")
    if condition != "all":
        hydrated_manifest = select(manifest, condition)
    else:
        hydrated_manifest = hydrate(manifest)
    for testname_ in hydrated_manifest:
        testname = testname_
        if "::" in testname:
            testname = testname.split("::")[0]
        src_test = Path(src) / Path(testname)
        dst_test = dte_root / Path(testname)
        if not src_test.is_file():
            raise FileNotFoundError(f"{str(src_test)} does not exist.")
        if dst_test.is_file() and not overwrite:
            print(f"Not overwriting {str(dst_test)}.")
            continue
        if not dst_test.parent.is_dir():
            print(f"Creating {dst_test.parent}...")
            dst_test.parent.mkdir()
            src_conftest = src_test.parent / "conftest.py"
            dst_conftest = dst_test.parent / "conftest.py"
            print(f"Copying {str(src_conftest)} to {str(dst_conftest)}")
            copyfile(src_conftest, dst_conftest)
        print(f"Copying {str(src_test)} to {str(dst_test)}")
        copyfile(src_test, dst_test)


def get_tests(manifest: dict, kwargs: dict) -> list:
    base_conditions = "" if kwargs["allow_nonpass"] else "result=pass"

    if conditions := kwargs.get("select"):
        if base_conditions:
            conditions = ",".join([base_conditions, conditions])
    else:
        conditions = base_conditions

    if kwargs.get("select_splits"):
        splits = kwargs["select_splits"].split(",")
        selected = select_by_split(manifest, splits, conditions)
        if not selected:
            raise ValueError("All tests eliminated by command line arguments")
        return [str(dte_root / test) for test in selected]
    if kwargs.get("select"):
        selected = select(manifest, conditions)
        if not selected:
            raise ValueError("All tests eliminated by command line arguments")
        return [
            str(dte_root / test) for test in selected if (dte_root / test).is_file()
        ]
    return []


def install_executables(fx_install_dir=None):
    fetches_dir = Path(environ["MOZ_FETCHES_DIR"])  # checked in build()
    if fetches_dir:
        suffix = ".exe" if mozinfo.os == "win" else ""
        environ["GECKODRIVER_LOC"] = str(
            (Path(fetches_dir) / f"geckodriver{suffix}").resolve(strict=True)
        )
        if mozinfo.os == "mac":
            # Install dmg if in MacOS
            if fx_install_dir is None:
                raise ValueError(
                    "Must have install dir for fetch-based MacOS Fx installs."
                )
            fx_dmg_loc = Path(fetches_dir) / "target.dmg"

            try:
                install_loc = Path(fx_install_dir) / "firefox"
                binary = mozinstall.get_binary(install_loc, "firefox")
            except mozinstall.InvalidBinary:
                install_loc = mozinstall.install(
                    fx_dmg_loc,
                    Path(fx_install_dir) / "firefox",
                )
                binary = mozinstall.get_binary(install_loc, "firefox")
        elif mozinfo.os == "linux":
            binary = Path(fetches_dir) / "firefox" / "firefox"
        elif mozinfo.os == "win":
            binary = Path(fetches_dir) / "firefox" / "firefox.exe"
        environ["BUILD_FX_LOC"] = str(binary)


@Command(
    "dte-ui-test",
    category="testing",
    virtualenv_name="dte-ui-test",
    description="Run automations to validate Fx Desktop builds",
)
@CommandArgument(
    "--allow-nonpass", action="store_true", help="Include tests where result!=pass"
)
@CommandArgument(
    "--binary-path", default=None, help="Firefox executable path for local run"
)
@CommandArgument(
    "--dry-run", action="store_true", help="Print what would have run and exit"
)
@CommandArgument(
    "--local", action="store_true", help="Run tasks locally; use xdist and local build"
)
@CommandArgument(
    "--move-tests",
    default=None,
    help="Move tests from DTE_TEST_ORIGIN that match key=value, or `all`",
)
@CommandArgument(
    "--select",
    default=None,
    help="Execute tests that match key=value,key2=value2 in test key",
)
@CommandArgument(
    "--select-splits",
    default=None,
    help="Execute tests by entries in the `split` field in key",
)
def build(command_context, binary_path, **kwargs):
    import pytest

    manifest_loc = dte_root / environ.get("TEST_KEY", DEFAULT_KEY)
    manifest = yaml.safe_load(open(manifest_loc))

    if kwargs.get("move_tests"):
        condition = kwargs["move_tests"]
        try:
            move_tests(manifest, condition)
            return 0
        except Exception:
            print(traceback.format_exc())
            return 1

    cmd = ["testing/dte-ui-test/"]
    flags = ["-s"] if environ.get("DTE_DEBUG") else ["-s", "-n", "auto"]
    cmd = get_tests(manifest, kwargs) or cmd

    if kwargs.get("dry_run"):
        print("pytest " + " ".join(cmd + flags))
        return 0

    if kwargs.get("local") and binary_path is None:
        environ["LOCAL_FX"] = command_context.get_binary_path()

    if binary_path is not None:
        environ["LOCAL_FX"] = binary_path

    with ExitStack() as stack:
        if environ.get("MOZ_FETCHES_DIR"):
            if mozinfo.os == "mac":
                install_executables(stack.enter_context(mozfile.TemporaryDirectory()))
            else:
                install_executables()

        return pytest.main(cmd + flags)
