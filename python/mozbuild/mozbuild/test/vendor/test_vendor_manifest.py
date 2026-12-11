#  This Source Code Form is subject to the terms of the Mozilla Public
#  License, v. 2.0. If a copy of the MPL was not distributed with this
#  file, You can obtain one at https://mozilla.org/MPL/2.0/.

# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import http.server
import io
import logging
import os
import shutil
import subprocess
import tarfile
import threading
from contextlib import nullcontext as does_not_raise
from unittest import mock

import pytest
from mozunit import main
from mozversioncontrol import get_repository_object

from mozbuild.vendor.host_base import TagNotFound
from mozbuild.vendor.host_googlesource import GoogleSourceHost
from mozbuild.vendor.moz_yaml import get_stages
from mozbuild.vendor.rewrite_mozbuild import (
    MozBuildFileAlreadyListedException,
    MozBuildFileNotListedException,
    MozBuildRewriteException,
    add_file_to_moz_build_file,
    moz_build_mentions_file,
    remove_file_from_moz_build_file,
)
from mozbuild.vendor.vendor_manifest import (
    MozBuildUpdateError,
    VendorManifest,
    _replace_in_file,
)


@pytest.mark.parametrize(
    "pattern,replacement,input_data,expected,exception",
    [
        (
            "lookup.c",
            "vorbis_lookup.c",
            '#include "lookup.c"\n',
            '#include "vorbis_lookup.c"\n',
            does_not_raise(),
        ),
        (
            "lookup.c",
            "vorbis_lookup.c",
            '#include "vorbis_lookup.c"\n',
            '#include "vorbis_lookup.c"\n',
            pytest.raises(Exception),
        ),
        (
            "@VCS_TAG@",
            "616bfd1506a8a75c6a358e578cbec9ca11931502",
            '#define DAV1D_VERSION "@VCS_TAG@"\n',
            '#define DAV1D_VERSION "616bfd1506a8a75c6a358e578cbec9ca11931502"\n',
            does_not_raise(),
        ),
        (
            "@VCS_TAG@",
            "616bfd1506a8a75c6a358e578cbec9ca11931502",
            '#define DAV1D_VERSION "8a651f3a1f40fe73847423fb6a5776103cb42218"\n',
            '#define DAV1D_VERSION "616bfd1506a8a75c6a358e578cbec9ca11931502"\n',
            pytest.raises(Exception),
        ),
        (
            "[regexy pattern]",
            "replaced",
            "here\nis [regexy pattern]\n",
            "here\nis replaced\n",
            does_not_raise(),
        ),
        (
            "some (other) regex.",
            "replaced,",
            "This can be some (other) regex. Yo!\n",
            "This can be replaced, Yo!\n",
            does_not_raise(),
        ),
    ],
)
def test_replace_in_file(
    tmp_path, pattern, replacement, input_data, expected, exception
):
    file = tmp_path / "file.txt"
    file.write_text(input_data)

    with exception:
        _replace_in_file(file, pattern, replacement, regex=False)
        assert file.read_text() == expected


@pytest.mark.parametrize(
    "pattern,replacement,input_data,expected,exception",
    [
        (
            r"\[tag v[1-9\.]+\]",
            "[tag v1.2.13]",
            "Version:\n#[tag v1.2.12]\n",
            "Version:\n#[tag v1.2.13]\n",
            does_not_raise(),
        ),
        (
            r"\[tag v[1-9\.]+\]",
            "[tag v1.2.13]",
            "Version:\n#[tag v1.2.13]\n",
            "Version:\n#[tag v1.2.13]\n",
            does_not_raise(),
        ),
        (
            r"\[tag v[1-9\.]+\]",
            "[tag v0.17.0]",
            "Version:\n#[tag v0.16.3]\n",
            "Version:\n#[tag v0.17.0]\n",
            pytest.raises(Exception),
        ),
        (
            r"\[tag v[1-9\.]+\]",
            "[tag v0.17.0]",
            "Version:\n#[tag v0.16.3]\n",
            "Version:\n#[tag v0.17.0]\n",
            pytest.raises(Exception),
        ),
        (
            r'DEFINES\["OPUS_VERSION"\] = "(.+)"',
            'DEFINES["OPUS_VERSION"] = "5023249b5c935545fb02dbfe845cae996ecfc8bb"',
            'DEFINES["OPUS_BUILD"] = True\nDEFINES["OPUS_VERSION"] = "8a651f3a1f40fe73847423fb6a5776103cb42218"\nDEFINES["USE_ALLOCA"] = True\n',
            'DEFINES["OPUS_BUILD"] = True\nDEFINES["OPUS_VERSION"] = "5023249b5c935545fb02dbfe845cae996ecfc8bb"\nDEFINES["USE_ALLOCA"] = True\n',
            does_not_raise(),
        ),
        (
            r'DEFINES\["OPUS_VERSION"\] = "(.+)"',
            'DEFINES["OPUS_VERSION"] = "5023249b5c935545fb02dbfe845cae996ecfc8bb"',
            'DEFINES["OPUS_BUILD"] = True\nDEFINES["OPUS_TAG"] = "8a651f3a1f40fe73847423fb6a5776103cb42218"\nDEFINES["USE_ALLOCA"] = True\n',
            'DEFINES["OPUS_BUILD"] = True\nDEFINES["OPUS_VERSION"] = "5023249b5c935545fb02dbfe845cae996ecfc8bb"\nDEFINES["USE_ALLOCA"] = True\n',
            pytest.raises(Exception),
        ),
    ],
)
def test_replace_in_file_regex(
    tmp_path, pattern, replacement, input_data, expected, exception
):
    file = tmp_path / "file.txt"
    file.write_text(input_data)

    with exception:
        _replace_in_file(file, pattern, replacement, regex=True)
        assert file.read_text() == expected


