# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this file,
# You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import sys

import pytest
from mach_initialize import link_claude_skills
from mozunit import main


def _make_skills(topsrcdir):
    skills = topsrcdir / ".agents" / "skills"
    skills.mkdir(parents=True)
    (skills / "README.md").write_text("skills")
    return skills


def _symlink(target, link):
    link.parent.mkdir()
    try:
        os.symlink(target, link, target_is_directory=True)
    except OSError:
        pytest.skip("symlinks are not available")


def test_link_claude_skills(tmp_path, monkeypatch, capsys):
    skills = _make_skills(tmp_path)
    link_claude_skills(str(tmp_path))
    monkeypatch.setattr(
        os, "symlink", lambda *args, **kwargs: pytest.fail("link created again")
    )
    link_claude_skills(str(tmp_path))
    assert os.path.samefile(tmp_path / ".claude" / "skills", skills)
    assert (tmp_path / ".claude" / "skills" / "README.md").read_text() == "skills"
    assert capsys.readouterr().err == ""


def test_link_claude_skills_empty_directory(tmp_path, capsys):
    skills = _make_skills(tmp_path)
    (tmp_path / ".claude" / "skills").mkdir(parents=True)
    link_claude_skills(str(tmp_path))
    assert os.path.samefile(tmp_path / ".claude" / "skills", skills)
    assert capsys.readouterr().err == ""


@pytest.mark.skipif(sys.platform != "win32", reason="junctions are Windows only")
def test_link_claude_skills_moved_junction(tmp_path, monkeypatch):
    def no_symlink(*args, **kwargs):
        raise OSError

    monkeypatch.setattr(os, "symlink", no_symlink)
    _make_skills(tmp_path / "a")
    link_claude_skills(str(tmp_path / "a"))
    (tmp_path / "a").rename(tmp_path / "b")
    link_claude_skills(str(tmp_path / "b"))
    assert os.path.samefile(
        tmp_path / "b" / ".claude" / "skills", tmp_path / "b" / ".agents" / "skills"
    )


def test_link_claude_skills_dangling_symlink(tmp_path):
    skills = _make_skills(tmp_path)
    claude_skills = tmp_path / ".claude" / "skills"
    _symlink("missing", claude_skills)
    link_claude_skills(str(tmp_path))
    assert os.path.samefile(claude_skills, skills)


def test_link_claude_skills_symlink_exists(tmp_path, capsys):
    _make_skills(tmp_path)
    mine = tmp_path / "mine"
    mine.mkdir()
    claude_skills = tmp_path / ".claude" / "skills"
    _symlink(mine, claude_skills)
    link_claude_skills(str(tmp_path))
    assert os.path.samefile(claude_skills, mine)
    assert capsys.readouterr().err == ""


def test_link_claude_skills_no_skills(tmp_path):
    link_claude_skills(str(tmp_path))
    assert not os.path.lexists(tmp_path / ".claude")


def test_link_claude_skills_directory_exists(tmp_path, capsys):
    skills = _make_skills(tmp_path)
    claude_skills = tmp_path / ".claude" / "skills"
    claude_skills.mkdir(parents=True)
    (claude_skills / "mine.md").write_text("mine")
    link_claude_skills(str(tmp_path))
    assert (claude_skills / "mine.md").read_text() == "mine"
    assert capsys.readouterr().err == (
        f"Move the contents of {claude_skills} out of it so mach can link it to "
        f"{skills}.\n"
    )


if __name__ == "__main__":
    main()
