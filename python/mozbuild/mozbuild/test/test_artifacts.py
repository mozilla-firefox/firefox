# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import functools
import os
import shutil
import subprocess
import tarfile
import tempfile
import unittest
import zipfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from io import BytesIO
from unittest import TestCase, mock

import buildconfig
import mozpack.path as mozpath
import mozunit
from mach.util import UserError
from taskcluster.exceptions import TaskclusterRestFailure

from mozbuild.artifacts import (
    AndroidArtifactJob,
    ArtifactJob,
    Artifacts,
    GeckoJobConfiguration,
    LinuxArtifactJob,
    MacArtifactJob,
    TaskCache,
    ThunderbirdJobConfiguration,
    UnfilteredProjectPackageArtifactJob,
    WinArtifactJob,
)


class FakeArtifactJob(ArtifactJob):
    package_re = r""
    job_configuration = GeckoJobConfiguration


class TestArtifactJob(TestCase):
    def _assert_candidate_trees(self, version_display, expected_trees):
        with mock.patch.object(
            buildconfig, "substs", {"MOZ_APP_VERSION_DISPLAY": version_display}
        ):
            job = FakeArtifactJob()
            self.assertGreater(len(job.candidate_trees), 0)
            self.assertEqual(job.candidate_trees, expected_trees)

    def test_candidate_trees_with_empty_file(self):
        self._assert_candidate_trees(
            version_display="",
            expected_trees=GeckoJobConfiguration.default_candidate_trees,
        )

    def test_candidate_trees_with_beta_version(self):
        self._assert_candidate_trees(
            version_display="92.1b2",
            expected_trees=GeckoJobConfiguration.beta_candidate_trees,
        )

    def test_candidate_trees_with_esr_version(self):
        self._assert_candidate_trees(
            version_display="91.3.0esr",
            expected_trees=GeckoJobConfiguration.esr_candidate_trees,
        )

    def test_candidate_trees_with_nightly_version(self):
        self._assert_candidate_trees(
            version_display="95.0a1",
            expected_trees=GeckoJobConfiguration.nightly_candidate_trees,
        )

    def test_candidate_trees_with_release_version(self):
        self._assert_candidate_trees(
            version_display="93.0.1",
            expected_trees=GeckoJobConfiguration.default_candidate_trees,
        )

    def test_candidate_trees_with_newline_before_version(self):
        self._assert_candidate_trees(
            version_display="\n\n91.3.0esr",
            expected_trees=GeckoJobConfiguration.esr_candidate_trees,
        )

    def test_property_is_cached(self):
        job = FakeArtifactJob()
        expected_trees = GeckoJobConfiguration.esr_candidate_trees

        buildconfig.substs["MOZ_APP_VERSION_DISPLAY"] = "91.3.0.esr"
        self.assertEqual(job.candidate_trees, expected_trees)
        # Because the property is cached, changing the
        # `MOZ_APP_VERSION_DISPLAY` won't have any impact.
        buildconfig.substs["MOZ_APP_VERSION_DISPLAY"] = ""
        self.assertEqual(job.candidate_trees, expected_trees)


class TestLicensesArtifact(TestCase):
    def test_only_filtered_jobs_download_licenses_json(self):
        artifacts = [{"name": "public/build/licenses.json"}]
        linux = LinuxArtifactJob(download_tests=False)
        self.assertEqual(
            list(linux.find_candidate_artifacts(artifacts)),
            ["public/build/licenses.json"],
        )
        unfiltered = UnfilteredProjectPackageArtifactJob(download_tests=False)
        self.assertEqual(list(unfiltered.find_candidate_artifacts(artifacts)), [])

    def test_licenses_json_is_installed_for_gen_license_html(self):
        job = FakeArtifactJob(download_tests=False)
        with tempfile.TemporaryDirectory() as tmpdir:
            downloaded = os.path.join(tmpdir, "0123456789abcdef-licenses.json")
            with open(downloaded, "w") as fh:
                fh.write("{}")
            job.process_artifact(downloaded, downloaded + ".jar")
            with zipfile.ZipFile(downloaded + ".jar") as zf:
                self.assertEqual(zf.namelist(), ["licenses.artifact.json"])