def _fake_manifest():
    # import_local_patches only needs these four helpers, so build a bare
    # instance rather than a full MozbuildObject.
    vm = VendorManifest.__new__(VendorManifest)
    vm.logInfo = lambda *args, **kwargs: None
    vm.log = lambda *args, **kwargs: None
    vm.convert_patterns_to_paths = lambda directory, patterns: [
        os.path.join(directory, pattern) for pattern in patterns
    ]

    def run_process(args, log_name=None, ensure_exit_code=0):
        result = subprocess.run(args, capture_output=True, text=True, check=False)
        if result.returncode != ensure_exit_code:
            raise Exception(f"{args[0]} exited {result.returncode}: {result.stderr}")

    vm.run_process = run_process
    return vm


_PATCH = "--- a/f.txt\n+++ b/f.txt\n@@ -1,3 +1,4 @@\n line1\n line2\n+added\n line3\n"
_ORIGINAL = "line1\nline2\nline3\n"
_PATCHED = "line1\nline2\nadded\nline3\n"


@pytest.mark.skipif(shutil.which("patch") is None, reason="requires patch(1)")
def test_import_local_patches_applies_cleanly(tmp_path):
    (tmp_path / "0.patch").write_text(_PATCH)
    (tmp_path / "f.txt").write_text(_ORIGINAL)

    _fake_manifest().import_local_patches(["0.patch"], str(tmp_path), str(tmp_path))

    assert (tmp_path / "f.txt").read_text() == _PATCHED


@pytest.mark.skipif(shutil.which("patch") is None, reason="requires patch(1)")
def test_import_local_patches_fails_on_already_applied(tmp_path):
    # Guards --forward: without it, `patch --batch` assumes -R and silently
    # un-applies an already-present change (exit 0), reverting upstreamed code.
    (tmp_path / "0.patch").write_text(_PATCH)
    (tmp_path / "f.txt").write_text(_PATCHED)

    with pytest.raises(Exception):
        _fake_manifest().import_local_patches(["0.patch"], str(tmp_path), str(tmp_path))

    assert (tmp_path / "f.txt").read_text() == _PATCHED


@pytest.mark.parametrize(
    "tracking,revision,tag_raises,expect_tag_lookup,expect_commit_lookup,exception",
    [
        # A normal tag resolves via the tag lookup; no commit fallback.
        ("tag", "v1.6.0", None, True, False, does_not_raise()),
        # A tag-tracking library pinned to a full commit hash: the tag lookup
        # fails, so we fall back to resolving it as a commit (bug 2056506).
        (
            "tag",
            "991170bbab3e6afc74666d124f3f1dc7be942cd0",
            TagNotFound("no such tag"),
            True,
            True,
            does_not_raise(),
        ),
        # An abbreviated (>= 7 hex) commit hash falls back too.
        ("tag", "991170b", TagNotFound("no such tag"), True, True, does_not_raise()),
        # A tag-tracking revision that is missing upstream and does NOT look like
        # a commit hash must re-raise, not be silently misread as a commit.
        (
            "tag",
            "release-2.1.13-stable",
            TagNotFound("no such tag"),
            True,
            False,
            pytest.raises(TagNotFound),
        ),
        # Commit tracking always resolves as a commit; the tag lookup is unused.
        (
            "commit",
            "991170bbab3e6afc74666d124f3f1dc7be942cd0",
            None,
            False,
            True,
            does_not_raise(),
        ),
    ],
)
def test_ref_resolution_commit_hash_fallback(
    tracking, revision, tag_raises, expect_tag_lookup, expect_commit_lookup, exception
):
    """mach vendor resolves the pinned revision correctly, including the
    tag-tracking-pinned-to-a-commit-hash fallback (bug 2056506)."""
    vm = VendorManifest.__new__(VendorManifest)
    vm.log = mock.Mock()

    source_host = mock.Mock()
    if tag_raises is not None:
        source_host.upstream_tag.side_effect = tag_raises
    else:
        source_host.upstream_tag.return_value = ("v1.6.0", "2025-07-11T00:00:00Z")
    source_host.upstream_commit.return_value = (revision, "2025-08-07T00:00:00Z")
    vm.get_source_host = mock.Mock(return_value=source_host)

    manifest = {
        "origin": {"name": "testlib", "revision": "in-tree-revision"},
        "vendoring": {
            "url": "https://example.com/testlib",
            "tracking": tracking,
            "vendor-directory": "third_party/testlib",
        },
    }

    with exception:
        # check_for_update=True makes vendor() return right after resolving the
        # revision, so only the resolution logic is exercised.
        vm.vendor(
            mock.Mock(),  # command_context
            "third_party/testlib/moz.yaml",  # yaml_file
            manifest,
            revision,
            False,  # ignore_modified
            True,  # check_for_update
            False,  # force
            False,  # add_to_exports
            [],  # stages
            False,  # commit
            False,  # new_files_only
        )

    assert source_host.upstream_tag.called == expect_tag_lookup
    assert source_host.upstream_commit.called == expect_commit_lookup


@pytest.mark.parametrize(
    "initial_value",
    [
        "v1.3.0",  # plain unquoted tag (already worked before the fix)
        '"v1.3.0"',  # double-quoted value (bug 2056510)
        "'2df68f811fc1'",  # single-quoted hash
        "VER-2-14-1",  # tag not starting with v/./hex (was silently skipped)
        "release-2.1.13-stable",  # another non-hex-prefixed tag
        "0123456789abcdef",  # bare commit hash
    ],
)
def test_update_yaml_rewrites_quoted_and_unusual_values(tmp_path, initial_value):
    """update_yaml rewrites the release/revision lines even when the existing
    value is quoted or does not start with v/./hex (bug 2056510)."""
    moz_yaml = tmp_path / "moz.yaml"
    moz_yaml.write_text(
        "origin:\n"
        f"  release: {initial_value} (2023-01-01T00:00:00Z).\n"
        f"  revision: {initial_value}\n"
    )

    vm = VendorManifest.__new__(VendorManifest)
    vm.yaml_file = str(moz_yaml)
    vm.update_yaml("v9.9.9", "2026-01-01T00:00:00Z")

    result = moz_yaml.read_text()
    assert "  release: v9.9.9 (2026-01-01T00:00:00Z).\n" in result
    assert "  revision: v9.9.9\n" in result


