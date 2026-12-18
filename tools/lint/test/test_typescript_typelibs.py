# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import shutil
import sys

import buildconfig
import mozpack.path as mozpath
import mozunit
import pytest

LINTER = "typescript-typelibs"
SERVICES = "generated/lib.gecko.services.d.ts"
TYPES_DIR = mozpath.join(buildconfig.topsrcdir, "tools/@types")

fixed = 0


# The tests replace stage_typelibs, so they do not need the node modules.
@pytest.fixture(autouse=True)
def run_setup():
    pass


@pytest.fixture
def stage(monkeypatch):
    sys.path.append(os.path.join(buildconfig.topsrcdir, "tools", "ts"))
    import typelibs

    def patch(write, rv=0):
        def stage_typelibs(topsrcdir, python, inputs_dir, stage_dir, log):
            os.makedirs(os.path.join(stage_dir, "generated"))
            write(stage_dir)
            return rv

        monkeypatch.setattr(typelibs, "stage_typelibs", stage_typelibs)

    return patch


def write_services(content):
    def write(stage_dir):
        with open(os.path.join(stage_dir, SERVICES), "w", encoding="utf-8") as fh:
            fh.write(content)

    return write


def lint_types(global_lint):
    return [
        (r.path, r.message, r.level)
        for r in global_lint([], root=buildconfig.topsrcdir)
    ]


def test_typelibs_up_to_date(global_lint, stage):
    stage(
        lambda stage_dir: shutil.copy(
            mozpath.join(TYPES_DIR, SERVICES), os.path.join(stage_dir, SERVICES)
        )
    )

    assert lint_types(global_lint) == []


def test_typelibs_out_of_date(global_lint, linter_module, stage):
    stage(write_services("stale\n"))

    assert lint_types(global_lint) == [
        (
            mozpath.join(TYPES_DIR, SERVICES),
            linter_module.TYPELIBS_OUT_OF_DATE_MESSAGE,
            "error",
        )
    ]


def test_typelibs_fix(global_lint, stage, tmp_path):
    stage(write_services("fixed\n"))

    assert global_lint([], root=str(tmp_path), fix=True) == []
    assert fixed == 1
    with open(tmp_path / "tools/@types" / SERVICES, encoding="utf-8") as fh:
        assert fh.read() == "fixed\n"


def test_typelibs_generation_failed(global_lint, linter_module, stage):
    stage(lambda stage_dir: None, rv=1)

    assert lint_types(global_lint) == [
        (TYPES_DIR, linter_module.TYPELIBS_GENERATION_FAILED_MESSAGE, "error")
    ]


if __name__ == "__main__":
    mozunit.main()
