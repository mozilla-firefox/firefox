# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import re
import subprocess
from pathlib import Path
from unittest import mock

import mozunit
import pytest

from mozversioncontrol import get_repository_object, get_vcs_tracked_files


def create_files(working_dir):
    (Path(working_dir) / ".gitignore").touch()
    for path in ("a/x.idl", "a/b/y.idl", "a/b/z.txt", "w.idl"):
        fullpath = Path(working_dir) / path
        fullpath.parent.mkdir(parents=True, exist_ok=True)
        fullpath.write_text("x\n", encoding="utf-8")


STEPS = {
    "hg": [create_files, "hg add a w.idl"],
    "git": [create_files, "git add a w.idl"],
    "jj": [create_files],
    "src": [create_files],
}


def test_get_tracked_files(repo):
    for _ in STEPS[repo.vcs]:
        repo.execute_next_step()

    vcs = get_repository_object(repo.dir)
    assert vcs.get_tracked_files(["**/*.idl"]) == ["a/b/y.idl", "a/x.idl", "w.idl"]
    assert vcs.get_tracked_files(["a/*.idl", "**/z.txt"]) == ["a/b/z.txt", "a/x.idl"]
    assert vcs.get_tracked_files(["**/*.missing"]) == []
    assert vcs.get_tracked_files([]) == []
    for pattern in ("a/?.idl", "a\\*.idl", 'a/"*.idl'):
        with pytest.raises(
            ValueError, match=f"Unsupported character.*{re.escape(pattern)}"
        ):
            vcs.get_tracked_files([pattern])

    (Path(repo.dir) / "a/x.idl").unlink()
    assert vcs.get_tracked_files(["**/*.idl"]) == ["a/b/y.idl", "w.idl"]

    with vcs:
        assert vcs.get_tracked_files(["**/*.idl"]) == ["a/b/y.idl", "w.idl"]
        assert vcs.get_tracked_files(["**/*.missing"]) == []


def test_get_tracked_files_untracked(repo):
    for _ in STEPS[repo.vcs]:
        repo.execute_next_step()

    (Path(repo.dir) / ".gitignore").write_text("ignored.idl\n", encoding="utf-8")
    (Path(repo.dir) / ".hgignore").write_text(
        "syntax: glob\nignored.idl\n", encoding="utf-8"
    )
    for path in ("ignored.idl", "u.idl"):
        (Path(repo.dir) / path).write_text("x\n", encoding="utf-8")

    vcs = get_repository_object(repo.dir)
    tracked = ["a/b/y.idl", "a/x.idl", "w.idl"]
    all_files = ["a/b/y.idl", "a/x.idl", "u.idl", "w.idl"]
    expected = tracked if repo.vcs in ("git", "hg") else all_files
    assert vcs.get_tracked_files(["**/*.idl"]) == expected
    assert vcs.get_tracked_files(["**/*.idl"], untracked=True) == all_files


def test_get_vcs_tracked_files(repo):
    for _ in STEPS[repo.vcs]:
        repo.execute_next_step()

    expected = None if repo.vcs == "src" else ["a/b/y.idl", "a/x.idl", "w.idl"]
    assert get_vcs_tracked_files(repo.dir, ["**/*.idl"]) == expected
    assert get_vcs_tracked_files(Path(repo.dir) / "a", ["**/*.idl"]) is None


def test_get_vcs_tracked_files_vcs_error(repo):
    for _ in STEPS[repo.vcs]:
        repo.execute_next_step()

    repo_class = type(get_repository_object(repo.dir))
    error = subprocess.CalledProcessError(1, "vcs")
    with mock.patch.object(repo_class, "get_tracked_files", side_effect=error):
        assert get_vcs_tracked_files(repo.dir, ["**/*.idl"]) is None


def test_get_tracked_files_finder(repo):
    for _ in STEPS[repo.vcs]:
        repo.execute_next_step()

    vcs = get_repository_object(repo.dir)
    finder = vcs.get_tracked_files_finder()
    assert sorted(p for p, _ in finder.find("**/*.idl")) == [
        "a/b/y.idl",
        "a/x.idl",
        "w.idl",
    ]


if __name__ == "__main__":
    mozunit.main()