@mock.patch(
    "mozbuild.vendor.vendor_manifest.moz_build_mentions_file", new=lambda *args: True
)
@mock.patch("mozbuild.vendor.vendor_manifest.remove_file_from_moz_build_file")
@mock.patch("mozbuild.vendor.vendor_manifest.add_file_to_moz_build_file")
def test_update_moz_build_only_touches_tracked_file_types(add_file, remove_file):
    """Only file types that appear in moz.build source lists are added or
    removed. Anything else, a Rust source or a build script for instance, is
    not tracked in a moz.build file, so there is nothing to update and the
    vendor must not abort over it."""
    vm = VendorManifest.__new__(VendorManifest)
    vm.log = mock.Mock()
    vm.logInfo = mock.Mock()
    vm.repository = mock.Mock()

    changed = {
        "D": [
            "third_party/foo/components/fxa-client/build.rs",
            "third_party/foo/components/fxa-client/src/fxa_client.udl",
            "third_party/foo/src/gone.cpp",
            "third_party/foo/src/gone.h",
        ],
        "A": [
            "third_party/foo/src/new.rs",
            "third_party/foo/uniffi.toml",
            "third_party/foo/src/new.c",
        ],
    }
    vm.repository.get_changed_files.side_effect = lambda diff_filter, mode: changed[
        diff_filter
    ]

    vm.update_moz_build("third_party/foo", "third_party/foo", False)

    assert [call.args[0] for call in add_file.call_args_list] == [
        "third_party/foo/src/new.c"
    ]
    assert [call.args[0] for call in remove_file.call_args_list] == [
        "third_party/foo/src/gone.cpp",
        "third_party/foo/src/gone.h",
    ]


@pytest.mark.parametrize(
    "exception,expectation",
    [
        (MozBuildFileNotListedException("unlisted"), does_not_raise()),
        (MozBuildRewriteException("unparseable"), pytest.raises(MozBuildUpdateError)),
    ],
)
@mock.patch(
    "mozbuild.vendor.vendor_manifest.moz_build_mentions_file", new=lambda *args: True
)
@mock.patch("mozbuild.vendor.vendor_manifest.remove_file_from_moz_build_file")
def test_update_moz_build_removed_file_not_listed(remove_file, exception, expectation):
    """A removed file that no moz.build mentions needs no moz.build change, so
    the vendor must not abort over it. Any other failure to remove still
    aborts."""
    vm = VendorManifest.__new__(VendorManifest)
    vm.log = mock.Mock()
    vm.logInfo = mock.Mock()
    vm.repository = mock.Mock()
    vm.repository.get_changed_files.side_effect = lambda diff_filter, mode: (
        ["third_party/foo/src/gone.h"] if diff_filter == "D" else []
    )
    remove_file.side_effect = exception

    with expectation:
        vm.update_moz_build("third_party/foo", "third_party/foo", False)


@pytest.mark.parametrize(
    "mozbuilds_before,removed,added,mozbuilds_after,reported",
    [
        pytest.param(
            {
                "moz.build": (
                    "SOURCES += [\n"
                    '    "src/arm/32/first.S",\n'
                    '    "src/arm/64/second.S",\n'
                    "]\n"
                )
            },
            ["src/arm/moved.c"],
            ["src/arm/64/moved.c"],
            {
                "moz.build": (
                    "SOURCES += [\n"
                    '    "src/arm/32/first.S",\n'
                    '    "src/arm/64/moved.c",\n'
                    '    "src/arm/64/second.S",\n'
                    "]\n"
                )
            },
            True,
            id="unlisted-file-moved",
        ),
        pytest.param(
            {
                "moz.build": 'SOURCES += [\n    "src/first.c",\n]\n',
                "src/arm/64/moz.build": 'SOURCES += [\n    "second.S",\n]\n',
            },
            ["src/old/moved.c"],
            ["src/arm/64/moved.c"],
            {
                "moz.build": 'SOURCES += [\n    "src/first.c",\n]\n',
                "src/arm/64/moz.build": (
                    'SOURCES += [\n    "moved.c",\n    "second.S",\n]\n'
                ),
            },
            True,
            id="unlisted-file-moved-to-another-moz-build",
        ),
        pytest.param(
            {"moz.build": 'SOURCES += [\n    "src/kept.c",\n]\n'},
            ["src/gone.c"],
            [],
            {"moz.build": 'SOURCES += [\n    "src/kept.c",\n]\n'},
            False,
            id="unlisted-file-removed",
        ),
        pytest.param(
            {"moz.build": 'SOURCES += [\n    "lib/other.c",\n    "src/old.c",\n]\n'},
            ["src/old.c"],
            ["src/new.c"],
            {"moz.build": 'SOURCES += [\n    "lib/other.c",\n    "src/new.c",\n]\n'},
            False,
            id="only-listed-file-in-its-directory-renamed",
        ),
        pytest.param(
            {
                "moz.build": (
                    'if CONFIG["X"]:\n'
                    "    SOURCES += [\n"
                    '        "x86/bar_avx2.asm",\n'
                    '        "x86/foo_avx2.asm",\n'
                    "    ]\n"
                    "SOURCES += [\n"
                    '    "x86/baz_sse.asm",\n'
                    '    "x86/foo_sse.asm",\n'
                    "]\n"
                )
            },
            ["x86/foo_avx2.asm"],
            ["x86/foo_avx2_v2.asm"],
            {
                "moz.build": (
                    'if CONFIG["X"]:\n'
                    "    SOURCES += [\n"
                    '        "x86/bar_avx2.asm",\n'
                    '        "x86/foo_avx2_v2.asm",\n'
                    "    ]\n"
                    "SOURCES += [\n"
                    '    "x86/baz_sse.asm",\n'
                    '    "x86/foo_sse.asm",\n'
                    "]\n"
                )
            },
            False,
            id="renamed-file-stays-in-its-list",
        ),
    ],
)
def test_update_moz_build_moved_files(
    tmp_path, monkeypatch, mozbuilds_before, removed, added, mozbuilds_after, reported
):
    """Upstream moving or renaming a file shows up as one removal and one
    addition. When the old path was listed, the new path must take its place in
    the same list. When it was not, the new path is still added, wherever it
    goes, but reported for review, which makes the vendor exit with an error
    once every edit is done. A removed file that no moz.build lists needs no
    change."""
    (tmp_path / ".arcconfig").touch()
    library = tmp_path / "third_party" / "foo"
    for path, contents in mozbuilds_before.items():
        (library / path).parent.mkdir(parents=True, exist_ok=True)
        (library / path).write_text(contents)
    monkeypatch.chdir(tmp_path)

    vm = VendorManifest.__new__(VendorManifest)
    vm.log = mock.Mock()
    vm.logInfo = mock.Mock()
    vm.repository = mock.Mock()
    changed = {
        "D": [f"third_party/foo/{f}" for f in removed],
        "A": [f"third_party/foo/{f}" for f in added],
    }
    vm.repository.get_changed_files.side_effect = lambda diff_filter, mode: changed[
        diff_filter
    ]

    with pytest.raises(MozBuildUpdateError) if reported else does_not_raise():
        vm.update_moz_build("third_party/foo", "third_party/foo", False)

    assert {
        path: (library / path).read_text() for path in mozbuilds_before
    } == mozbuilds_after
    errors = [c.args[2] for c in vm.log.call_args_list if c.args[0] == logging.ERROR]
    if reported:
        assert {
            "f": f"third_party/foo/{added[0]}",
            "removed": f"third_party/foo/{removed[0]}",
        } in errors
    else:
        assert errors == []


