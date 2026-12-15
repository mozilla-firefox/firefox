# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""
Fetch build artifacts from a Firefox tree.

This provides an (at-the-moment special purpose) interface to download Android
artifacts from Mozilla's Task Cluster.

This module performs the following steps:

* find a candidate hg parent revision.  At one time we used the local pushlog,
  which required the mozext hg extension.  This isn't feasible with git, and it
  is only mildly less efficient to not use the pushlog, so we don't use it even
  when querying hg.

* map the candidate parent to candidate Task Cluster tasks and artifact
  locations.  Pushlog entries might not correspond to tasks (yet), and those
  tasks might not produce the desired class of artifacts.

* fetch fresh Task Cluster artifacts and purge old artifacts, using a simple
  Least Recently Used cache.

* post-process fresh artifacts, to speed future installation.  In particular,
  extract relevant files from Mac OS X DMG files into a friendly archive format
  so we don't have to mount DMG files frequently.

This module requires certain modules be importable from the ambient Python
environment.  ``mach artifact`` ensures these modules are available, but other
consumers will need to arrange this themselves.
"""

import collections
import functools
import glob
import logging
import operator
import os
import pickle
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
import threading
import zipfile
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError
from contextlib import contextmanager
from io import BufferedReader, BytesIO
from urllib.parse import urlparse

import buildconfig
import mozinstall
import mozpack.path as mozpath
import pylru
import requests
from mach.util import UserError
from mozpack import executables
from mozpack.files import FileFinder, JarFinder, TarFinder
from mozpack.mozjar import JarReader, JarWriter
from mozpack.packager.unpack import UnpackFinder
from mozversioncontrol import get_repository_object

from mozbuild.artifact_builds import GECKO_ESR_TREES, GECKO_NIGHTLY_TREES, JOB_CHOICES
from mozbuild.artifact_cache import ArtifactCache
from mozbuild.build_markers import build_marker
from mozbuild.dirutils import ensureParentDir, mkdir
from mozbuild.util import FileAvoidWrite, get_root_url, get_taskcluster_client

# Number of candidate pushheads to cache per parent changeset.
NUM_PUSHHEADS_TO_QUERY_PER_PARENT = 50

# Number of parent changesets to consider as possible pushheads.
# There isn't really such a thing as a reasonable default here, because we don't
# know how many pushheads we'll need to look at to find a build with our artifacts,
# and we don't know how many changesets will be in each push. For now we assume
# we'll find a build in the last 50 pushes, assuming each push contains 10 changesets.
NUM_REVISIONS_TO_QUERY = 500

MAX_CACHED_TASKS = 400  # Number of pushheads to cache Task Cluster task data for.

# Number of (tree, pushhead) candidates to look up in the index concurrently.
MAX_CONCURRENT_ARTIFACT_FINDS = 8

# Downloaded artifacts are cached, and a subset of their contents extracted for
# easy installation.  This is most noticeable on Mac OS X: since mounting and
# copying from DMG files is very slow, we extract the desired binaries to a
# separate archive for fast re-installation.
PROCESSED_SUFFIX = ".processed.jar"
UNFILTERED_PROJECT_PACKAGE_PROCESSED_SUFFIX = (
    ".unfiltered_project_package.processed.jar"
)


def _future_result(future):
    """Wait for the result of ``future``.

    Waiting without a timeout blocks in a way that can't be interrupted with
    Ctrl-C on Windows before Python 3.14, so wait in small increments.
    """
    while True:
        try:
            return future.result(timeout=0.1)
        except FutureTimeoutError:
            pass


@contextmanager
def _open_tar_stream(filename):
    """Open a tar archive for sequential reading.

    An xz archive is decompressed by the xz tool when it is available: it
    decompresses the blocks of multi-block archives, such as the ones automation
    produces, on several cores, and runs in parallel with the reading.
    """
    xz = shutil.which("xz") if filename.endswith(".xz") else None
    if not xz:
        with tarfile.open(filename, mode="r|*", bufsize=1024 * 1024) as reader:
            yield reader
        return

    proc = subprocess.Popen(
        [xz, "--decompress", "--stdout", "--threads=0", filename],
        stdout=subprocess.PIPE,
    )
    try:
        with tarfile.open(
            fileobj=proc.stdout, mode="r|", bufsize=1024 * 1024
        ) as reader:
            yield reader
        # Read the padding after the end of the archive, so that xz exits
        # normally.
        while proc.stdout.read(1024 * 1024):
            pass
    except BaseException:
        proc.kill()
        raise
    finally:
        proc.stdout.close()
        returncode = proc.wait()
    if returncode:
        raise subprocess.CalledProcessError(returncode, proc.args)


def _dmg_tools(log):
    """Return the libdmg-hfsplus tools that let mozinstall extract a DMG instead
    of mounting it, which needs access to /Volumes."""
    from mozbuild.bootstrap import bootstrap_toolchain

    dmg_tool = buildconfig.substs.get("DMG_TOOL") or bootstrap_toolchain(
        "dmg/dmg", allow_failure=True
    )
    hfs_tool = buildconfig.substs.get("HFS_TOOL") or (
        dmg_tool and bootstrap_toolchain("dmg/hfsplus", allow_failure=True)
    )
    if not (dmg_tool and hfs_tool):
        log(
            logging.WARN,
            "artifact",
            {},
            "The dmg tools are not available, mounting the DMG instead.",
        )
    return dmg_tool, hfs_tool


class GeckoJobConfiguration:
    trust_domain = "gecko"
    product = "firefox"
    default_candidate_trees = [
        "releases/mozilla-release",
    ]
    nightly_candidate_trees = GECKO_NIGHTLY_TREES
    beta_candidate_trees = [
        "releases/mozilla-beta",
    ]
    esr_candidate_trees = GECKO_ESR_TREES
    try_tree = "try"


class AndroidJobConfiguration(GeckoJobConfiguration):
    product = "mobile"


class ThunderbirdJobConfiguration:
    trust_domain = "comm"
    product = "thunderbird"
    default_candidate_trees = [
        "releases/comm-release",
    ]
    nightly_candidate_trees = [
        "comm-central",
    ]
    beta_candidate_trees = [
        "releases/comm-beta",
    ]
    # The list below should be updated when we have new ESRs.
    esr_candidate_trees = [
        "releases/comm-esr153",
        "releases/comm-esr140",
    ]
    try_tree = "try-comm-central"


class ArtifactJob:
    def _get_orig_basename(self, filename):
        """Extract the original basename from a filename, removing hash prefixes if present."""
        orig_basename = os.path.basename(filename)
        # Turn 'HASH-target...' into 'target...' if possible.  It might not
        # be possible if the file is given directly on the command line.
        before, _sep, after = orig_basename.partition("-")
        if re.match(r"[0-9a-fA-F]{16}$", before):
            orig_basename = after
        return orig_basename

    # These are a subset of TEST_HARNESS_BINS in testing/mochitest/Makefile.in.
    # Each item is a pair of (pattern, (src_prefix, dest_prefix), where src_prefix
    # is the prefix of the pattern relevant to its location in the archive, and
    # dest_prefix is the prefix to be added that will yield the final path relative
    # to dist/.
    # This must stay an ordered sequence: consumers use the first matching
    # pattern, and some patterns overlap (a trailing `*` matches a whole
    # subtree), so more specific patterns have to come first.
    test_artifact_patterns = (
        ("bin/BadCertAndPinningServer", ("bin", "bin")),
        ("bin/DelegatedCredentialsServer", ("bin", "bin")),
        ("bin/EncryptedClientHelloServer", ("bin", "bin")),
        ("bin/FaultyServer", ("bin", "bin")),
        ("bin/GenerateOCSPResponse", ("bin", "bin")),
        ("bin/OCSPStaplingServer", ("bin", "bin")),
        ("bin/SanctionsTestServer", ("bin", "bin")),
        ("bin/ZeroRttAcceptServer", ("bin", "bin")),
        ("bin/certutil", ("bin", "bin")),
        ("bin/geckodriver", ("bin", "bin")),
        ("bin/pk12util", ("bin", "bin")),
        ("bin/screentopng", ("bin", "bin")),
        ("bin/ssltunnel", ("bin", "bin")),
        ("bin/xpcshell", ("bin", "bin")),
        ("bin/plugin-container", ("bin", "bin")),
        ("bin/http3server", ("bin", "bin")),
        ("bin/plugins/gmp-*/*/*", ("bin/plugins", "bin")),
        ("bin/plugins/*", ("bin/plugins", "plugins")),
    )

    # We can tell our input is a test archive by this suffix, which happens to
    # be the same across platforms.
    _test_zip_archive_suffix = ".common.tests.zip"
    _test_tar_archive_suffix = ".common.tests.tar.zst"

    # A map of extra archives to fetch and unpack.  An extra archive might
    # include optional build output to incorporate into the local artifact
    # build.  Test archives and crashreporter symbols could be extra archives
    # but they require special handling; this mechanism is generic and intended
    # only for the simplest cases.
    #
    # Each suffix key matches a candidate archive (i.e., an artifact produced by
    # an upstream build).  Each value is itself a dictionary that must contain
    # the following keys:
    #
    # - `description`: a purely informational string description.
    # - `src_prefix`: entry names in the archive with leading `src_prefix` will
    #   have the prefix stripped.
    # - `dest_prefix`: entry names in the archive will have `dest_prefix`
    #   prepended.
    #
    # The entries in the archive, suitably renamed, will be extracted into `dist`.
    @property
    def _extra_archives(self):
        return {
            ".xpt_artifacts.zip": {
                "description": "XPT Artifacts",
                "src_prefix": "",
                "dest_prefix": "xpt_artifacts",
            },
        }

    @property
    def _extra_archive_suffixes(self):
        return tuple(sorted(self._extra_archives.keys()))

    def __init__(
        self,
        log=None,
        download_tests=True,
        download_symbols=False,
        artifact_filters=None,
        override_job_configuration=None,
        substs=None,
        mozbuild=None,
    ):
        artifact_filters = artifact_filters or []
        if override_job_configuration is not None:
            self.job_configuration = override_job_configuration

        self._package_re = re.compile(self.package_re)
        self._tests_re = None
        if download_tests:
            self._tests_re = re.compile(
                r"public/build/(en-US/)?target\.common\.tests\.(zip|tar\.zst)$"
            )
        self._artifact_filters = set(artifact_filters)
        self._log = log
        self._substs = substs
        self._symbols_archive_suffix = None
        if download_symbols == "full":
            self._symbols_archive_suffix = "crashreporter-symbols-full.tar.zst"
        elif download_symbols:
            self._symbols_archive_suffix = "crashreporter-symbols.zip"
        self._mozbuild = mozbuild
        self._candidate_trees = None

    def log(self, *args, **kwargs):
        if self._log:
            self._log(*args, **kwargs)

    def find_candidate_artifacts(self, artifacts):
        # TODO: Handle multiple artifacts, taking the latest one.
        tests_artifact = None
        found_artifact_filters = set()
        for artifact in artifacts:
            name = artifact["name"]
            if self._artifact_filters:
                if name in self._artifact_filters:
                    found_artifact_filters.add(name)
                    yield name
                continue
            elif self._package_re and self._package_re.match(name):
                yield name
            elif self._tests_re and self._tests_re.match(name):
                tests_artifact = name
                yield name
            elif self._symbols_archive_suffix and name.endswith(
                self._symbols_archive_suffix
            ):
                yield name
            elif name.endswith(self._extra_archive_suffixes):
                yield name
            elif name == self._licenses_artifact:
                yield name
            else:
                self.log(
                    logging.DEBUG,
                    "artifact",
                    {"name": name},
                    "Not yielding artifact named {name} as a candidate artifact",
                )
        if self._tests_re and not tests_artifact:
            raise ValueError(
                f'Expected tests archive matching "{self._tests_re}", but found none!'
            )
        if self._artifact_filters:
            missing_artifacts = self._artifact_filters - found_artifact_filters
            if missing_artifacts:
                raise ValueError(
                    f"Did not find expected artifacts {sorted(missing_artifacts)}. Did find artifacts: {sorted(found_artifact_filters)}"
                )

    # Processed archives are only a local cache of the files to install.
    # Package and test files are stored uncompressed in them, because
    # compressing them takes longer than extracting the originals.
    @contextmanager
    def get_writer(self, **kwargs):
        with JarWriter(**kwargs) as writer:
            yield writer

    _licenses_artifact = "public/build/licenses.json"

    def process_artifact(self, filename, processed_filename):
        if self._get_orig_basename(filename) == "licenses.json":
            with self.get_writer(file=processed_filename) as writer, open(
                filename, "rb"
            ) as fh:
                writer.add(b"licenses.artifact.json", fh)
            return
        if filename.endswith(ArtifactJob._test_zip_archive_suffix) and self._tests_re:
            return self.process_tests_zip_artifact(filename, processed_filename)
        if filename.endswith(ArtifactJob._test_tar_archive_suffix) and self._tests_re:
            return self.process_tests_tar_artifact(filename, processed_filename)
        if self._symbols_archive_suffix and filename.endswith(
            self._symbols_archive_suffix
        ):
            return self.process_symbols_archive(filename, processed_filename)
        if filename.endswith(self._extra_archive_suffixes):
            return self.process_extra_archive(filename, processed_filename)
        return self.process_package_artifact(filename, processed_filename)

    def upload_symbols_archive(self, filename):
        """If UPLOAD_DIR is set and ``filename`` is a symbols archive, copy it
        directly to the upload directory, and return True. Nothing in the
        build uses the unpacked symbols in that case, so the caller doesn't
        need to install them."""
        upload_dir = os.environ.get("UPLOAD_DIR")
        if not (
            upload_dir
            and self._symbols_archive_suffix
            and filename.endswith(self._symbols_archive_suffix)
        ):
            return False
        dest_path = mozpath.join(upload_dir, self._get_orig_basename(filename))
        ensureParentDir(dest_path)
        with build_marker("ArtifactUpload", dest_path, log=self.log):
            shutil.copy2(filename, dest_path)
        self.log(
            logging.INFO,
            "artifact",
            {"src": filename, "dest": dest_path},
            "Copied symbols archive from {src} to {dest} for direct upload",
        )
        return True

    def process_package_artifact(self, filename, processed_filename):
        raise NotImplementedError(
            "Subclasses must specialize process_package_artifact!"
        )

    def process_tests_zip_artifact(self, filename, processed_filename):
        from mozbuild.action.test_archive import OBJDIR_TEST_FILES

        added_entry = False

        with self.get_writer(file=processed_filename, compress=False) as writer:
            reader = JarReader(filename)
            for entry_filename, entry in reader.entries.items():
                for pattern, (src_prefix, dest_prefix) in self.test_artifact_patterns:
                    if not mozpath.match(entry_filename, pattern):
                        continue
                    destpath = mozpath.relpath(entry_filename, src_prefix)
                    destpath = mozpath.join(dest_prefix, destpath)
                    self.log(
                        logging.DEBUG,
                        "artifact",
                        {"destpath": destpath},
                        "Adding {destpath} to processed archive",
                    )
                    mode = entry["external_attr"] >> 16
                    writer.add(
                        destpath.encode("utf-8"), reader[entry_filename], mode=mode
                    )
                    added_entry = True
                    break

                if entry_filename.endswith(".toml"):
                    # The artifact build writes test .toml files into the object
                    # directory; they don't come from the upstream test archive.
                    self.log(
                        logging.DEBUG,
                        "artifact",
                        {"filename": entry_filename},
                        "Skipping test INI file {filename}",
                    )
                    continue

                for files_entry in OBJDIR_TEST_FILES.values():
                    origin_pattern = files_entry["pattern"]
                    leaf_filename = entry_filename
                    if "dest" in files_entry:
                        dest = files_entry["dest"]
                        origin_pattern = mozpath.join(dest, origin_pattern)
                        leaf_filename = entry_filename[len(dest) + 1 :]
                    if mozpath.match(entry_filename, origin_pattern):
                        destpath = mozpath.join(
                            "..", files_entry["base"], leaf_filename
                        )
                        mode = entry["external_attr"] >> 16
                        writer.add(
                            destpath.encode("utf-8"), reader[entry_filename], mode=mode
                        )

        if not added_entry:
            raise ValueError(
                f'Archive format changed! No pattern from "{LinuxArtifactJob.test_artifact_patterns}"'
                "matched an archive path."
            )

    def write_tests_tar_artifact(self, filename, stream, writer):
        from mozbuild.action.test_archive import OBJDIR_TEST_FILES

        added_entry = False
        for tar_entry_filename, entry in TarFinder(filename, stream):
            for (
                pattern,
                (src_prefix, dest_prefix),
            ) in self.test_artifact_patterns:
                if not mozpath.match(tar_entry_filename, pattern):
                    continue

                destpath = mozpath.relpath(tar_entry_filename, src_prefix)
                destpath = mozpath.join(dest_prefix, destpath)
                self.log(
                    logging.DEBUG,
                    "artifact",
                    {"destpath": destpath},
                    "Adding {destpath} to processed archive",
                )
                mode = entry.mode
                writer.add(destpath.encode("utf-8"), entry.open(), mode=mode)
                added_entry = True
                break

            if tar_entry_filename.endswith(".toml"):
                # The artifact build writes test .toml files into the object
                # directory; they don't come from the upstream test archive.
                self.log(
                    logging.DEBUG,
                    "artifact",
                    {"filename": tar_entry_filename},
                    "Skipping test INI file {filename}",
                )
                continue

            for files_entry in OBJDIR_TEST_FILES.values():
                origin_pattern = files_entry["pattern"]
                leaf_filename = tar_entry_filename
                if "dest" in files_entry:
                    dest = files_entry["dest"]
                    origin_pattern = mozpath.join(dest, origin_pattern)
                    leaf_filename = tar_entry_filename[len(dest) + 1 :]
                if mozpath.match(tar_entry_filename, origin_pattern):
                    destpath = mozpath.join("..", files_entry["base"], leaf_filename)
                    mode = entry.mode
                    writer.add(destpath.encode("utf-8"), entry.open(), mode=mode)

        if not added_entry:
            raise ValueError(
                f'Archive format changed! No pattern from "{LinuxArtifactJob.test_artifact_patterns}"'
                "matched an archive path."
            )

    def process_tests_tar_artifact(self, filename, processed_filename):
        with self.get_writer(file=processed_filename, compress=False) as writer:
            if filename.endswith(".zst"):
                import zstandard

                unzstd = zstandard.ZstdDecompressor()
                with open(filename, mode="rb") as fd:
                    out = BytesIO()
                    unzstd.copy_stream(fd, out)
                    out.seek(0)
                    with tarfile.open(fileobj=out) as reader:
                        self.write_tests_tar_artifact(filename, reader, writer)
            else:
                with tarfile.open(fileobj=filename) as reader:
                    self.write_tests_tar_artifact(filename, reader, writer)

    def process_symbols_archive(
        self, filename, processed_filename, skip_compressed=False
    ):
        with self.get_writer(file=processed_filename, compress_level=5) as writer:
            for archive_filename, entry in self.iter_artifact_archive(filename):
                if skip_compressed and archive_filename.endswith(".gz"):
                    self.log(
                        logging.DEBUG,
                        "artifact",
                        {"filename": archive_filename},
                        "Skipping compressed ELF debug symbol file {filename}",
                    )
                    continue
                destpath = mozpath.join("crashreporter-symbols", archive_filename)
                self.log(
                    logging.INFO,
                    "artifact",
                    {"destpath": destpath},
                    "Adding {destpath} to processed archive",
                )
                writer.add(destpath.encode("utf-8"), entry)

    def process_extra_archive(self, filename, processed_filename):
        for suffix, extra_archive in self._extra_archives.items():
            if filename.endswith(suffix):
                self.log(
                    logging.INFO,
                    "artifact",
                    {"filename": filename, "description": extra_archive["description"]},
                    '"{filename}" is a recognized extra archive ({description})',
                )
                break
        else:
            raise ValueError(f'"{filename}" is not a recognized extra archive!')

        src_prefix = extra_archive["src_prefix"]
        dest_prefix = extra_archive["dest_prefix"]

        with self.get_writer(file=processed_filename, compress_level=5) as writer:
            for extra_filename, entry in self.iter_artifact_archive(filename):
                if not extra_filename.startswith(src_prefix):
                    self.log(
                        logging.DEBUG,
                        "artifact",
                        {"filename": extra_filename, "src_prefix": src_prefix},
                        "Skipping extra archive item {filename} "
                        "that does not start with {src_prefix}",
                    )
                    continue
                destpath = mozpath.relpath(extra_filename, src_prefix)
                destpath = mozpath.join(dest_prefix, destpath)
                self.log(
                    logging.INFO,
                    "artifact",
                    {"destpath": destpath},
                    "Adding {destpath} to processed archive",
                )
                writer.add(destpath.encode("utf-8"), entry)

    def iter_artifact_archive(self, filename):
        if filename.endswith(".zip"):
            reader = JarReader(filename)
            for entry_name in reader.entries:
                yield entry_name, reader[entry_name]
        elif filename.endswith(".tar.zst") and self._mozbuild is not None:
            self._mozbuild._ensure_zstd()
            import zstandard

            ctx = zstandard.ZstdDecompressor()
            uncompressed = ctx.stream_reader(open(filename, "rb"))
            with tarfile.open(
                mode="r|", fileobj=uncompressed, bufsize=1024 * 1024
            ) as reader:
                while True:
                    info = reader.next()
                    if info is None:
                        break
                    yield info.name, reader.extractfile(info)
        else:
            raise RuntimeError(f"Unsupported archive type for {filename}")

    @property
    def product(self):
        return self.job_configuration.product

    @property
    def trust_domain(self):
        return self.job_configuration.trust_domain

    @property
    def candidate_trees(self):
        if not self._candidate_trees:
            self._candidate_trees = self.select_candidate_trees()
        return self._candidate_trees

    def select_candidate_trees(self):
        source_repo = buildconfig.substs.get("MOZ_SOURCE_REPO", "")
        version_display = buildconfig.substs.get("MOZ_APP_VERSION_DISPLAY")

        if "esr" in version_display or "esr" in source_repo:
            return self.job_configuration.esr_candidate_trees
        elif re.search(r"a\d+$", version_display):
            return self.job_configuration.nightly_candidate_trees
        elif re.search(r"b\d+$", version_display):
            return self.job_configuration.beta_candidate_trees

        return self.job_configuration.default_candidate_trees


class AndroidArtifactJob(ArtifactJob):
    package_re = r"public/build/target\.maven\.zip$"
    job_configuration = AndroidJobConfiguration

    @property
    def _host_jna_arch(self):
        """Map host platform to JNA's architecture directory name."""
        os_arch = self._substs.get("HOST_OS_ARCH", "")
        # JNA uses hyphenated arch names (e.g. `x86-64`) but `HOST_CPU_ARCH`
        # is underscored (e.g. `x86_64`).
        cpu = self._substs.get("HOST_CPU_ARCH", "x86_64").replace("_", "-")
        if os_arch == "Darwin":
            return f"darwin-{cpu}"
        elif os_arch == "WINNT":
            return f"win32-{cpu}"
        return f"linux-{cpu}"

    @property
    def package_artifact_patterns(self):
        return {
            # Android target libraries.
            f"**/{self._substs['ANDROID_CPU_ARCH']}/{self._substs['DLL_PREFIX']}*{self._substs['DLL_SUFFIX']}",
            # Desktop host libraries for libsForTests.
            f"{self._host_jna_arch}/{self._substs['HOST_DLL_PREFIX']}*{self._substs['HOST_DLL_SUFFIX']}",
        }

    def process_package_artifact(self, filename, processed_filename):
        # Extract all libraries into the root, which will get copied into `dist/bin` and `dist/host/bin`.
        with self.get_writer(file=processed_filename, compress=False) as writer:
            zip_path = filename

            megazord = (
                f"{self._substs['DLL_PREFIX']}megazord{self._substs['DLL_SUFFIX']}"
            )
            for pattern, prefix, only in (
                (
                    "**/full-megazord-libsForTests*.jar",
                    f"host/bin/appservices/resources/{self._host_jna_arch}",
                    None,
                ),
                ("**/geckoview-*.aar", "bin", None),
                ("**/full-megazord-*.aar", "bin", megazord),
            ):
                # New `JarReader` each time to avoid iteration ordering issues.
                for aar_path, aar_file in JarFinder(zip_path, JarReader(zip_path)).find(
                    pattern
                ):
                    # exoplayer2 is bundled in `target.maven.zip` but its
                    # libs aren't needed for libsForTests.
                    if "exoplayer2" in aar_path:
                        continue

                    self.log(
                        logging.DEBUG,
                        "artifact",
                        {"aar_path": aar_path},
                        "Processing Maven artifact {aar_path}",
                    )

                    jar_finder = JarFinder(
                        aar_file.file.filename, JarReader(fileobj=aar_file.open())
                    )
                    for p, f in jar_finder:
                        if not any(
                            mozpath.match(p, pat)
                            for pat in self.package_artifact_patterns
                        ):
                            continue

                        dirname, basename = os.path.split(p)
                        if only and basename != only:
                            continue

                        procname = mozpath.join(prefix, basename)
                        self.log(
                            logging.DEBUG,
                            "artifact",
                            {"basename": basename, "procname": procname},
                            "Adding {procname} to processed archive",
                        )

                        writer.add(procname.encode("utf-8"), f.open())

    def process_symbols_archive(self, filename, processed_filename):
        ArtifactJob.process_symbols_archive(
            self, filename, processed_filename, skip_compressed=True
        )

        if not self._symbols_archive_suffix.startswith("crashreporter-symbols-full."):
            return

        import gzip

        with self.get_writer(file=processed_filename, compress_level=5) as writer:
            for symbols_filename, entry in self.iter_artifact_archive(filename):
                if not symbols_filename.endswith(".gz"):
                    continue

                # Uncompress "libxul.so/D3271457813E976AE7BF5DAFBABABBFD0/libxul.so.dbg.gz"
                # into "libxul.so.dbg".
                #
                # After running `settings append target.debug-file-search-paths $file`,
                # where file=/path/to/topobjdir/dist/crashreporter-symbols,
                # Android Studio's lldb (7.0.0, at least) will find the ELF debug symbol files.
                #
                # There are other paths that will work but none seem more desireable.  See
                # https://github.com/llvm-mirror/lldb/blob/882670690ca69d9dd96b7236c620987b11894af9/source/Host/common/Symbols.cpp#L324.
                basename = os.path.basename(symbols_filename).replace(".gz", "")
                destpath = mozpath.join("crashreporter-symbols", basename)
                self.log(
                    logging.DEBUG,
                    "artifact",
                    {"destpath": destpath},
                    "Adding uncompressed ELF debug symbol file "
                    "{destpath} to processed archive",
                )
                writer.add(destpath.encode("utf-8"), gzip.GzipFile(fileobj=entry))


