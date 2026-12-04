# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import subprocess

import mozunit

from mozversioncontrol import get_repository_object


def test_base_ref_no_boundary(tmp_path):
    for cmd in (
        ["git", "init", "-b", "master"],
        ["git", "config", "user.name", "Testing McTesterson"],
        ["git", "config", "user.email", "test@example.org"],
        ["git", "commit", "--allow-empty", "-m", "first"],
    ):
        subprocess.check_call(cmd, cwd=tmp_path)

    repo = get_repository_object(tmp_path)
    assert repo.base_ref == repo.head_rev


if __name__ == "__main__":
    mozunit.main()