@pytest.mark.parametrize(
    "removed",
    [
        pytest.param("include/compat/msvc/stdatomic.h", id="same-name-elsewhere"),
        pytest.param("src/a.c", id="name-inside-another-name"),
    ],
)
def test_update_moz_build_unlisted_file_with_similar_name_removed(
    tmp_path, monkeypatch, removed
):
    """A removed file is unlisted even when another listed file has the same
    name or a name that contains it, so the vendor must neither edit moz.build
    nor exit with an error."""
    (tmp_path / ".arcconfig").touch()
    mozbuild = tmp_path / "media" / "libfoo" / "moz.build"
    mozbuild.parent.mkdir(parents=True)
    contents = (
        "SOURCES += [\n"
        "    '../../third_party/foo/src/data.c',\n"
        "]\n"
        "if CONFIG['CC_TYPE'] == 'gcc':\n"
        "    EXPORTS.foo += ['../../third_party/foo/include/compat/gcc/stdatomic.h']\n"
    )
    mozbuild.write_text(contents)
    monkeypatch.chdir(tmp_path)

    vm = VendorManifest.__new__(VendorManifest)
    vm.log = mock.Mock()
    vm.logInfo = mock.Mock()
    vm.repository = mock.Mock()
    vm.repository.get_changed_files.side_effect = lambda diff_filter, mode: (
        [f"third_party/foo/{removed}"] if diff_filter == "D" else []
    )

    vm.update_moz_build("third_party/foo", "media/libfoo", False)

    assert mozbuild.read_text() == contents
    assert [c for c in vm.log.call_args_list if c.args[0] == logging.ERROR] == []


@pytest.mark.skipif(shutil.which("git") is None, reason="requires git")
@mock.patch(
    "mozbuild.vendor.vendor_manifest.moz_build_mentions_file", new=lambda *args: True
)
@mock.patch("mozbuild.vendor.vendor_manifest.remove_file_from_moz_build_file")
@mock.patch("mozbuild.vendor.vendor_manifest.add_file_to_moz_build_file")
def test_update_moz_build_finds_registered_git_changes(add_file, remove_file, tmp_path):
    """On Git, registering the vendored files with version control stages
    them, so the added, removed and moved sources must still be found once
    they are only in the index."""
    src = tmp_path / "third_party" / "foo" / "src"
    (src / "arm").mkdir(parents=True)
    (src / "gone.c").write_text("int gone(void);\n")
    (src / "arm" / "moved.c").write_text("int moved(void);\n")
    _git(tmp_path, "init", "--quiet")
    _git(tmp_path, "add", ".")
    _git(tmp_path, "commit", "--quiet", "-m", "Initial commit")

    (src / "gone.c").unlink()
    (src / "arm" / "64").mkdir()
    (src / "arm" / "moved.c").rename(src / "arm" / "64" / "moved.c")
    (src / "new.c").write_text("int new_function(void);\n")

    vm = VendorManifest.__new__(VendorManifest)
    vm.log = mock.Mock()
    vm.logInfo = mock.Mock()
    vm.repository = get_repository_object(str(tmp_path))
    vm.repository.add_remove_files("third_party/foo")

    vm.update_moz_build("third_party/foo", "third_party/foo", False)

    assert sorted(call.args[0] for call in add_file.call_args_list) == [
        "third_party/foo/src/arm/64/moved.c",
        "third_party/foo/src/new.c",
    ]
    assert sorted(call.args[0] for call in remove_file.call_args_list) == [
        "third_party/foo/src/arm/moved.c",
        "third_party/foo/src/gone.c",
    ]


def test_update_yaml_asserts_when_a_field_is_missing(tmp_path):
    """update_yaml fails loudly (rather than silently leaving a stale field) if
    a release/revision line it expects to rewrite is absent (bug 2056510)."""
    moz_yaml = tmp_path / "moz.yaml"
    moz_yaml.write_text("origin:\n  revision: v1.3.0\n")  # no release line

    vm = VendorManifest.__new__(VendorManifest)
    vm.yaml_file = str(moz_yaml)
    with pytest.raises(AssertionError):
        vm.update_yaml("v9.9.9", "2026-01-01T00:00:00Z")