class TestLinuxPackageArtifact(TestCase):
    def setUp(self):
        tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(tmpdir.cleanup)
        self.package = os.path.join(tmpdir.name, "target.tar.xz")
        self.processed = self.package + ".jar"
        with tarfile.open(self.package, "w:xz") as tar:
            self._add_to_tar(tar, "firefox/dependentlibs.list", b"libxul.so\n")
            self._add_to_tar(tar, "firefox/libxul.so", b"xul" * 100000, 0o755)
            self._add_to_tar(tar, "firefox/omni.ja", b"omni")
            self._add_to_tar(tar, "firefox/gmp-clearkey/0.1/libclearkey.so", b"ck")

    def _add_to_tar(self, tar, name, data, mode=0o644):
        info = tarfile.TarInfo(name)
        info.size = len(data)
        info.mode = mode
        tar.addfile(info, BytesIO(data))

    def _process(self):
        with mock.patch("subprocess.Popen", wraps=subprocess.Popen) as popen:
            LinuxArtifactJob().process_artifact(self.package, self.processed)
        return popen

    def _assert_processed(self):
        with zipfile.ZipFile(self.processed) as zf:
            self.assertEqual(
                zf.namelist(),
                [
                    "bin/dependentlibs.list",
                    "bin/libxul.so",
                    "bin/gmp-clearkey/0.1/libclearkey.so",
                ],
            )
            self.assertEqual(zf.read("bin/libxul.so"), b"xul" * 100000)
            self.assertEqual(zf.getinfo("bin/libxul.so").external_attr >> 16, 0o100755)

    @unittest.skipUnless(shutil.which("xz"), "needs the xz tool")
    def test_with_xz_tool(self):
        popen = self._process()
        self.assertEqual(popen.call_count, 1)
        self.assertEqual(popen.call_args.args[0][0], shutil.which("xz"))
        self._assert_processed()

    def test_without_xz_tool(self):
        with mock.patch("shutil.which", return_value=None):
            popen = self._process()
        popen.assert_not_called()
        self._assert_processed()

    @unittest.skipUnless(shutil.which("xz"), "needs the xz tool")
    def test_xz_failure_after_the_end_of_the_tar_archive(self):
        # The whole tar archive is decompressed, so only xz's exit status
        # tells that the file is corrupted.
        with open(self.package, "ab") as fh:
            fh.write(b"garbage")
        with self.assertRaises(subprocess.CalledProcessError):
            self._process()


