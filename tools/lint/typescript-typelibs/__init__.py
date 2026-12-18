# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import shutil
import sys
import tempfile

from eslint import setup_helper
from mozbuild.nodeutil import check_node_executables_valid
from mozlint import result

TYPELIBS_OUT_OF_DATE_MESSAGE = (
    "The TypeScript typelibs are out of date. "
    "Run `./mach ts update` and commit the result."
)

TYPELIBS_GENERATION_FAILED_MESSAGE = (
    "Generating the TypeScript typelibs failed. See the errors above."
)


def setup(root, **lintargs):
    if not check_node_executables_valid():
        return 1

    setup_helper.set_project_root(root)
    return setup_helper.eslint_maybe_setup()


def lint(paths, config, fix=None, **lintargs):
    root = lintargs["root"]
    sys.path.append(os.path.join(root, "tools", "ts"))
    from typelibs import TYPES_DIR, stage_typelibs, staged_differences

    types_dir = os.path.join(root, TYPES_DIR)
    with tempfile.TemporaryDirectory() as tmp:
        stage_dir = os.path.join(tmp, "stage")
        if stage_typelibs(
            root,
            sys.executable,
            os.path.join(tmp, "inputs"),
            stage_dir,
            lintargs["log"].debug,
        ):
            return [
                result.from_config(
                    config,
                    path=types_dir,
                    message=TYPELIBS_GENERATION_FAILED_MESSAGE,
                    level="error",
                )
            ]
        differences = staged_differences(stage_dir, types_dir)
        if fix and differences:
            shutil.copytree(stage_dir, types_dir, dirs_exist_ok=True)
            return {"results": [], "fixed": len(differences)}
    return [
        result.from_config(
            config,
            path=os.path.join(types_dir, path),
            message=TYPELIBS_OUT_OF_DATE_MESSAGE,
            level="error",
        )
        for path in differences
    ]