def _git(cwd, *args, date=None):
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="Test",
        GIT_AUTHOR_EMAIL="test@example.com",
        GIT_COMMITTER_NAME="Test",
        GIT_COMMITTER_EMAIL="test@example.com",
    )
    if date:
        env["GIT_AUTHOR_DATE"] = env["GIT_COMMITTER_DATE"] = date
    subprocess.run(
        ["git", "-c", "commit.gpgSign=false", "-c", "tag.gpgSign=false", *args],
        cwd=cwd,
        env=env,
        check=True,
        capture_output=True,
    )


@pytest.fixture
def tag_upstream(tmp_path):
    upstream = tmp_path / "upstream"
    upstream.mkdir()
    _git(upstream, "init", "--quiet")
    # Fetching with --filter from a local repo needs the server side to allow it.
    _git(upstream, "config", "uploadpack.allowFilter", "true")
    (upstream / "file.txt").write_text("one\n")
    _git(upstream, "add", "file.txt")
    _git(upstream, "commit", "--quiet", "-m", "one", date="2020-01-01T00:00:00+0100")
    return upstream


def _host(upstream, **vendoring):
    from mozbuild.vendor.host_base import BaseHost

    return BaseHost({
        "origin": {"name": "testlib"},
        "vendoring": {"url": upstream.as_uri(), **vendoring},
    })


@pytest.mark.skipif(shutil.which("git") is None, reason="requires git")
def test_upstream_tag_latest_by_creation_date(tag_upstream):
    # Highest version number, but created first.
    _git(tag_upstream, "tag", "v10.0")
    (tag_upstream / "file.txt").write_text("two\n")
    _git(
        tag_upstream, "commit", "--quiet", "-am", "two", date="2021-01-01T00:00:00+0100"
    )
    _git(
        tag_upstream, "tag", "-a", "v2.0", "-m", "v2.0", date="2022-01-01T00:00:00+0100"
    )

    host = _host(tag_upstream)
    assert host.upstream_tag(None) == ("v2.0", "2021-01-01T00:00:00+01:00")
    assert host.upstream_tag("HEAD") == ("v2.0", "2021-01-01T00:00:00+01:00")
    assert host.upstream_tag("v10.0") == ("v10.0", "2020-01-01T00:00:00+01:00")
    with pytest.raises(TagNotFound, match="Requested tag v3.0 not found"):
        host.upstream_tag("v3.0")


@pytest.mark.skipif(shutil.which("git") is None, reason="requires git")
@pytest.mark.parametrize("tolerate_fsck_errors", [False, True])
def test_upstream_tag_without_tags(tag_upstream, tolerate_fsck_errors):
    host = _host(tag_upstream, **{"tolerate-git-fsck-errors": tolerate_fsck_errors})
    with pytest.raises(TagNotFound, match="No tags found"):
        host.upstream_tag(None)


@pytest.fixture
def flaky_archive_server():
    """Serves the upstream archive of one revision, failing the first request
    with a 503. Any other path gets a 404.

    Yields the upstream URL, the revision, and the list of request paths it
    received."""
    revision = "0123abcd"
    archive_path = f"/testlib/+archive/{revision}.tar.gz"
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode="w:gz") as tar:
        for name in ("README", "src/lib.c"):
            data = f"{name}\n".encode()
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    body = archive.getvalue()
    request_paths = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            request_paths.append(self.path)
            if self.path != archive_path:
                self.send_error(404)
                return
            if len(request_paths) == 1:
                self.send_error(503)
                return
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/testlib", revision, request_paths
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def test_fetch_and_unpack_retries_server_errors(tmp_path, flaky_archive_server):
    url, revision, request_paths = flaky_archive_server
    vendor_dir = tmp_path / "vendor"

    vm = VendorManifest.__new__(VendorManifest)
    vm.logInfo = mock.Mock()
    vm.manifest = {
        "origin": {"name": "testlib"},
        "vendoring": {"url": url, "vendor-directory": str(vendor_dir)},
    }
    vm.source_host = GoogleSourceHost(vm.manifest)
    vm.stages = get_stages(vm.manifest)
    vm.yaml_file = str(tmp_path / "moz.yaml")

    vm.fetch_and_unpack(revision)

    assert request_paths == [f"/testlib/+archive/{revision}.tar.gz"] * 2
    assert (vendor_dir / "README").read_text() == "README\n"
    assert (vendor_dir / "src" / "lib.c").read_text() == "src/lib.c\n"


def _stage_manifest(stages, **vendoring):
    return {
        "origin": {"name": "testlib", "revision": "old"},
        "vendoring": dict(
            {"url": "https://example.com/testlib", "vendor-directory": "lib"},
            stages=stages,
            **vendoring,
        ),
    }


def _patch(path, old, new):
    return f"--- a/{path}\n+++ b/{path}\n@@ -1 +1 @@\n-{old}\n+{new}\n"


