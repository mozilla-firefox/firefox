# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import subprocess
import sys
import tempfile
import unittest

import buildconfig
import mozpack.path as mozpath
from mozfile import json
from mozunit import main

SCRIPT = """
import json
import os
import sys
import buildconfig
result = {
    "topobjdir": buildconfig.topobjdir,
    "topsrcdir": buildconfig.topsrcdir,
    "configenvironment_imported": "mozbuild.backend.configenvironment" in sys.modules,
    "substs_shared": buildconfig.substs is buildconfig.partial_config.substs,
    "defines_shared": buildconfig.defines is buildconfig.partial_config.defines,
    "get_dependencies_shared": (
        buildconfig.get_dependencies == buildconfig.partial_config.get_dependencies
    ),
    "base_imported": "mozbuild.base" in sys.modules,
    "has_missing": hasattr(buildconfig, "missing"),
}
os.chdir(sys.argv[1])
buildconfig.topobjdir = sys.argv[1]
result["config_topobjdir"] = buildconfig.config.topobjdir
print(json.dumps(result))
"""


OTHER_CHECKOUT_SCRIPT = """
import json
import sys
import buildconfig
print(json.dumps({
    "topobjdir": buildconfig.topobjdir,
    "topsrcdir": buildconfig.topsrcdir,
    "base_imported": "mozbuild.base" in sys.modules,
}))
"""


class TestBuildConfig(unittest.TestCase):
    def _run_in_objdir(self, script, mozinfo_topsrcdir):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        tmpdir = os.path.realpath(tmp.name)
        objdir = os.path.join(tmpdir, "objdir")
        cwd = os.path.join(objdir, "a", "b")
        other = os.path.join(tmpdir, "other")
        os.makedirs(cwd)
        os.mkdir(other)
        with open(os.path.join(objdir, "mozinfo.json"), "w") as fh:
            json.dump({"topsrcdir": mozinfo_topsrcdir or tmpdir}, fh)
        output = subprocess.check_output(
            [sys.executable, "-c", script, other], cwd=cwd, text=True
        )
        return mozpath.normsep(objdir), mozpath.normsep(tmpdir), json.loads(output)

    def test_buildconfig_objdir_other_checkout(self):
        objdir, tmpdir, result = self._run_in_objdir(OTHER_CHECKOUT_SCRIPT, None)
        self.assertEqual(
            result,
            {"topobjdir": objdir, "topsrcdir": tmpdir, "base_imported": True},
        )

    def test_buildconfig_objdir(self):
        objdir, _, result = self._run_in_objdir(SCRIPT, buildconfig.topsrcdir)
        self.assertEqual(
            result,
            {
                "topobjdir": mozpath.normsep(objdir),
                "topsrcdir": buildconfig.topsrcdir,
                "configenvironment_imported": False,
                "substs_shared": True,
                "defines_shared": True,
                "get_dependencies_shared": True,
                "base_imported": False,
                "has_missing": False,
                "config_topobjdir": mozpath.normsep(objdir),
            },
        )


if __name__ == "__main__":
    main()
