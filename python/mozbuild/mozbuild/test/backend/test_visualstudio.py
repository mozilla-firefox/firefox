# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import unittest
from unittest import mock
from xml.dom.minidom import parse

import mozpack.path as mozpath
from mozunit import main

from mozbuild.backend.visualstudio import VisualStudioBackend
from mozbuild.test.backend.common import BackendTester


class TestVisualStudioBackend(BackendTester):
    @unittest.skip("Failing inconsistently in automation.")
    def test_basic(self):
        """Ensure we can consume our stub project."""

        env = self._consume("visual-studio", VisualStudioBackend)

        msvc = os.path.join(env.topobjdir, "msvc")
        self.assertTrue(os.path.isdir(msvc))

        self.assertTrue(os.path.isfile(os.path.join(msvc, "mozilla.sln")))
        self.assertTrue(os.path.isfile(os.path.join(msvc, "mozilla.props")))
        self.assertTrue(os.path.isfile(os.path.join(msvc, "mach.bat")))
        self.assertTrue(os.path.isfile(os.path.join(msvc, "binary_my_app.vcxproj")))
        self.assertTrue(os.path.isfile(os.path.join(msvc, "target_full.vcxproj")))
        self.assertTrue(os.path.isfile(os.path.join(msvc, "library_dir1.vcxproj")))
        self.assertTrue(os.path.isfile(os.path.join(msvc, "library_dir1.vcxproj.user")))

        d = parse(os.path.join(msvc, "library_dir1.vcxproj"))
        self.assertEqual(d.documentElement.tagName, "Project")
        els = d.getElementsByTagName("ClCompile")
        self.assertEqual(len(els), 2)

        # mozilla-config.h should be explicitly listed as an include.
        els = d.getElementsByTagName("NMakeForcedIncludes")
        self.assertEqual(len(els), 1)
        self.assertEqual(
            els[0].firstChild.nodeValue, "$(TopObjDir)\\dist\\include\\mozilla-config.h"
        )

        # LOCAL_INCLUDES get added to the include search path.
        els = d.getElementsByTagName("NMakeIncludeSearchPath")
        self.assertEqual(len(els), 1)
        includes = els[0].firstChild.nodeValue.split(";")
        self.assertIn(os.path.normpath("$(TopSrcDir)/includeA/foo"), includes)
        self.assertIn(os.path.normpath("$(TopSrcDir)/dir1"), includes)
        self.assertIn(os.path.normpath("$(TopObjDir)/dir1"), includes)
        self.assertIn(os.path.normpath("$(TopObjDir)\\dist\\include"), includes)

        # DEFINES get added to the project.
        els = d.getElementsByTagName("NMakePreprocessorDefinitions")
        self.assertEqual(len(els), 1)
        defines = els[0].firstChild.nodeValue.split(";")
        self.assertIn("DEFINEFOO", defines)
        self.assertIn("DEFINEBAR=bar", defines)

    def test_project_headers(self):
        env = self._get_environment("visual-studio")
        backend = VisualStudioBackend(env)
        headers = mozpath.join(env.topobjdir, "headers")
        os.makedirs(mozpath.join(headers, "dir.h"))
        for name in ("b.h", "a.h", ".hidden.h", "a.c"):
            with open(mozpath.join(headers, name), "w"):
                pass
        path = mozpath.relpath(headers, env.topsrcdir)
        with mock.patch.object(backend, "_write_vs_project") as write_vs_project:
            backend._write_projects_for_sources(
                {"present": path, "missing": mozpath.join(path, "missing")},
                "library",
                env.topobjdir,
            )
        self.assertEqual(
            {c.args[2]: c.kwargs["headers"] for c in write_vs_project.call_args_list},
            {
                "missing": [],
                "present": [
                    os.path.normpath(mozpath.join("$(TopSrcDir)", path, name))
                    for name in ("a.h", "b.h")
                ],
            },
        )


if __name__ == "__main__":
    main()