@pytest.fixture
def stage_repo(tmp_path, monkeypatch):
    """A git repository with a library in lib/, and an upstream tarball for it."""
    import tarfile

    from mozversioncontrol import get_repository_object

    for var in ["AUTHOR", "COMMITTER"]:
        monkeypatch.setenv(f"GIT_{var}_NAME", "Test")
        monkeypatch.setenv(f"GIT_{var}_EMAIL", "test@example.com")
    repo = tmp_path / "repo"
    lib = repo / "lib"
    lib.mkdir(parents=True)
    (lib / "moz.yaml").write_text(
        "origin:\n  release: old (2020-01-01).\n  revision: old\n"
    )
    (lib / "a.txt").write_text("old\n")
    (lib / "first.patch").write_text(_patch("a.txt", "one", "two"))
    (lib / "second.patch").write_text(_patch("a.txt", "two", "three"))
    _git(repo, "init", "--quiet")
    _git(repo, "add", ".")
    _git(repo, "commit", "--quiet", "-m", "base")

    upstream = tmp_path / "upstream" / "testlib-1.0"
    upstream.mkdir(parents=True)
    (upstream / "a.txt").write_text("one\n")
    (upstream / "b.txt").write_text("new\n")
    tarball = tmp_path / "upstream.tar.gz"
    with tarfile.open(tarball, "w:gz") as tar:
        tar.add(upstream, arcname="testlib-1.0")

    monkeypatch.chdir(repo)
    vm = VendorManifest.__new__(VendorManifest)
    vm.repository = get_repository_object(str(repo))
    vm.messages = []
    vm.log = lambda level, action, params, fmt: vm.messages.append(fmt.format(**params))
    vm.run_process = _fake_manifest().run_process

    host = mock.Mock()
    host.upstream_commit.return_value = ("new", "2026-01-01")
    host.upstream_snapshot.return_value = tarball.as_uri()
    vm.get_source_host = lambda: host
    return vm, repo


def _vendor(vm, manifest, stages, commit=False):
    vm.vendor(
        mock.Mock(),  # command_context
        "lib/moz.yaml",
        manifest,
        "HEAD",
        False,  # ignore_modified
        False,  # check_for_update
        False,  # force
        False,  # add_to_exports
        stages,
        commit,
        False,  # new_files_only
    )