class LinuxArtifactJob(ArtifactJob):
    package_re = r"public/build/target\.tar\.(bz2|xz)$"
    job_configuration = GeckoJobConfiguration

    _package_artifact_patterns = {
        "{product}/crashhelper",
        "{product}/crashreporter",
        "{product}/dependentlibs.list",
        "{product}/{product}",
        "{product}/{product}-bin",
        "{product}/pingsender",
        "{product}/plugin-container",
        "{product}/updater",
        "{product}/gfxtest",
        "{product}/llvm-symbolizer",
        "{product}/**/*.so",
        # Preserve signatures when present.
        "{product}/**/*.sig",
    }

    @property
    def package_artifact_patterns(self):
        return {p.format(product=self.product) for p in self._package_artifact_patterns}

    def process_package_artifact(self, filename, processed_filename):
        added_entry = False
        patterns = self.package_artifact_patterns

        with self.get_writer(file=processed_filename, compress=False) as writer:
            # None of the files we want are inside jars, so read the archive
            # sequentially, which only requires decompressing it once.
            with _open_tar_stream(filename) as reader:
                for info in reader:
                    if not info.isfile() or not any(
                        mozpath.match(info.name, pat) for pat in patterns
                    ):
                        continue

                    # We strip off the relative "firefox/" bit from the path,
                    # but otherwise preserve it.
                    destpath = mozpath.join(
                        "bin", mozpath.relpath(info.name, self.product)
                    )
                    self.log(
                        logging.DEBUG,
                        "artifact",
                        {"destpath": destpath},
                        "Adding {destpath} to processed archive",
                    )
                    with build_marker("ArtifactExtract", destpath, log=self.log):
                        writer.add(
                            destpath.encode("utf-8"),
                            reader.extractfile(info),
                            mode=info.mode,
                        )
                    added_entry = True

        if not added_entry:
            raise ValueError(
                f'Archive format changed! No pattern from "{LinuxArtifactJob.package_artifact_patterns}" '
                "matched an archive path."
            )


