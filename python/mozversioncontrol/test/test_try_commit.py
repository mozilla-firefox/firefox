# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this,
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import subprocess

import mozunit
import pytest

from mozversioncontrol import get_repository_object
from mozversioncontrol.errors import MissingVCSExtension


def test_try_commit(repo):
    commit_message = "try commit message"
    vcs = get_repository_object(repo.dir)
    initial_head_ref = vcs.head_ref

    # Create a non-empty commit.
    try:
        with vcs.try_commit(commit_message, {"try_task_config.json": "{}"}) as head:
            if vcs.name != "src":
                assert vcs.get_changed_files(rev=head) == ["try_task_config.json"]
    except MissingVCSExtension:
        pytest.xfail("Requires the Mercurial evolve extension.")

    assert vcs.head_ref == initial_head_ref, (
        "We should have reverted to previous head after try_commit"
    )

    # Create an empty commit.
    with vcs.try_commit(commit_message) as head:
        assert vcs.get_changed_files(rev=head) == []

    assert vcs.head_ref == initial_head_ref, (
        "We should have reverted to previous head after try_commit"
    )


@pytest.mark.parametrize("repo", ["jj"], indirect=True)
@pytest.mark.parametrize("bookmarked", [False, True])
@pytest.mark.parametrize("empty", [False, True])
@pytest.mark.parametrize("described", [False, True])
def test_jj_try_commit_preserves_working_commit(repo, bookmarked, empty, described):
    vcs = get_repository_object(repo.dir)
    (repo.dir / "bar").write_text("first patch")
    vcs._run("commit", "--message", "first patch")

    if not empty:
        (repo.dir / "working-patch").write_text("working patch")
    vcs._run("describe", "--message", "working patch" if described else "")
    if bookmarked:
        vcs._run("bookmark", "create", "working-patch", "--revision", "@")

    original_head = vcs._resolve_to_commit("@")
    expected_head = (
        original_head
        if not empty or described or bookmarked
        else vcs._resolve_to_commit("@-")
    )
    assert vcs.head_rev == expected_head

    with vcs.try_commit("try config", {"try_task_config.json": "{}"}) as head:
        assert vcs._resolve_to_commit(f"{head}-") == expected_head
        nodes = vcs.get_commits(head)
        assert len(nodes) == (2 if empty else 3)
        if not empty:
            assert original_head in nodes
            assert (repo.dir / "working-patch").read_text() == "working patch"
        if bookmarked:
            assert vcs._resolve_to_commit("working-patch") == original_head

    if expected_head == original_head:
        assert vcs._resolve_to_commit("@") == original_head
    else:
        assert vcs._resolve_to_commit("@-") == expected_head
        assert vcs.get_changed_files(rev="@") == []
    if bookmarked:
        assert vcs._resolve_to_commit("working-patch") == original_head


@pytest.mark.parametrize("repo", ["jj"], indirect=True)
def test_jj_try_commit_keeps_concurrent_operations(repo):
    vcs = get_repository_object(repo.dir)
    with vcs.try_commit("try config", {"try_task_config.json": "{}"}):
        vcs._run_read_only("bookmark", "create", "concurrent", "--revision", "root()")

    assert vcs._resolve_to_commit("concurrent") == vcs._resolve_to_commit("root()")


@pytest.mark.parametrize("repo", ["jj"], indirect=True)
def test_jj_try_commit_merge_parents(repo):
    vcs = get_repository_object(repo.dir)
    (repo.dir / "bar").write_text("first patch")
    vcs._run("commit", "--message", "first patch")
    vcs._run("bookmark", "create", "first", "--revision", "@-")
    vcs._run("new", "first-")
    (repo.dir / "baz").write_text("second patch")
    vcs._run("commit", "--message", "second patch")
    vcs._run("new", "first", "@-")
    parents = vcs._run_read_only(
        "log", "--no-graph", "--revisions", "@-", "--template", 'commit_id ++ "\n"'
    )

    with vcs.try_commit("try config", {"try_task_config.json": "{}"}):
        pass

    assert (
        vcs._run_read_only(
            "log", "--no-graph", "--revisions", "@-", "--template", 'commit_id ++ "\n"'
        )
        == parents
    )
    assert vcs.get_changed_files(rev="@") == []


@pytest.mark.parametrize("repo", ["jj"], indirect=True)
def test_jj_try_commit_divergent_parent(repo):
    vcs = get_repository_object(repo.dir)
    (repo.dir / "bar").write_text("first patch")
    vcs._run("commit", "--message", "first patch")
    op = vcs._run_read_only(
        "operation", "log", "--limit=1", "--no-graph", "--template", "id"
    )
    vcs._run("describe", "--message", "first patch, described", "@-")
    vcs._run_read_only(
        "--at-op", op, "describe", "--message", "first patch, divergent", "@-"
    )
    first = vcs._resolve_to_commit("@-")

    with vcs.try_commit("try config", {"try_task_config.json": "{}"}):
        pass

    assert vcs._resolve_to_commit("@-") == first
    assert vcs.get_changed_files(rev="@") == []


@pytest.mark.parametrize("repo", ["jj"], indirect=True)
def test_jj_try_commit_immutable_original(repo):
    vcs = get_repository_object(repo.dir)
    (repo.dir / "bar").write_text("working patch")
    vcs._run("describe", "--message", "working patch")
    original = vcs._resolve_to_commit("@")

    with vcs.try_commit("try config", {"try_task_config.json": "{}"}):
        vcs._run_read_only(
            "config",
            "set",
            "--repo",
            'revset-aliases."immutable_heads()"',
            f'"{original}"',
        )

    assert vcs._resolve_to_commit("@-") == original
    assert vcs.get_changed_files(rev="@") == []


@pytest.mark.parametrize("repo", ["jj"], indirect=True)
def test_jj_try_commit_head_lookup_failure(repo, monkeypatch):
    vcs = get_repository_object(repo.dir)
    head_rev = vcs.head_rev
    resolve_to_change = vcs._resolve_to_change
    calls = []

    def fail_head_lookup(*args, **kwargs):
        calls.append(args)
        if len(calls) == 2:
            raise subprocess.CalledProcessError(1, args)
        return resolve_to_change(*args, **kwargs)

    monkeypatch.setattr(vcs, "_resolve_to_change", fail_head_lookup)
    with pytest.raises(subprocess.CalledProcessError):
        with vcs.try_commit("try config"):
            pass

    assert vcs.head_rev == head_rev


if __name__ == "__main__":
    mozunit.main()
