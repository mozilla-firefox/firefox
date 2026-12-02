# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import hashlib
import unittest
from pathlib import Path
from shutil import rmtree
from tempfile import mkdtemp
from unittest import mock

import mozunit

from mozbuild.action import rust_artifact_hashes


class TestRustArtifactHashes(unittest.TestCase):
    def setUp(self):
        self.objdir = Path(mkdtemp())

    def tearDown(self):
        rmtree(self.objdir)

    def _profile(self, *parts, fingerprint=True):
        profile = self.objdir.joinpath(*parts)
        (profile / "deps").mkdir(parents=True)
        if fingerprint:
            (profile / ".fingerprint").mkdir()
        return profile / "deps"

    def _write(self, path, content):
        path.write_bytes(content)
        return hashlib.sha256(content).hexdigest()

    def test_deps_dirs(self):
        host = self._profile("release")
        target = self._profile("x86_64-unknown-linux-gnu", "release")
        self._profile("dist", fingerprint=False)
        self._profile("x86_64-unknown-linux-gnu", "other", fingerprint=False)

        self.assertEqual(
            list(rust_artifact_hashes.deps_dirs(str(self.objdir))),
            [str(host), str(target)],
        )

    def test_output(self):
        host = self._profile("release")
        target = self._profile("x86_64-unknown-linux-gnu", "release")
        macro = self._write(host / "libserde_derive-1.so", b"macro")
        rlib = self._write(target / "libgkrust-2.rlib", b"rlib")
        rmeta = self._write(target / "libgkrust-2.rmeta", b"rmeta")
        self._write(target / "gkrust-2.d", b"ignored")
        self._write(target / "libignored.a", b"ignored")

        output = self.objdir / "hashes.txt"
        with mock.patch.object(
            rust_artifact_hashes.buildconfig, "topobjdir", str(self.objdir)
        ):
            rust_artifact_hashes.main([str(output)])

        self.assertEqual(
            output.read_text().splitlines(),
            [
                f"{macro}  release/deps/libserde_derive-1.so",
                f"{rlib}  x86_64-unknown-linux-gnu/release/deps/libgkrust-2.rlib",
                f"{rmeta}  x86_64-unknown-linux-gnu/release/deps/libgkrust-2.rmeta",
            ],
        )


if __name__ == "__main__":
    mozunit.main()