class TestWinPackageArtifact(TestCase):
    def test_win_package(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            package = os.path.join(tmpdir, "target.zip")
            with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("firefox/firefox.exe", b"exe")
                zf.writestr("firefox/omni.ja", b"omni")
                zf.writestr("firefox/gmp-clearkey/0.1/clearkey.dll", b"ck")
                zf.writestr("firefox/xul.dll", os.urandom(100000))

            extracted = []

            @contextmanager
            def record_extract(name, text, log=None):
                extracted.append(text)
                yield

            # With a single thread, the members are extracted in the order
            # they are submitted.
            with mock.patch(
                "mozbuild.artifacts.ThreadPoolExecutor",
                functools.partial(ThreadPoolExecutor, max_workers=1),
            ), mock.patch("mozbuild.artifacts.build_marker", record_extract):
                WinArtifactJob().process_artifact(package, package + ".jar")

            self.assertEqual(extracted[0], "bin/xul.dll")
            with zipfile.ZipFile(package + ".jar") as zf, zipfile.ZipFile(
                package
            ) as original:
                self.assertEqual(
                    zf.namelist(),
                    [
                        "bin/firefox.exe",
                        "bin/gmp-clearkey/0.1/clearkey.dll",
                        "bin/xul.dll",
                    ],
                )
                self.assertEqual(
                    zf.read("bin/xul.dll"), original.read("firefox/xul.dll")
                )

    def test_win_package_without_matching_member(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            package = os.path.join(tmpdir, "target.zip")
            with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("firefox/omni.ja", b"omni")
            with self.assertRaisesRegex(ValueError, "Archive format changed!"):
                WinArtifactJob().process_artifact(package, package + ".jar")
            self.assertFalse(os.path.exists(package + ".jar"))


class TestTestArtifactPatterns(TestCase):
    JOB_CLASSES = (
        ArtifactJob,
        AndroidArtifactJob,
        LinuxArtifactJob,
        MacArtifactJob,
        WinArtifactJob,
    )

    def _resolve(self, job_class, entry):
        """Mimic how `process_tests_*_artifact` maps an archive entry: the first
        matching pattern wins."""
        for pattern, (src_prefix, dest_prefix) in job_class.test_artifact_patterns:
            if mozpath.match(entry, pattern):
                return mozpath.join(dest_prefix, mozpath.relpath(entry, src_prefix))
        return None

    def test_patterns_are_ordered(self):
        # Several patterns overlap, so an unordered container (e.g. a set) makes
        # the mapping depend on PYTHONHASHSEED.
        for job_class in self.JOB_CLASSES:
            self.assertIsInstance(
                job_class.test_artifact_patterns, (list, tuple), job_class.__name__
            )

    def test_gmp_plugins_land_in_bin(self):
        # The fake GMP plugin libraries must end up in dist/bin so that
        # test_archive.py packages them; landing them in dist/plugins silently
        # drops them from the test archive and crashes the GMP child process.
        for job_class in self.JOB_CLASSES:
            for entry in (
                "bin/plugins/gmp-fake/1.0/libfake.so",
                "bin/plugins/gmp-fakeopenh264/1.0/libfakeopenh264.so",
                "bin/plugins/gmp-clearkey/0.1/libclearkey.so",
            ):
                self.assertEqual(
                    self._resolve(job_class, entry),
                    mozpath.join("bin", mozpath.relpath(entry, "bin/plugins")),
                    f"{job_class.__name__}: {entry}",
                )

    def test_other_plugins_land_in_plugins(self):
        for job_class in self.JOB_CLASSES:
            self.assertEqual(
                self._resolve(job_class, "bin/plugins/libnptest.so"),
                "plugins/libnptest.so",
                job_class.__name__,
            )


class TestThunderbirdMixin(TestCase):
    def _assert_candidate_trees(self, version_display, source_repo, expected_trees):
        with mock.patch.object(
            buildconfig,
            "substs",
            {
                "MOZ_APP_VERSION_DISPLAY": version_display,
                "MOZ_SOURCE_REPO": source_repo,
            },
        ):
            job = FakeArtifactJob(
                override_job_configuration=ThunderbirdJobConfiguration
            )
            self.assertGreater(len(job.candidate_trees), 0)
            self.assertEqual(job.candidate_trees, expected_trees)

    def test_candidate_trees_with_beta_version(self):
        self._assert_candidate_trees(
            version_display="92.1b2",
            source_repo="https://hg.mozilla.org/releases/comm-beta",
            expected_trees=ThunderbirdJobConfiguration.beta_candidate_trees,
        )

    def test_candidate_trees_with_esr_version(self):
        self._assert_candidate_trees(
            version_display="91.3.0esr",
            source_repo="https://hg.mozilla.org/releases/comm-esr91",
            expected_trees=ThunderbirdJobConfiguration.esr_candidate_trees,
        )

    def test_candidate_trees_with_nightly_version(self):
        self._assert_candidate_trees(
            version_display="95.0a1",
            source_repo="https://hg.mozilla.org/comm-central",
            expected_trees=ThunderbirdJobConfiguration.nightly_candidate_trees,
        )

    def test_candidate_trees_with_release_version(self):
        self._assert_candidate_trees(
            version_display="93.0.1",
            source_repo="https://hg.mozilla.org/releases/comm-release",
            expected_trees=ThunderbirdJobConfiguration.default_candidate_trees,
        )

    def test_property_is_cached(self):
        job = FakeArtifactJob(override_job_configuration=ThunderbirdJobConfiguration)
        expected_trees = ThunderbirdJobConfiguration.esr_candidate_trees

        buildconfig.substs["MOZ_APP_VERSION_DISPLAY"] = "91.3.0.esr"
        self.assertEqual(job.candidate_trees, expected_trees)
        # Because the property is cached, changing the
        # `MOZ_APP_VERSION_DISPLAY` won't have any impact.
        buildconfig.substs["MOZ_APP_VERSION_DISPLAY"] = ""
        self.assertEqual(job.candidate_trees, expected_trees)


class FakePushheadCache:
    """A pushlog where each tree maps revisions to the (id, head) of the push
    containing them, and push ids to their head, recording the requests."""

    def __init__(self, pushes):
        self.pushes = pushes
        self.requests = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def parent_push(self, tree, revision):
        self.requests.append((tree, revision))
        for pushid, (head, revs) in self.pushes[tree].items():
            if revision in revs:
                return pushid, head
        raise ValueError

    def parent_pushhead_id(self, tree, revision):
        return self.parent_push(tree, revision)[0]

    def pushid_range(self, tree, start, end):
        self.requests.append((tree, start, end))
        return [
            head
            for pushid, (head, _) in sorted(self.pushes[tree].items())
            if start < pushid <= end
        ]


class TestFindPushheads(TestCase):
    TREES = ["mozilla-central", "integration/autoland"]

    def find_pushheads(self, pushes, revs):
        artifacts = Artifacts.__new__(Artifacts)
        artifacts._log = None
        artifacts._git = None
        artifacts._jj = None
        artifacts._artifact_job = mock.Mock(candidate_trees=self.TREES)
        artifacts._pushhead_cache = FakePushheadCache(pushes)
        artifacts._get_recent_public_revisions = lambda: revs
        return artifacts._find_pushheads(), artifacts._pushhead_cache

    def test_first_revision_is_pushhead(self):
        pushes = {
            "mozilla-central": {
                100: ("c", {"a", "b", "c"}),
                101: ("f", {"d", "e", "f"}),
            },
            "integration/autoland": {
                500: ("d", {"d"}),
                501: ("e", {"e"}),
                502: ("f", {"f"}),
            },
        }
        pushheads, cache = self.find_pushheads(pushes, ["f", "e", "d", "c"])

        self.assertEqual(next(pushheads), (["mozilla-central"], "f"))
        self.assertEqual(cache.requests, [("mozilla-central", "f")])

        self.assertEqual(
            list(pushheads),
            [
                (["integration/autoland"], "f"),
                (["integration/autoland"], "e"),
                (["integration/autoland"], "d"),
                (["mozilla-central"], "c"),
            ],
        )

    def test_first_revision_is_not_pushhead(self):
        pushes = {
            "mozilla-central": {
                100: ("c", {"a", "b", "c"}),
                101: ("f", {"d", "e", "f"}),
            },
            "integration/autoland": {500: ("d", {"d"}), 501: ("f", {"e", "f"})},
        }
        pushheads, cache = self.find_pushheads(pushes, ["e", "d", "c"])

        self.assertEqual(
            list(pushheads),
            [
                (["integration/autoland"], "d"),
                (["mozilla-central"], "c"),
            ],
        )


class TestShallowCloneRevisions(TestCase):
    REPO = "https://github.com/mozilla-releng/git-backing"

    def get_revisions(self, shallow, env):
        artifacts = Artifacts.__new__(Artifacts)
        artifacts._log = None
        artifacts._git = "git"
        artifacts._jj = None
        artifacts._topsrcdir = "/src"
        outputs = {"rev-parse": "head\n", "fetch": "", "rev-list": "a\nb\n"}
        artifacts.check_git_output = mock.Mock(
            side_effect=lambda args, **kwargs: outputs[args[0]]
        )

        vcs = mock.Mock(is_shallow=shallow)

        with mock.patch.dict(os.environ, env, clear=True):
            with mock.patch(
                "mozbuild.artifacts.get_repository_object", return_value=vcs
            ):
                with mock.patch.object(
                    Artifacts, "_is_git_cinnabar", new_callable=mock.PropertyMock
                ) as cinnabar:
                    with mock.patch.object(
                        Artifacts, "_git_repo_kind", new_callable=mock.PropertyMock
                    ) as kind:
                        cinnabar.return_value = False
                        kind.return_value = "firefox"
                        revs = artifacts._get_revisions_from_git()
        fetches = [
            tuple(c.args[0])
            for c in artifacts.check_git_output.call_args_list
            if c.args[0][0] == "fetch"
        ]
        return revs, fetches

    def test_shallow_automation_clone_is_deepened(self):
        env = {"MOZ_AUTOMATION": "1", "MOZ_SOURCE_GIT_REPO": self.REPO}
        revs, fetches = self.get_revisions(True, env)

        self.assertEqual(revs, ["a", "b"])
        self.assertEqual(
            fetches,
            [
                (
                    "fetch",
                    "--no-tags",
                    "--deepen=500",
                    "--filter=tree:0",
                    self.REPO,
                    "head",
                )
            ],
        )

    def test_full_clone_is_not_deepened(self):
        env = {"MOZ_AUTOMATION": "1", "MOZ_SOURCE_GIT_REPO": self.REPO}
        revs, fetches = self.get_revisions(False, env)

        self.assertEqual(revs, ["a", "b"])
        self.assertEqual(fetches, [])

    def test_shallow_local_clone_is_not_deepened(self):
        revs, fetches = self.get_revisions(True, {})

        self.assertEqual(revs, ["a", "b"])
        self.assertEqual(fetches, [])


class TestArtifactBuildJob(TestCase):
    NOT_FOUND = TaskclusterRestFailure("not found", None, status_code=404)

    def make_artifacts(self, substs, job=None):
        tmpdir = tempfile.TemporaryDirectory()
        self.addCleanup(tmpdir.cleanup)
        return Artifacts(
            "mozilla-central",
            {"TARGET_CPU": "x86_64", **substs},
            {"XP_LINUX": 1},
            job,
            git="git",
            cache_dir=tmpdir.name,
        )

    def test_job_from_build_configuration(self):
        artifacts = self.make_artifacts({"MOZ_ARTIFACT_JOB": "linux64-gcc-opt"})
        self.assertEqual(artifacts._job, "linux64-gcc-opt")
        self.assertIsInstance(artifacts._artifact_job, LinuxArtifactJob)

    def test_unknown_platform_is_rejected(self):
        with self.assertRaisesRegex(UserError, "Unknown platform in job"):
            self.make_artifacts({}, job="solaris-opt")

    def test_job_for_different_os_is_rejected(self):
        with self.assertRaisesRegex(UserError, "doesn't match the target OS"):
            self.make_artifacts({"MOZ_ARTIFACT_JOB": "android-aarch64-opt"})

    @mock.patch("mozbuild.artifacts.get_taskcluster_client")
    def test_non_default_job_tries_plain_index(self, client):
        client.return_value.findTask.side_effect = self.NOT_FOUND
        with tempfile.TemporaryDirectory() as tmpdir, self.assertRaises(ValueError):
            TaskCache(tmpdir, skip_cache=True).artifacts(
                "mozilla-central", "linux64-gcc-opt", GeckoJobConfiguration, "REV"
            )
        client.return_value.findTask.assert_any_call(
            "gecko.v2.mozilla-central.revision.REV.firefox.linux64-gcc-opt"
        )

    @mock.patch("mozbuild.artifacts.get_taskcluster_client")
    def test_unknown_job_is_rejected(self, client):
        client.return_value.findTask.side_effect = self.NOT_FOUND
        artifacts = self.make_artifacts({"MOZ_ARTIFACT_JOB": "linux64-nosuch-opt"})
        with self.assertRaisesRegex(UserError, "Unknown build job"):
            artifacts._check_job_is_indexed(["mozilla-central"])

    @mock.patch("mozbuild.artifacts.get_taskcluster_client")
    def test_indexed_job_is_accepted(self, client):
        client.return_value.findTask.side_effect = [self.NOT_FOUND, {"taskId": "FOUND"}]
        artifacts = self.make_artifacts({"MOZ_ARTIFACT_JOB": "linux64-gcc-opt"})
        artifacts._check_job_is_indexed(["mozilla-central"])

    @mock.patch("mozbuild.artifacts.get_taskcluster_client")
    def test_listed_job_makes_no_index_call(self, client):
        artifacts = self.make_artifacts({"MOZ_ARTIFACT_JOB": "linux64-aarch64-opt"})
        artifacts._check_job_is_indexed(["mozilla-central"])
        client.assert_not_called()

    @mock.patch.object(Artifacts, "check_git_output")
    @mock.patch("mozbuild.artifacts.get_taskcluster_client")
    def test_pinned_revision_rejects_unknown_job(self, client, git):
        client.return_value.findTask.side_effect = self.NOT_FOUND
        git.side_effect = subprocess.CalledProcessError(1, "")
        artifacts = self.make_artifacts({"MOZ_ARTIFACT_JOB": "linux64-nosuch-opt"})
        with self.assertRaisesRegex(UserError, "Unknown build job .* try"):
            artifacts.install_from_revset("a" * 40, "distdir")


if __name__ == "__main__":
    mozunit.main()