def _git_log(repo):
    return subprocess.run(
        ["git", "log", "--format=%s"],
        cwd=repo,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()


@pytest.mark.skipif(
    shutil.which("git") is None or shutil.which("patch") is None,
    reason="requires git and patch(1)",
)
def test_stage_all_commits_each_stage(stage_repo):
    vm, repo = stage_repo
    manifest = _stage_manifest(
        [
            {
                "name": "fetch",
                "actions": [
                    {"action": "fetch"},
                    {"action": "apply-patches", "patches": ["first.patch"]},
                ],
            },
            # Changes nothing, so isn't committed
            {
                "name": "tidy",
                "actions": [{"action": "delete-path", "path": "not-there"}],
            },
            {"name": "patches", "patches": ["second.patch"]},
        ],
        **{"skip-steps": ["update-moz-build"]},
    )

    _vendor(vm, manifest, [0, 1, 2], commit=True)

    assert _git_log(repo) == [
        "Apply mozilla patches for testlib",
        "Update testlib to new",
        "base",
    ]
    assert vm.repository.working_directory_clean(untracked=True)
    assert (repo / "lib" / "a.txt").read_text() == "three\n"
    # The patches are kept through the fetch
    assert (repo / "lib" / "first.patch").exists()

    def at(rev, path):
        return subprocess.run(
            ["git", "show", f"{rev}:{path}"],
            cwd=repo,
            capture_output=True,
            text=True,
            check=True,
        ).stdout

    # The first stage, which records the new revision, has the first patch applied
    # and upstream's new file
    assert at("HEAD~1", "lib/a.txt") == "two\n"
    assert at("HEAD~1", "lib/b.txt") == "new\n"
    assert "  revision: new\n" in at("HEAD~1", "lib/moz.yaml")
    assert "Stage 2/3 (tidy) changed nothing, so there is nothing to commit." in (
        vm.messages
    )
    assert "Stage 3/3 (patches): Apply mozilla patches for testlib" in vm.messages


@pytest.mark.skipif(
    shutil.which("git") is None or shutil.which("patch") is None,
    reason="requires git and patch(1)",
)
def test_one_stage_at_a_time(stage_repo):
    vm, repo = stage_repo
    manifest = _stage_manifest(
        [
            {"name": "fetch"},
            {"name": "patches", "patches": ["first.patch", "second.patch"]},
            {
                "name": "stamp",
                "actions": [
                    {
                        "action": "replace-in-file",
                        "file": "a.txt",
                        "pattern": "three",
                        "with": "three at {revision}",
                    }
                ],
            },
        ],
        **{"skip-steps": ["update-moz-build"]},
    )

    _vendor(vm, manifest, [0])
    assert (repo / "lib" / "a.txt").read_text() == "one\n"
    # A later stage builds on the working directory, without a commit, and uses
    # the revision the first stage recorded rather than looking upstream again
    vm.get_source_host = None
    _vendor(vm, manifest, [1])
    _vendor(vm, manifest, [2])

    assert (repo / "lib" / "a.txt").read_text() == "three at new\n"
    assert _git_log(repo) == ["base"]


@pytest.mark.skipif(
    shutil.which("git") is None or shutil.which("patch") is None,
    reason="requires git and patch(1)",
)
def test_patch_failure_names_the_stage(stage_repo):
    vm, repo = stage_repo
    manifest = _stage_manifest(
        [{"name": "fetch"}, {"name": "patches", "patches": ["second.patch"]}],
        **{"skip-steps": ["update-moz-build"]},
    )

    with pytest.raises(Exception):
        _vendor(vm, manifest, [0, 1], commit=True)

    assert any(
        m.startswith("Stage 2/2 (patches): Could not apply") for m in vm.messages
    ), vm.messages
    assert "Stage 2/2 (patches) failed." in vm.messages
    assert _git_log(repo) == ["Update testlib to new", "base"]


@pytest.mark.skipif(shutil.which("git") is None, reason="requires git")
def test_moz_build_error_still_records_the_revision(stage_repo):
    """A first stage that can't edit a moz.build file still exits with an error,
    but records the revision it brought in first."""
    vm, repo = stage_repo
    manifest = _stage_manifest([{"name": "fetch"}])

    with mock.patch.object(
        VendorManifest, "update_moz_build", side_effect=MozBuildUpdateError()
    ):
        with pytest.raises(MozBuildUpdateError):
            _vendor(vm, manifest, [0])

    assert "  revision: new\n" in (repo / "lib" / "moz.yaml").read_text()


@pytest.mark.skipif(shutil.which("git") is None, reason="requires git")
def test_stage_registers_its_moz_build_edits(stage_repo):
    """A stage's moz.build edits are registered with version control like its other
    changes, so a later stage doesn't stage them half-way through its own."""
    vm, repo = stage_repo
    manifest = _stage_manifest([{"name": "fetch"}])

    def edit_moz_build(*args):
        (repo / "lib" / "moz.build").write_text("SOURCES += []\n")

    with mock.patch.object(
        VendorManifest, "update_moz_build", side_effect=edit_moz_build
    ):
        _vendor(vm, manifest, [0])

    def diff(*args):
        return subprocess.run(
            ["git", "diff", "--name-only", *args],
            cwd=repo,
            capture_output=True,
            text=True,
            check=True,
        ).stdout.split()

    assert diff() == []
    assert "lib/moz.build" in diff("--cached")


@pytest.mark.skipif(
    shutil.which("git") is None or shutil.which("patch") is None,
    reason="requires git and patch(1)",
)
@pytest.mark.parametrize(
    "one_stage_at_a_time", [False, True], ids=["stage-all", "one-stage-at-a-time"]
)
@pytest.mark.parametrize(
    "patches,still_gone",
    [
        pytest.param(["extra.patch"], False, id="put-back-by-a-later-stage"),
        pytest.param(["first.patch"], True, id="still-gone-after-the-last-stage"),
    ],
)
def test_file_removed_by_an_earlier_stage(
    stage_repo, one_stage_at_a_time, patches, still_gone
):
    """The fetch removes a source that only a local patch adds, listed in a file the
    moz.build file includes, where mach vendor can't remove it. That is an error
    only if no later stage puts the file back, and then only at the last stage."""
    vm, repo = stage_repo
    lib = repo / "lib"
    sources = "lib_sources = [\n    'src/extra.c',\n]\n"
    (repo / ".arcconfig").touch()
    (lib / "moz.build").write_text(
        'include("sources.mozbuild")\n\nUNIFIED_SOURCES += lib_sources\n'
    )
    (lib / "sources.mozbuild").write_text(sources)
    (lib / "src").mkdir()
    (lib / "src" / "extra.c").write_text("int extra;\n")
    (lib / "extra.patch").write_text(
        "--- /dev/null\n+++ b/src/extra.c\n@@ -0,0 +1 @@\n+int extra;\n"
    )
    _git(repo, "add", ".")
    _git(repo, "commit", "--quiet", "-m", "extra.c")
    manifest = _stage_manifest(
        [{"name": "fetch"}, {"name": "patches", "patches": patches}],
        keep=["sources.mozbuild"],
    )
    not_removed = "Could not remove lib/src/extra.c from the appropriate moz.build file"

    if one_stage_at_a_time:
        _vendor(vm, manifest, [0])
        vm.get_source_host = None
        stages, commit = [1], False
    else:
        stages, commit = [0, 1], True
    with pytest.raises(MozBuildUpdateError) if still_gone else does_not_raise():
        _vendor(vm, manifest, stages, commit)

    assert any(m.startswith(not_removed + " yet") for m in vm.messages)
    assert (not_removed in vm.messages) == still_gone
    assert ("Stage 2/2 (patches) failed." in vm.messages) == still_gone
    assert (lib / "src" / "extra.c").exists() != still_gone
    assert (lib / "sources.mozbuild").read_text() == sources


@pytest.mark.skipif(shutil.which("git") is None, reason="requires git")
def test_file_deleted_before_the_run_is_left_alone(stage_repo):
    """Only the earlier stages' removals are checked again at the last stage, so a
    file deleted before vendoring a library with a single stage stays listed."""
    vm, repo = stage_repo
    other = repo / "other"
    other.mkdir()
    moz_build = "SOURCES += [\n    'old.c',\n]\n"
    (other / "moz.build").write_text(moz_build)
    (other / "old.c").write_text("int old;\n")
    (repo / ".arcconfig").touch()
    _git(repo, "add", ".")
    _git(repo, "commit", "--quiet", "-m", "other")
    _git(repo, "rm", "--quiet", "other/old.c")

    _vendor(vm, _stage_manifest([{"name": "fetch"}]), [0])

    assert (other / "moz.build").read_text() == moz_build


@pytest.mark.parametrize(
    "moz_build,other_files,listed",
    [
        pytest.param(
            'include("sources.mozbuild")\n\nUNIFIED_SOURCES += lib_sources\n',
            {"sources.mozbuild": "lib_sources = [\n    'src/a.c',\n]\n"},
            "lib/sources.mozbuild",
            id="listed-in-an-included-file",
        ),
        pytest.param(
            'include("sources.mozbuild")\n\nUNIFIED_SOURCES += lib_sources\n',
            {
                "sources.mozbuild": 'include("more.mozbuild")\nlib_sources = more\n',
                "more.mozbuild": 'more = [\n    "src/a.c",  # the alloc functions\n]\n',
            },
            "lib/more.mozbuild",
            id="listed-in-a-file-an-included-file-includes",
        ),
        pytest.param(
            "UNIFIED_SOURCES += lib_sources\n",
            {"sources.mozbuild": "lib_sources = [\n    'src/a.c',\n]\n"},
            None,
            id="file-beside-it-not-included",
        ),
        pytest.param(
            'include("sources.mozbuild")\n\nUNIFIED_SOURCES += lib_sources\n',
            {
                "sources.mozbuild": (
                    "lib_sources = []\n"
                    "# 'src/a.c',\n"
                    'SOURCES["src/a.c"].flags += ["-O2"]\n'
                    'EXCLUDED = ["src/a.c"]\n'
                )
            },
            None,
            id="mentioned-but-not-listed",
        ),
    ],
)
def test_add_file_listed_in_an_included_mozbuild_file(
    tmp_path, monkeypatch, moz_build, other_files, listed
):
    """A file a moz.build file lists in a file it includes is already listed, so adding
    it changes nothing and says so. A file only mentioned (in a comment, by SOURCES
    flags, in a one-line list), or listed in a file the moz.build doesn't include, still
    can't be added."""
    (tmp_path / ".arcconfig").touch()
    lib = tmp_path / "lib"
    (lib / "src").mkdir(parents=True)
    (lib / "moz.build").write_text(moz_build)
    for name, contents in other_files.items():
        (lib / name).write_text(contents)
    monkeypatch.chdir(tmp_path)

    if listed:
        with pytest.raises(MozBuildFileAlreadyListedException, match=listed):
            add_file_to_moz_build_file("lib/src/a.c")
    else:
        with pytest.raises(MozBuildRewriteException) as error:
            add_file_to_moz_build_file("lib/src/a.c")
        assert not isinstance(error.value, MozBuildFileAlreadyListedException)

    assert (lib / "moz.build").read_text() == moz_build
    for name, contents in other_files.items():
        assert (lib / name).read_text() == contents


@pytest.mark.parametrize(
    "moz_build,other_files,mentioned",
    [
        pytest.param(
            'include("sources.mozbuild")\n\nUNIFIED_SOURCES += lib_sources\n',
            {"sources.mozbuild": "lib_sources = [\n    'src/a.c',\n]\n"},
            True,
            id="listed-in-an-included-file",
        ),
        pytest.param(
            'include("sources.mozbuild")\n\nUNIFIED_SOURCES += lib_sources\n',
            {
                "sources.mozbuild": 'include("more.mozbuild")\nlib_sources = more\n',
                "more.mozbuild": 'more = [\n    "src/a.c",\n]\n',
            },
            True,
            id="listed-in-a-file-an-included-file-includes",
        ),
        pytest.param(
            "UNIFIED_SOURCES += lib_sources\n",
            {"sources.mozbuild": "lib_sources = [\n    'src/a.c',\n]\n"},
            False,
            id="file-beside-it-not-included",
        ),
        pytest.param(
            'include("sources.mozbuild")\n\nUNIFIED_SOURCES += lib_sources\n',
            {"sources.mozbuild": "lib_sources = []\n# 'src/a.c',\n"},
            False,
            id="only-in-a-comment",
        ),
    ],
)
def test_remove_file_listed_in_an_included_mozbuild_file(
    tmp_path, monkeypatch, moz_build, other_files, mentioned
):
    """A file a moz.build file lists in a file it includes can't be removed there, so
    removing it must fail rather than leave the entry behind. A file only in a comment,
    or in a file the moz.build doesn't include, isn't listed, so there is nothing to
    remove."""
    (tmp_path / ".arcconfig").touch()
    lib = tmp_path / "lib"
    (lib / "src").mkdir(parents=True)
    (lib / "moz.build").write_text(moz_build)
    for name, contents in other_files.items():
        (lib / name).write_text(contents)
    monkeypatch.chdir(tmp_path)

    assert moz_build_mentions_file("lib/src/a.c") == mentioned
    if mentioned:
        with pytest.raises(MozBuildRewriteException, match="Could not remove") as error:
            remove_file_from_moz_build_file("lib/src/a.c")
        assert not isinstance(error.value, MozBuildFileNotListedException)
    else:
        with pytest.raises(MozBuildFileNotListedException):
            remove_file_from_moz_build_file("lib/src/a.c")

    assert (lib / "moz.build").read_text() == moz_build
    for name, contents in other_files.items():
        assert (lib / name).read_text() == contents


@pytest.mark.skipif(shutil.which("git") is None, reason="requires git")
def test_moz_build_error_names_the_stage(stage_repo):
    vm, repo = stage_repo
    manifest = _stage_manifest([
        {"name": "fetch"},
        {"name": "regen", "actions": [{"action": "delete-path", "path": "a.txt"}]},
    ])

    with mock.patch.object(
        VendorManifest, "update_moz_build", side_effect=[None, MozBuildUpdateError()]
    ):
        with pytest.raises(MozBuildUpdateError):
            _vendor(vm, manifest, [0, 1])

    assert "Stage 2/2 (regen) failed." in vm.messages


@mock.patch(
    "mozbuild.vendor.vendor_manifest.moz_build_mentions_file", new=lambda *args: True
)
@mock.patch("mozbuild.vendor.vendor_manifest.remove_file_from_moz_build_file")
@mock.patch("mozbuild.vendor.vendor_manifest.add_file_to_moz_build_file")
def test_update_moz_build_sees_only_its_stage(add_file, remove_file, tmp_path):
    """Changes from earlier stages are still in the working directory, but they
    already updated the moz.build files."""
    vm = VendorManifest.__new__(VendorManifest)
    vm.log = mock.Mock()
    vm.logInfo = mock.Mock()
    vm.repository = mock.Mock()
    lib = tmp_path / "lib"
    lib.mkdir()
    for f in ["earlier.c", "restored.c", "now.c"]:
        (lib / f).write_text("")
    earlier, restored, now = (
        str(lib / f) for f in ["earlier.c", "restored.c", "now.c"]
    )
    dropped, gone, removed_earlier = (
        str(lib / f) for f in ["dropped.c", "gone.c", "removed-earlier.c"]
    )

    # Before this stage: earlier stages added earlier.c and dropped.c, and removed
    # restored.c and removed-earlier.c
    before = ({earlier, dropped}, {restored, removed_earlier})
    # This stage removed dropped.c and gone.c, restored restored.c, and added now.c
    changed = {"A": [earlier, now], "D": [removed_earlier, gone]}
    vm.repository.get_changed_files.side_effect = lambda diff_filter, mode: changed[
        diff_filter
    ]

    vm.update_moz_build(str(lib), str(lib), False, before)

    assert sorted(c.args[0] for c in add_file.call_args_list) == [now, restored]
    assert sorted(c.args[0] for c in remove_file.call_args_list) == [dropped, gone]


if __name__ == "__main__":
    main()