class ResignJarWriter(JarWriter):
    def __init__(self, job, **kwargs):
        super().__init__(**kwargs)
        self._job = job

    def add(self, name, data, mode=None):
        if self._job._substs["HOST_OS_ARCH"] == "Darwin":
            # Wrap in a BufferedReader so that executable.get_type can peek at the
            # data signature without subsequent read() being affected.
            data = BufferedReader(data)
            if executables.get_type(data) == executables.MACHO:
                # If the file is a Mach-O binary, we run `codesign -s - -f` against
                # it to force a local codesign against the original binary, which is
                # likely unsigned. As of writing, only arm64 macs require codesigned
                # binaries, but it doesn't hurt to do it on intel macs as well
                # preemptively, because they could end up with the same requirement
                # in future versions of macOS.
                tmp = tempfile.NamedTemporaryFile(delete=False)
                try:
                    shutil.copyfileobj(data, tmp)
                    tmp.close()
                    self._job.log(
                        logging.DEBUG,
                        "artifact",
                        {"path": name.decode("utf-8")},
                        "Re-signing {path}",
                    )
                    subprocess.check_call(
                        ["codesign", "-s", "-", "-f", tmp.name],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    data = open(tmp.name, "rb")
                finally:
                    os.unlink(tmp.name)
        super().add(name, data, mode=mode)


class MacArtifactJob(ArtifactJob):
    package_re = r"public/build/target\.dmg$"
    job_configuration = GeckoJobConfiguration

    # These get copied into dist/bin without the path, so "root/a/b/c" -> "dist/bin/c".
    _paths_no_keep_path = (
        (
            "Contents/MacOS",
            [
                "crashhelper",
                "crashreporter.app/Contents/MacOS/crashreporter",
                "{product}",
                "{product}-bin",
                "*.dylib",
                "llvm-symbolizer",
                "nmhproxy",
                "pingsender",
                "plugin-container.app/Contents/MacOS/plugin-container",
                "updater.app/Contents/MacOS/org.mozilla.updater",
                # 'xpcshell',
                "XUL",
            ],
        ),
        ("Contents/Library/LaunchServices", ["org.mozilla.dmgInstallHelper"]),
    )

    @property
    def _extra_archives(self):
        extra_archives = super()._extra_archives
        extra_archives.update({
            ".update_framework_artifacts.zip": {
                "description": "Update-related macOS Framework Artifacts",
                "src_prefix": "",
                "dest_prefix": "update_framework_artifacts",
            },
        })
        return extra_archives

    @property
    def paths_no_keep_path(self):
        formatted = []
        for root, paths in self._paths_no_keep_path:
            formatted.append((root, [p.format(product=self.product) for p in paths]))

        return tuple(formatted)

    @contextmanager
    def get_writer(self, **kwargs):
        with ResignJarWriter(self, **kwargs) as writer:
            yield writer

    def process_package_artifact(self, filename, processed_filename):
        tempdir = tempfile.mkdtemp()
        try:
            self.log(
                logging.DEBUG,
                "artifact",
                {"tempdir": tempdir},
                "Unpacking DMG into {tempdir}",
            )
            dmg_tool, hfs_tool = _dmg_tools(self.log)
            mozinstall.install(filename, tempdir, dmg_tool=dmg_tool, hfs_tool=hfs_tool)

            bundle_dirs = glob.glob(mozpath.join(tempdir, "*.app"))
            if len(bundle_dirs) != 1:
                raise ValueError(f"Expected one source bundle, found: {bundle_dirs}")
            [source] = bundle_dirs

            # These get copied into dist/bin with the path, so "root/a/b/c" -> "dist/bin/a/b/c".
            paths_keep_path = [
                (
                    "Contents/Resources",
                    [
                        "browser/components/libbrowsercomps.dylib",
                        "dependentlibs.list",
                        # 'firefox',
                        "gmp-clearkey/0.1/libclearkey.dylib",
                        # 'gmp-fake/1.0/libfake.dylib',
                        # 'gmp-fakeopenh264/1.0/libfakeopenh264.dylib',
                    ],
                )
            ]

            with self.get_writer(file=processed_filename, compress=False) as writer:
                for root, paths in self.paths_no_keep_path:
                    finder = UnpackFinder(mozpath.join(source, root))
                    for path in paths:
                        for p, f in finder.find(path):
                            self.log(
                                logging.DEBUG,
                                "artifact",
                                {"path": p},
                                "Adding {path} to processed archive",
                            )
                            destpath = mozpath.join("bin", os.path.basename(p))
                            writer.add(destpath.encode("utf-8"), f.open(), mode=f.mode)

                for root, paths in paths_keep_path:
                    finder = UnpackFinder(mozpath.join(source, root))
                    for path in paths:
                        for p, f in finder.find(path):
                            self.log(
                                logging.DEBUG,
                                "artifact",
                                {"path": p},
                                "Adding {path} to processed archive",
                            )
                            destpath = mozpath.join("bin", p)
                            writer.add(destpath.encode("utf-8"), f.open(), mode=f.mode)

        finally:
            try:
                shutil.rmtree(tempdir)
            except OSError:
                self.log(
                    logging.WARN,
                    "artifact",
                    {"tempdir": tempdir},
                    "Unable to delete {tempdir}",
                )
                pass


class WinArtifactJob(ArtifactJob):
    package_re = r"public/build/target\.(zip|tar\.gz)$"
    job_configuration = GeckoJobConfiguration

    _package_artifact_patterns = {
        "{product}/dependentlibs.list",
        "{product}/**/*.dll",
        "{product}/**/*.exe",
        "{product}/*.tlb",
    }

    @property
    def package_artifact_patterns(self):
        return {p.format(product=self.product) for p in self._package_artifact_patterns}

    # These are a subset of TEST_HARNESS_BINS in testing/mochitest/Makefile.in.
    # See `ArtifactJob.test_artifact_patterns` for why the order matters.
    test_artifact_patterns = (
        ("bin/BadCertAndPinningServer.exe", ("bin", "bin")),
        ("bin/DelegatedCredentialsServer.exe", ("bin", "bin")),
        ("bin/EncryptedClientHelloServer.exe", ("bin", "bin")),
        ("bin/FaultyServer.exe", ("bin", "bin")),
        ("bin/GenerateOCSPResponse.exe", ("bin", "bin")),
        ("bin/OCSPStaplingServer.exe", ("bin", "bin")),
        ("bin/SanctionsTestServer.exe", ("bin", "bin")),
        ("bin/ZeroRttAcceptServer.exe", ("bin", "bin")),
        ("bin/certutil.exe", ("bin", "bin")),
        ("bin/geckodriver.exe", ("bin", "bin")),
        ("bin/minidumpwriter.exe", ("bin", "bin")),
        ("bin/pk12util.exe", ("bin", "bin")),
        ("bin/screenshot.exe", ("bin", "bin")),
        ("bin/ssltunnel.exe", ("bin", "bin")),
        ("bin/xpcshell.exe", ("bin", "bin")),
        ("bin/http3server.exe", ("bin", "bin")),
        ("bin/content_analysis_sdk_agent.exe", ("bin", "bin")),
        ("bin/plugins/gmp-*/*/*", ("bin/plugins", "bin")),
        ("bin/plugins/*", ("bin/plugins", "plugins")),
        ("bin/components/*", ("bin/components", "bin/components")),
    )

    def process_package_artifact(self, filename, processed_filename):
        reader = JarReader(filename)
        patterns = self.package_artifact_patterns
        # None of the files we want are inside jars.
        names = [
            name
            for name in reader.entries
            if any(mozpath.match(name, pat) for pat in patterns)
        ]
        if not names:
            raise ValueError(
                f'Archive format changed! No pattern from "{patterns}" '
                "matched an archive path."
            )

        def extract(name):
            # strip off the relative "firefox/" bit from the path:
            basename = mozpath.join("bin", mozpath.relpath(name, self.product))
            with build_marker("ArtifactExtract", basename, log=self.log):
                return basename, reader[name].read()

        # zlib releases the GIL while inflating, so the members are
        # extracted on several cores. The largest ones, which take the longest,
        # start first; the processed archive keeps the original order.
        with self.get_writer(
            file=processed_filename, compress=False
        ) as writer, ThreadPoolExecutor() as executor:
            futures = {
                name: executor.submit(extract, name)
                for name in sorted(
                    names,
                    key=lambda name: reader.entries[name]["compressed_size"],
                    reverse=True,
                )
            }
            for name in names:
                basename, data = _future_result(futures.pop(name))
                self.log(
                    logging.DEBUG,
                    "artifact",
                    {"basename": basename},
                    "Adding {basename} to processed archive",
                )
                writer.add(basename.encode("utf-8"), data)


class UnfilteredProjectPackageArtifactJob(ArtifactJob):
    """An `ArtifactJob` that processes only the main project package and is
    unfiltered, i.e., does not change the internal structure of the main
    package.  For use in repackaging, where the artifact build mode VCS and
    Taskcluster integration is convenient but the whole package is needed (and
    DMGs are slow to work with locally).

    Desktop-only at this time.

    """

    # Can't yet handle `AndroidArtifactJob` uniformly, since the `product` is "mobile".
    package_re = "|".join([
        f"({cls.package_re})"
        for cls in (LinuxArtifactJob, MacArtifactJob, WinArtifactJob)
    ])
    job_configuration = GeckoJobConfiguration
    _licenses_artifact = None

    @property
    def _extra_archives(self):
        return {}

    def process_package_artifact(self, filename, processed_filename):
        tempdir = tempfile.mkdtemp()
        try:
            self.log(
                logging.DEBUG,
                "artifact",
                {"tempdir": tempdir},
                "Unpacking into {tempdir}",
            )
            is_dmg = filename.endswith(".dmg")
            dmg_tool, hfs_tool = _dmg_tools(self.log) if is_dmg else (None, None)
            mozinstall.install(filename, tempdir, dmg_tool=dmg_tool, hfs_tool=hfs_tool)

            # Avoid mismatches between local packages (Nightly.app) and CI artifacts
            # (Firefox Nightly.app).
            if is_dmg:
                bundle_dirs = glob.glob(mozpath.join(tempdir, "*.app"))
            else:
                bundle_dirs = glob.glob(
                    mozpath.join(tempdir, self._substs["MOZ_APP_NAME"])
                )

            if len(bundle_dirs) != 1:
                raise ValueError(f"Expected one source bundle, found: {bundle_dirs}")
            (source,) = bundle_dirs

            with self.get_writer(file=processed_filename, compress=False) as writer:
                finder = FileFinder(source)
                for p, f in finder.find("*"):
                    q = p
                    if is_dmg:
                        q = mozpath.join(self._substs["MOZ_MACBUNDLE_NAME"], q)
                    self.log(
                        logging.DEBUG,
                        "artifact",
                        {"path": q},
                        "Adding {path} to unfiltered project package archive",
                    )
                    writer.add(q.encode("utf-8"), f.open(), mode=f.mode)

        finally:
            try:
                shutil.rmtree(tempdir)
            except OSError:
                self.log(
                    logging.WARN,
                    "artifact",
                    {"tempdir": tempdir},
                    "Unable to delete {tempdir}",
                )


JOB_CLASSES = {
    "android": AndroidArtifactJob,
    "linux64": LinuxArtifactJob,
    "macosx64": MacArtifactJob,
    "win32": WinArtifactJob,
    "win64": WinArtifactJob,
}


def cachedmethod(cachefunc, lockfunc):
    """Decorator to wrap a class or instance method with a memoizing callable that
    saves results in a (possibly shared) cache. `lockfunc` returns the lock
    guarding accesses to that cache.
    """

    def decorator(method):
        def wrapper(self, *args, **kwargs):
            mapping = cachefunc(self)
            if mapping is None:
                return method(self, *args, **kwargs)
            lock = lockfunc(self)
            key = (method.__name__, args, tuple(sorted(kwargs.items())))
            with lock:
                try:
                    return mapping[key]
                except KeyError:
                    pass
            result = method(self, *args, **kwargs)
            with lock:
                mapping[key] = result
            return result

        return functools.update_wrapper(wrapper, method)

    return decorator


class CacheManager:
    """Maintain an LRU cache.  Provide simple persistence, including support for
    loading and saving the state using a "with" block.  Allow clearing the cache
    and printing the cache for debugging.

    Provide simple logging.
    """

    def __init__(
        self,
        cache_dir,
        cache_name,
        cache_size,
        cache_callback=None,
        log=None,
        skip_cache=False,
    ):
        self._skip_cache = skip_cache
        self._cache = pylru.lrucache(cache_size, callback=cache_callback)
        self._cache_lock = threading.Lock()
        self._cache_filename = mozpath.join(cache_dir, cache_name + "-cache.pickle")
        self._log = log
        mkdir(cache_dir, not_indexed=True)

    def log(self, *args, **kwargs):
        if self._log:
            self._log(*args, **kwargs)

    def load_cache(self):
        if self._skip_cache:
            self.log(
                logging.INFO, "artifact", {}, "Skipping cache: ignoring load_cache!"
            )
            return

        try:
            items = pickle.load(open(self._cache_filename, "rb"))
            for key, value in items:
                self._cache[key] = value
        except Exception as e:
            # Corrupt cache, perhaps?  Sadly, pickle raises many different
            # exceptions, so it's not worth trying to be fine grained here.
            # We ignore any exception, so the cache is effectively dropped.
            self.log(
                logging.INFO,
                "artifact",
                {"filename": self._cache_filename, "exception": repr(e)},
                "Ignoring exception unpickling cache file {filename}: {exception}",
            )
            pass

    def dump_cache(self):
        if self._skip_cache:
            self.log(
                logging.INFO, "artifact", {}, "Skipping cache: ignoring dump_cache!"
            )
            return

        ensureParentDir(self._cache_filename)
        pickle.dump(
            list(reversed(list(self._cache.items()))),
            open(self._cache_filename, "wb"),
            -1,
        )

    def clear_cache(self):
        if self._skip_cache:
            self.log(
                logging.INFO, "artifact", {}, "Skipping cache: ignoring clear_cache!"
            )
            return

        with self:
            self._cache.clear()

    def __enter__(self):
        self.load_cache()
        return self

    def __exit__(self, type, value, traceback):
        self.dump_cache()


class PushheadCache(CacheManager):
    """Helps map tree/revision pairs to parent pushheads according to the pushlog."""

    def __init__(self, cache_dir, log=None, skip_cache=False):
        CacheManager.__init__(
            self,
            cache_dir,
            "pushhead_cache",
            MAX_CACHED_TASKS,
            log=log,
            skip_cache=skip_cache,
        )

    @cachedmethod(operator.attrgetter("_cache"), operator.attrgetter("_cache_lock"))
    def parent_push(self, tree, revision):
        """Return the id and head revision of the push containing ``revision``
        on ``tree``."""
        cset_url_tmpl = (
            "https://hg.mozilla.org/{tree}/json-pushes?"
            "changeset={changeset}&version=2&tipsonly=1"
        )
        req = requests.get(
            cset_url_tmpl.format(tree=tree, changeset=revision),
            headers={"Accept": "application/json"},
        )
        if req.status_code not in range(200, 300):
            raise ValueError
        result = req.json()
        [(found_pushid, push)] = result["pushes"].items()
        return int(found_pushid), push["changesets"][-1]

    @cachedmethod(operator.attrgetter("_cache"), operator.attrgetter("_cache_lock"))
    def parent_pushhead_id(self, tree, revision):
        return self.parent_push(tree, revision)[0]

    @cachedmethod(operator.attrgetter("_cache"), operator.attrgetter("_cache_lock"))
    def pushid_range(self, tree, start, end):
        pushid_url_tmpl = (
            "https://hg.mozilla.org/{tree}/json-pushes?"
            "startID={start}&endID={end}&version=2&tipsonly=1"
        )

        req = requests.get(
            pushid_url_tmpl.format(tree=tree, start=start, end=end),
            headers={"Accept": "application/json"},
        )
        result = req.json()
        return [p["changesets"][-1] for p in result["pushes"].values()]


def _index_trees(tree, job):
    """Index names under which tree may publish job, most likely first."""
    # Grab the second part of the repo name, which is generally how things
    # are indexed. Eg: 'integration/autoland' is indexed as 'autoland'
    tree = tree.rpartition("/")[2]

    # Optimized builds are normally only published to the `.shippable`
    # index. Some consumers (e.g. the Android Gradle python tests) run on
    # autoland, where shippable Android builds aren't scheduled by default;
    # with MOZ_ARTIFACT_ALLOW_NON_SHIPPABLE they fall back to the regular
    # per-push opt builds. The shippable index is still tried first, so
    # branches that only publish shippable builds (central, beta, release,
    # esr) are unaffected. See bug 1768186 for lifting this more generally.
    # The app-services duplicates are not shippable builds, so they
    # publish the plain namespace rather than the shippable one.
    if job.endswith("-opt") and "-appservices-" not in job:
        # With the opt-in, and for jobs outside JOB_CHOICES, try both.
        if os.environ.get("MOZ_ARTIFACT_ALLOW_NON_SHIPPABLE") or job not in JOB_CHOICES:
            return [f"{tree}.shippable", tree]
        return [f"{tree}.shippable"]
    return [tree]


class TaskCache(CacheManager):
    """Map candidate pushheads to Task Cluster task IDs and artifact URLs."""

    def __init__(self, cache_dir, log=None, skip_cache=False):
        CacheManager.__init__(
            self,
            cache_dir,
            "artifact_url",
            MAX_CACHED_TASKS,
            log=log,
            skip_cache=skip_cache,
        )

    @cachedmethod(operator.attrgetter("_cache"), operator.attrgetter("_cache_lock"))
    def artifacts(self, tree, job, job_configuration, rev):
        from taskcluster.exceptions import TaskclusterRestFailure

        index = get_taskcluster_client("index")
        for candidate_tree in _index_trees(tree, job):
            namespace = f"{job_configuration.trust_domain}.v2.{candidate_tree}.revision.{rev}.{job_configuration.product}.{job}"
            self.log(
                logging.DEBUG,
                "artifact",
                {"namespace": namespace},
                "Searching Taskcluster index with namespace: {namespace}",
            )
            try:
                taskId = index.findTask(namespace)["taskId"]
                break
            except (KeyError, TaskclusterRestFailure) as e:
                if isinstance(e, TaskclusterRestFailure) and e.status_code != 404:
                    raise
        else:
            # Not all revisions correspond to pushes that produce the job we
            # care about; and even those that do may not have completed yet.
            raise ValueError(f"Task for {namespace} does not exist (yet)!")

        queue = get_taskcluster_client("queue")
        response = queue.listLatestArtifacts(taskId)
        return taskId, response["artifacts"]


class Artifacts:
    """Maintain state to efficiently fetch build artifacts from a Firefox tree."""

    def __init__(  # noqa: PLR0913
        self,
        tree,
        substs,
        defines,
        job=None,
        log=None,
        cache_dir=".",
        hg=None,
        git=None,
        jj=None,
        skip_cache=False,
        topsrcdir=None,
        download_tests=True,
        download_symbols=False,
        artifact_filters=None,
        no_process=False,
        unfiltered_project_package=False,
        mozbuild=None,
    ):
        artifact_filters = artifact_filters or []
        if (hg and git) or (not hg and not git):
            raise ValueError("Must provide path to exactly one of hg and git")

        if no_process and unfiltered_project_package:
            raise ValueError(
                "Must provide only one of no_process and unfiltered_project_package"
            )

        self._substs = substs
        self._defines = defines
        self._tree = tree
        default_job = self._guess_artifact_job()
        self._job = job or substs.get("MOZ_ARTIFACT_JOB") or default_job
        self._log = log
        self._topsrcdir = topsrcdir
        self._hg = hg
        self._git = git
        self._jj = jj
        if self._jj:
            self._git_root = self.run_jj("git", "root").strip()
        else:
            self._git_root = None
        self._cache_dir = cache_dir
        self._skip_cache = skip_cache
        self._no_process = no_process
        self._unfiltered_project_package = unfiltered_project_package

        job_configuration = (
            ThunderbirdJobConfiguration
            if substs.get("MOZ_BUILD_APP") == "comm/mail"
            else None
        )
        if not self._unfiltered_project_package:
            cls = JOB_CLASSES.get(self._job.partition("-")[0])
            if not cls:
                raise UserError(
                    f"Unknown platform in job {self._job} "
                    f"(expected {'-, '.join(JOB_CLASSES)}-)"
                )
            if cls is not JOB_CLASSES.get(default_job.partition("-")[0]):
                raise UserError(
                    f"Build job {self._job} doesn't match the target OS ({default_job})"
                )
            self._artifact_job = cls(
                log=self._log,
                download_tests=download_tests,
                download_symbols=download_symbols,
                artifact_filters=artifact_filters,
                override_job_configuration=job_configuration,
                substs=self._substs,
                mozbuild=mozbuild,
            )
        else:
            self._artifact_job = UnfilteredProjectPackageArtifactJob(
                log=self._log,
                download_tests=False,
                download_symbols=False,
                artifact_filters=[],
                override_job_configuration=job_configuration,
                substs=self._substs,
                mozbuild=mozbuild,
            )

        self._task_cache = TaskCache(
            self._cache_dir, log=self._log, skip_cache=self._skip_cache
        )
        self._artifact_cache = ArtifactCache(
            self._cache_dir, log=self._log, skip_cache=self._skip_cache
        )
        self._pushhead_cache = PushheadCache(
            self._cache_dir, log=self._log, skip_cache=self._skip_cache
        )

    def log(self, *args, **kwargs):
        if self._log:
            self._log(*args, **kwargs)

    def run_hg(self, *args, **kwargs):
        env = kwargs.get("env", {})
        env["HGPLAIN"] = "1"
        kwargs["universal_newlines"] = True
        return subprocess.check_output([self._hg] + list(args), **kwargs)

    def run_jj(self, *args, **kwargs):
        kwargs["universal_newlines"] = True
        return subprocess.check_output(
            [self._jj] + list(args), **kwargs, cwd=self._topsrcdir
        )

    def check_git_output(self, cmd, *args, **kwargs):
        env = os.environ.copy()
        if self._git_root:
            env["GIT_DIR"] = self._git_root
        kwargs["universal_newlines"] = True
        return subprocess.check_output([self._git] + cmd, *args, **kwargs, env=env)

    def call_git(self, cmd, *args, **kwargs):
        env = os.environ.copy()
        if self._git_root:
            env["GIT_DIR"] = self._git_root
        return subprocess.call([self._git] + cmd, *args, **kwargs, env=env)

    @property
    @functools.cache
    def _is_git_cinnabar(self):
        if self._git:
            try:
                metadata = self.check_git_output(
                    [
                        "rev-parse",
                        "--revs-only",
                        "refs/cinnabar/metadata",
                    ],
                    cwd=self._topsrcdir,
                )
                return bool(metadata.strip())
            except subprocess.CalledProcessError:
                pass

        return False

    @property
    @functools.cache
    def _git_repo_kind(self):
        for kind, commit in (
            ("firefox", "2ca566cd74d5d0863ba7ef0529a4f88b2823eb43"),
            ("gecko-dev", "05e5d33a570d48aed58b2d38f5dfc0a7870ff8d3"),
            ("pure-cinnabar", "028d2077b6267f634c161a8a68e2feeee0cfb663"),
        ):
            if (
                self.call_git(
                    [
                        "cat-file",
                        "-e",
                        f"{commit}^{{commit}}",
                    ],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    cwd=self._topsrcdir,
                )
                == 0
            ):
                return kind
        # Fall back to the new default git repository.
        return "firefox"

    def _guess_artifact_job(self):
        # Add the "-debug" suffix to the guessed artifact job name
        # if MOZ_DEBUG is enabled.
        if self._substs.get("MOZ_DEBUG"):
            target_suffix = "-debug"
        else:
            target_suffix = "-opt"

        if self._substs.get("MOZ_BUILD_APP", "") == "mobile/android":
            if self._substs.get("MOZ_APPSERVICES_IN_TREE"):
                target_suffix = "-appservices" + target_suffix
            if self._substs["ANDROID_CPU_ARCH"] == "x86_64":
                return "android-x86_64" + target_suffix
            if self._substs["ANDROID_CPU_ARCH"] == "arm64-v8a":
                return "android-aarch64" + target_suffix
            return "android-arm" + target_suffix

        target_64bit = False
        if self._substs["TARGET_CPU"] == "x86_64":
            target_64bit = True

        if self._defines.get("XP_LINUX", False):
            if self._substs["TARGET_CPU"] == "aarch64":
                return "linux64-aarch64" + target_suffix
            return ("linux64" if target_64bit else "linux") + target_suffix
        if self._defines.get("XP_WIN", False):
            if self._substs["TARGET_CPU"] == "aarch64":
                return "win64-aarch64" + target_suffix
            return ("win64" if target_64bit else "win32") + target_suffix
        if self._defines.get("XP_MACOSX", False):
            if self._substs["TARGET_CPU"] == "x86_64":
                return "macosx64" + target_suffix
            if self._substs["TARGET_CPU"] == "aarch64":
                return "macosx64-aarch64" + target_suffix

        raise Exception("Cannot determine default job for |mach artifact|!")

    def _pushheads_from_rev(self, rev, count):
        """Queries hg.mozilla.org's json-pushlog for pushheads that are nearby
        ancestors or `rev`. Multiple trees are queried, as the `rev` may
        already have been pushed to multiple repositories. For each repository
        containing `rev`, the pushhead introducing `rev` and the previous
        `count` pushheads from that point are included in the output.
        """

        with self._pushhead_cache as pushhead_cache:
            found_pushids = {}

            search_trees = self._artifact_job.candidate_trees
            for tree in search_trees:
                self.log(
                    logging.DEBUG,
                    "artifact",
                    {"tree": tree, "rev": rev},
                    "Attempting to find a pushhead containing {rev} on {tree}.",
                )
                try:
                    with build_marker(
                        "ArtifactPushlog", f"{tree} push of {rev}", log=self.log
                    ):
                        pushid = pushhead_cache.parent_pushhead_id(tree, rev)
                    found_pushids[tree] = pushid
                except ValueError:
                    continue

            candidate_pushheads = collections.defaultdict(list)

            for tree, pushid in found_pushids.items():
                end = pushid
                start = pushid - NUM_PUSHHEADS_TO_QUERY_PER_PARENT

                self.log(
                    logging.DEBUG,
                    "artifact",
                    {
                        "tree": tree,
                        "pushid": pushid,
                        "num": NUM_PUSHHEADS_TO_QUERY_PER_PARENT,
                    },
                    "Retrieving the last {num} pushheads starting with id {pushid} on {tree}",
                )
                with build_marker(
                    "ArtifactPushlog", f"{tree} pushes {start} to {end}", log=self.log
                ):
                    pushheads = pushhead_cache.pushid_range(tree, start, end)
                for pushhead in pushheads:
                    candidate_pushheads[pushhead].append(tree)

        return candidate_pushheads

    def _deepen_shallow_clone(self, source_url, rev):
        vcs = get_repository_object(self._topsrcdir)
        if not vcs.is_shallow:
            return

        with build_marker("ArtifactVcs", "deepen shallow clone", log=self.log):
            self.check_git_output(
                [
                    "fetch",
                    "--no-tags",
                    f"--deepen={NUM_REVISIONS_TO_QUERY}",
                    "--filter=tree:0",
                    source_url,
                    self.check_git_output(
                        ["rev-parse", rev], cwd=self._topsrcdir
                    ).strip(),
                ],
                cwd=self._topsrcdir,
            )

    def _get_revisions_from_git(self, rev="HEAD"):
        if source_url := os.environ.get("MOZ_SOURCE_GIT_REPO"):
            self._deepen_shallow_clone(source_url, rev)

        rev_list = self.check_git_output(
            [
                "rev-list",
                "--topo-order",
                f"--max-count={NUM_REVISIONS_TO_QUERY}",
                rev,
            ],
            cwd=self._topsrcdir,
        )

        if self._is_git_cinnabar:
            hash_list = self.check_git_output(
                ["cinnabar", "git2hg"] + rev_list.splitlines(),
                cwd=self._topsrcdir,
            )
        elif self._git_repo_kind == "firefox":
            hash_list = rev_list

        zeroes = "0" * 40

        hashes = []
        for hash_unstripped in hash_list.splitlines():
            hash = hash_unstripped.strip()
            if not hash or hash == zeroes:
                continue
            hashes.append(hash)
        if not hashes:
            msg = "Could not list any recent revisions in your clone."
            if self._git and not self._is_git_cinnabar:
                msg += (
                    "\n\nYour clone does not have git-cinnabar metadata,"
                    " please ensure git-cinnabar is installed and run the following commands,"
                    " replacing `origin` as necessary:"
                    "\n  `git remote set-url origin hg://hg.mozilla.org/mozilla-unified`"
                    "\n  `git config cinnabar.refs bookmarks`"
                    "\n  `git config --add remote.origin.fetch refs/heads/central:refs/remotes/origin/main`"
                    "\n  `git -c fetch.prune=true remote update origin`"
                )
            raise UserError(msg)
        return hashes

    def _get_recent_public_revisions(self):
        """Returns recent ancestors of the working parent that are likely to
        to be known to Mozilla automation.

        If we're using git, retrieves hg revisions from git-cinnabar.
        """

        if self._jj:
            workspace_rev = self.run_jj(
                "log", "--revisions", "@", "--template", "commit_id", "--no-graph"
            ).strip()
            return self._get_revisions_from_git(workspace_rev)
        if self._git:
            return self._get_revisions_from_git()

        # Mercurial updated the ordering of "last" in 4.3. We use revision
        # numbers to order here to accommodate multiple versions of hg.
        last_revs = self.run_hg(
            "log",
            "--template",
            "{rev}:{node}\n",
            "-r",
            f"last(public() and ::., {NUM_REVISIONS_TO_QUERY})",
            cwd=self._topsrcdir,
        ).splitlines()

        if len(last_revs) == 0:
            raise UserError(
                """\
There are no public revisions.
This can happen if the repository is created from bundle file and never pulled
from remote.  Please run `hg pull` and build again.
https://source.firefox.dev/docs/contributing/vcs/mercurial_bundles.html
"""
            )

        self.log(
            logging.DEBUG,
            "artifact",
            {"len": len(last_revs)},
            "hg suggested {len} candidate revisions",
        )

        def to_pair(line):
            rev, node = line.split(":", 1)
            return (int(rev), node)

        pairs = [to_pair(r) for r in last_revs]

        # Python's tuple sort orders by first component: here, the (local)
        # revision number.
        nodes = [pair[1] for pair in sorted(pairs, reverse=True)]

        for node in nodes[:20]:
            self.log(
                logging.DEBUG,
                "artifact",
                {"node": node},
                "hg suggested candidate revision: {node}",
            )
        self.log(
            logging.DEBUG,
            "artifact",
            {"remaining": max(0, len(nodes) - 20)},
            "hg suggested candidate revision: and {remaining} more",
        )

        return nodes

    def _find_pushheads(self):
        """Returns an iterator of recent pushhead revisions, starting with the
        working parent.
        """

        with build_marker("ArtifactVcs", "recent public revisions", log=self.log):
            last_revs = self._get_recent_public_revisions()
        count = 0
        # (tree, revision) pairs that were already yielded.
        yielded = set()
        candidate_pushheads = {}
        if self._git and not self._is_git_cinnabar:
            candidate_pushheads = {
                rev: self._artifact_job.candidate_trees for rev in last_revs
            }
        else:
            # The most recent public revision is often itself a pushhead, in
            # which case it's the first candidate, and there is no need to
            # query the pushlog for more unless it doesn't have artifacts.
            first = next((r.rstrip() for r in last_revs if r.rstrip()), None)
            for tree in self._artifact_job.candidate_trees if first else ():
                with self._pushhead_cache as pushhead_cache:
                    try:
                        with build_marker(
                            "ArtifactPushlog", f"{tree} push of {first}", log=self.log
                        ):
                            _, head = pushhead_cache.parent_push(tree, first)
                    except ValueError:
                        continue
                if head == first:
                    count += 1
                    yielded.add((tree, first))
                    yield [tree], first

            for rev in last_revs:
                candidate_pushheads = self._pushheads_from_rev(
                    rev.rstrip(), NUM_PUSHHEADS_TO_QUERY_PER_PARENT
                )
                if candidate_pushheads:
                    break
        for rev_unstripped in last_revs:
            rev = rev_unstripped.rstrip()
            if not rev:
                continue
            trees = [
                tree
                for tree in candidate_pushheads.get(rev, [])
                if (tree, rev) not in yielded
            ]
            if not trees:
                continue
            count += 1
            yield trees, rev

        if not count:
            raise Exception(
                f"Could not find any candidate pushheads in the last {NUM_PUSHHEADS_TO_QUERY_PER_PARENT} revisions.\n"
                f"Search started with {last_revs[0]}, which must be known to Mozilla automation.\n\n"
                f"see https://source.firefox.dev/docs/contributing/build/artifact_builds.html"
            )

    def find_pushhead_artifacts(self, task_cache, job, tree, pushhead):
        try:
            with build_marker(
                "ArtifactFind", f"{job} on {tree} at {pushhead}", log=self.log
            ):
                taskId, artifacts = task_cache.artifacts(
                    tree, job, self._artifact_job.job_configuration, pushhead
                )
        except ValueError:
            return None

        urls = []
        for artifact_name in self._artifact_job.find_candidate_artifacts(artifacts):
            url = (
                f"{get_root_url()}/api/queue/v1/task/{taskId}/artifacts/{artifact_name}"
            )
            urls.append(url)
        if urls:
            self.log(
                logging.DEBUG,
                "artifact",
                {"pushhead": pushhead, "tree": tree},
                "Installing from remote pushhead {pushhead} on {tree}",
            )
            return urls
        return None

    def _process_file(self, filename):
        """Post-process a downloaded artifact if necessary, and return the path
        of the processed artifact, or None if processing is disabled."""
        self.log(
            logging.DEBUG,
            "artifact",
            {"filename": filename},
            "Installing from {filename}",
        )

        if self._no_process:
            return None

        # Do we need to post-process?
        processed_filename = filename + PROCESSED_SUFFIX
        if self._unfiltered_project_package:
            processed_filename = filename + UNFILTERED_PROJECT_PACKAGE_PROCESSED_SUFFIX

        if self._skip_cache and os.path.exists(processed_filename):
            self.log(
                logging.INFO,
                "artifact",
                {"path": processed_filename},
                "Skipping cache: removing cached processed artifact {path}",
            )
            os.remove(processed_filename)

        if not os.path.exists(processed_filename):
            self.log(
                logging.DEBUG,
                "artifact",
                {"filename": filename},
                "Processing contents of {filename}",
            )
            self.log(
                logging.DEBUG,
                "artifact",
                {"processed_filename": processed_filename},
                "Writing processed {processed_filename}",
            )
            try:
                with build_marker("ArtifactProcess", filename, log=self.log):
                    self._artifact_job.process_artifact(filename, processed_filename)
            except Exception as e:
                # Delete the partial output of failed processing.
                try:
                    os.remove(processed_filename)
                except FileNotFoundError:
                    pass
                raise e

        self._artifact_cache._persist_limit.register_file(processed_filename)
        return processed_filename

    def _install_processed_file(self, filename, processed_filename, distdir):
        # Copy all .so files, avoiding modification where possible.
        ensureParentDir(mozpath.join(distdir, ".dummy"))

        if processed_filename is None:
            orig_basename = self._artifact_job._get_orig_basename(filename)
            path = mozpath.join(distdir, orig_basename)
            with build_marker("ArtifactInstall", path, log=self.log), FileAvoidWrite(
                path, readmode="rb"
            ) as fh:
                shutil.copyfileobj(open(filename, mode="rb"), fh)
            self.log(
                logging.DEBUG,
                "artifact",
                {"path": path},
                "Copied unprocessed artifact: to {path}",
            )
            return

        self.log(
            logging.DEBUG,
            "artifact",
            {"processed_filename": processed_filename},
            "Installing from processed {processed_filename}",
        )

        with build_marker(
            "ArtifactInstall", processed_filename, log=self.log
        ), zipfile.ZipFile(processed_filename) as zf:
            for info in zf.infolist():
                n = mozpath.join(distdir, info.filename)
                fh = FileAvoidWrite(n, readmode="rb")
                shutil.copyfileobj(zf.open(info), fh)
                file_existed, file_updated = fh.close()
                self.log(
                    logging.DEBUG,
                    "artifact",
                    {
                        "updating": "Updating" if file_updated else "Not updating",
                        "filename": n,
                    },
                    "{updating} {filename}",
                )
                if not file_existed or file_updated:
                    # Libraries and binaries may need to be marked executable,
                    # depending on platform.
                    perms = (
                        info.external_attr >> 16
                    )  # See http://stackoverflow.com/a/434689.
                    perms |= (
                        stat.S_IWUSR | stat.S_IRUSR | stat.S_IRGRP | stat.S_IROTH
                    )  # u+w, a+r.
                    os.chmod(n, perms)

    def _install_from_sources(self, sources, fetch, distdir):
        """Fetch and process all ``sources`` concurrently, then install them
        into ``distdir`` sequentially, in order, since later artifacts may
        overwrite files from earlier ones."""

        def prepare(source):
            filename = fetch(source)
            if not self._no_process and self._artifact_job.upload_symbols_archive(
                filename
            ):
                return None
            return filename, self._process_file(filename)

        with ThreadPoolExecutor(max_workers=max(len(sources), 1)) as executor:
            futures = [executor.submit(prepare, source) for source in sources]
            try:
                for future in futures:
                    if prepared := _future_result(future):
                        self._install_processed_file(*prepared, distdir)
            except BaseException:
                self._artifact_cache.cancel()
                raise
        return 0

    def _fetch_url(self, url):
        self.log(logging.DEBUG, "artifact", {"url": url}, "Installing from {url}")
        return self._artifact_cache.fetch(url)

    def install_from_files(self, filenames, distdir):
        return self._install_from_sources(filenames, lambda f: f, distdir)

    def install_from_urls(self, urls, distdir):
        return self._install_from_sources(urls, self._fetch_url, distdir)

    def _install_from_hg_pushheads(self, hg_pushheads, distdir):
        """Iterate pairs (hg_hash, {tree-set}) associating hg revision hashes
        and tree-sets they are known to be in, trying to download and
        install from each.
        """

        candidates = (
            (tree, hg_hash) for trees, hg_hash in hg_pushheads for tree in trees
        )
        pending = collections.deque()
        count = 0

        def submit_next():
            nonlocal count
            candidate = next(candidates, None)
            if candidate is None:
                return False
            tree, hg_hash = candidate
            count += 1
            self.log(
                logging.DEBUG,
                "artifact",
                {"hg_hash": hg_hash, "tree": tree},
                # XXXgijs this log is now correct (these are git revs);
                # Updating the variable naming is bug 1993477.
                "Trying to find artifacts for git revision {hg_hash} on tree {tree}.",
            )
            pending.append(
                executor.submit(
                    self.find_pushhead_artifacts, task_cache, self._job, tree, hg_hash
                )
            )
            return True

        # Look candidates up concurrently, but consume the results in order so
        # that the most recent pushhead with artifacts wins. The executor is
        # exited before the task cache, which persists it.
        with self._task_cache as task_cache, ThreadPoolExecutor(
            max_workers=MAX_CONCURRENT_ARTIFACT_FINDS
        ) as executor:
            try:
                while len(pending) < MAX_CONCURRENT_ARTIFACT_FINDS and submit_next():
                    pass
                while pending:
                    if urls := _future_result(pending.popleft()):
                        for future in pending:
                            future.cancel()
                        return self.install_from_urls(urls, distdir)
                    submit_next()
            except BaseException:
                for future in pending:
                    future.cancel()
                raise

        self.log(
            logging.ERROR,
            "artifact",
            {"count": count},
            "Tried {count} pushheads, no built artifacts found.",
        )
        return 1

    def _check_job_is_indexed(self, trees):
        """Bail on an unknown job, not indexed on any of trees."""
        from taskcluster.exceptions import TaskclusterRestFailure

        if self._job in JOB_CHOICES:
            return

        config = self._artifact_job.job_configuration
        index = get_taskcluster_client("index")
        for tree in trees:
            for n in _index_trees(tree, self._job):
                ns = f"{config.trust_domain}.v2.{n}.latest.{config.product}.{self._job}"
                try:
                    index.findTask(ns)
                    return
                except TaskclusterRestFailure as e:
                    if e.status_code != 404:
                        raise
        raise UserError(
            f"Unknown build job {self._job}, not found on {', '.join(trees)}"
        )

    def install_from_recent(self, distdir):
        self._check_job_is_indexed(self._artifact_job.candidate_trees)
        hg_pushheads = self._find_pushheads()
        return self._install_from_hg_pushheads(hg_pushheads, distdir)

    def install_from_revset(self, revset, distdir):
        revision = None
        try:
            if self._hg:
                revision = self.run_hg(
                    "log", "--template", "{node}\n", "-r", revset, cwd=self._topsrcdir
                ).strip()
            elif self._git:
                revset = self.check_git_output(
                    ["rev-parse", f"{revset}^{{commit}}"],
                    stderr=open(os.devnull, "w"),
                    cwd=self._topsrcdir,
                ).strip()
            else:
                # Fallback to the exception handling case from both hg and git
                raise subprocess.CalledProcessError()
        except subprocess.CalledProcessError:
            # If the mercurial of git commands above failed, it means the given
            # revset is not known locally to the VCS. But if the revset looks
            # like a complete sha1, assume it is a mercurial sha1 that hasn't
            # been pulled, and use that.
            if re.match(r"^[A-Fa-f0-9]{40}$", revset):
                revision = revset

        if revision is None and self._git:
            if self._is_git_cinnabar:
                revision = self.check_git_output(
                    ["cinnabar", "git2hg", revset],
                    cwd=self._topsrcdir,
                ).strip()
            elif self._git_repo_kind == "firefox":
                revision = revset

        if revision == "0" * 40 or revision is None:
            raise ValueError(
                "revision specification must resolve to a commit known to hg"
            )
        if len(revision.split("\n")) != 1:
            raise ValueError(
                "revision specification must resolve to exactly one commit"
            )

        self.log(
            logging.INFO,
            "artifact",
            {"revset": revset, "revision": revision},
            "Will only accept artifacts from a pushhead at {revision} "
            '(matched revset "{revset}").',
        )
        # Include try in our search to allow pulling from a specific push.
        trees = self._artifact_job.candidate_trees + [
            self._artifact_job.job_configuration.try_tree
        ]
        self._check_job_is_indexed(trees)
        return self._install_from_hg_pushheads([(trees, revision)], distdir)

    def install_from_task(self, taskId, distdir):
        queue = get_taskcluster_client("queue")
        response = queue.listLatestArtifacts(taskId)
        artifacts = response["artifacts"]

        urls = []
        for artifact_name in self._artifact_job.find_candidate_artifacts(artifacts):
            url = (
                f"{get_root_url()}/api/queue/v1/task/{taskId}/artifacts/{artifact_name}"
            )
            urls.append(url)
        if not urls:
            raise ValueError(f"Task {taskId} existed, but no artifacts found!")
        return self.install_from_urls(urls, distdir)

    def install_from(self, source, distdir):
        """Install artifacts from a ``source`` into the given ``distdir``."""
        if (source and os.path.isfile(source)) or "MOZ_ARTIFACT_FILE" in os.environ:
            source = source or os.environ["MOZ_ARTIFACT_FILE"]
            return self.install_from_files(source.split(os.pathsep), distdir)

        if (source and urlparse(source).scheme) or "MOZ_ARTIFACT_URL" in os.environ:
            source = source or os.environ["MOZ_ARTIFACT_URL"]
            return self.install_from_urls(source.split(), distdir)

        if source or "MOZ_ARTIFACT_REVISION" in os.environ:
            source = source or os.environ["MOZ_ARTIFACT_REVISION"]
            return self.install_from_revset(source, distdir)

        for var in (
            f"MOZ_ARTIFACT_TASK_{self._job.upper().replace('-', '_')}",
            "MOZ_ARTIFACT_TASK",
        ):
            if var in os.environ:
                return self.install_from_task(os.environ[var], distdir)

        return self.install_from_recent(distdir)

    def clear_cache(self):
        self.log(logging.INFO, "artifact", {}, "Deleting cached artifacts and caches.")
        self._task_cache.clear_cache()
        self._artifact_cache.clear_cache()
        self._pushhead_cache.clear_cache()
