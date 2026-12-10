#!/usr/bin/env python3
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Checks where install-firefox.sh asks the user for approval."""

import argparse
import contextlib
import glob
import hashlib
import os
import pty
import pwd
import re
import secrets
import select
import shutil
import stat
import subprocess
import sys
import tempfile
import time

import pytest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "install-firefox.sh")
METHOD_ENV = "INSTALL_FIREFOX_TEST_METHOD"
SCRIPT_ENV = "INSTALL_FIREFOX_TEST_SCRIPT"
METHODS = ["apt", "flatpak", "rpm", "tarball"]
USER = "fxtester"
SUDOERS_FILE = f"/etc/sudoers.d/{USER}"
PASSWORD = secrets.token_urlsafe(24)
TIMEOUT = 900

SUDO_PROMPT = re.compile(rb"\[sudo\] password for \S+:|^Password:", re.M)
# apt, dnf, zypper, flatpak and install-firefox.sh's own confirm() prompts:
# only the latter should show.
APPROVAL_PROMPT = re.compile(rb"\[Y/n\]|\[y/N\]|\[y/n/[^\]]*\] \([^)]*\): ")
# zypper -y still prints its prompt, followed by the answer it chose itself.
ZYPPER_AUTO_ANSWER = re.compile(rb"[A-Za-z]")
# What may follow zypper's prompt before its own answer, if any, arrives: a
# read can end in the middle of an escape sequence.
PARTIAL_ESCAPE = re.compile(rb"(\x1b(\[[0-9;?]*)?)?")
PLAN = re.compile(rb"this script will:\n(  - .*\n)+")
# zypper colors its prompt, which splits "[y/n/...]" with escape sequences.
ANSI_ESCAPE = re.compile(rb"\x1b\[[0-9;?]*[A-Za-z]")
# openSUSE's default sudoers has "Defaults targetpw": sudo asks for root's
# password instead of the user's.
TARGETPW = re.compile(r"(?<![!\w])targetpw\b")
# Paths install-firefox.sh, apt, dnf, zypper, gpg or the test may create or
# change. New ones are removed afterwards; changed or removed ones fail the
# test.
WATCHED_PATHS = [
    "/opt/firefox*",
    "/usr/local/bin/firefox*",
    "/usr/local/share/applications",
    "/usr/local/share/applications/*",
    "/etc/apt/sources.list",
    "/etc/apt/sources.list.d/*",
    "/etc/apt/preferences.d/*",
    "/etc/apt/apt.conf.d/*",
    "/etc/apt/keyrings",
    "/etc/apt/keyrings/*",
    "/etc/apt/trusted.gpg",
    "/etc/apt/trusted.gpg.d/*",
    "/var/lib/apt/lists/packages.mozilla.org_*",
    "/var/cache/apt/archives/*.deb",
    "/etc/yum.repos.d/*",
    "/var/cache/dnf/mozilla-firefox*",
    "/var/cache/libdnf5/mozilla-firefox*",
    "/etc/zypp/repos.d/*",
    "/var/cache/zypp/*/mozilla-firefox*",
    "/root/.gnupg",
    "/etc/sudoers",
    "/etc/sudoers.d/*",
    f"/home/{USER}",
    f"/var/mail/{USER}",
    f"/var/spool/mail/{USER}",
]
# Compared entry by entry: the packages Firefox depends on may add system
# users and groups, which removing the packages leaves behind.
ACCOUNT_FILES = [
    "/etc/passwd",
    "/etc/group",
    "/etc/shadow",
    "/etc/gshadow",
    "/etc/subuid",
    "/etc/subgid",
]


def read_output(fd, deadline):
    """Returns the next chunk of output from fd, or b"" once it is closed.
    Raises TimeoutError after `deadline`."""
    while time.time() < deadline:
        ready, _, _ = select.select([fd], [], [], 5)
        if not ready:
            continue
        try:
            return os.read(fd, 4096)
        except OSError:
            return b""
    raise TimeoutError


def next_prompt(buf):
    """Returns (is_sudo, match) for the earliest prompt in buf, or None."""
    sudo = SUDO_PROMPT.search(buf)
    approval = APPROVAL_PROMPT.search(buf)
    if sudo and (not approval or sudo.start() < approval.start()):
        return True, sudo
    if approval:
        return False, approval
    return None


def answer_prompts(fd, buf, answer, counts):
    """Answers every prompt in buf and returns the unanswered tail of buf.
    counts["sudo"] and counts["approval"] are incremented per prompt."""
    while prompt := next_prompt(buf):
        is_sudo, match = prompt
        if match.group().endswith(b": ") and not is_sudo:
            if PARTIAL_ESCAPE.fullmatch(buf, match.end()):
                # Wait for the rest of the line, to see whether zypper
                # answered itself. A zypper prompt waiting for the user, which
                # the script must not cause, times the test out.
                return buf[match.start() :]
            if ZYPPER_AUTO_ANSWER.match(buf, match.end()):
                buf = buf[match.end() :]
                continue
        if is_sudo:
            counts["sudo"] += 1
            os.write(fd, PASSWORD.encode() + b"\n")
        else:
            counts["approval"] += 1
            os.write(fd, answer.encode() + b"\n")
        buf = buf[match.end() :]
    return buf[-512:]


def wait_exit(pid):
    _, status = os.waitpid(pid, 0)
    return os.WEXITSTATUS(status) if os.WIFEXITED(status) else -1


def become_user(name):
    """Switches the current process to user `name`, keeping the controlling
    terminal. `su -c` would start a new session without one, and sudo could
    then not ask for the password."""
    pw = pwd.getpwnam(name)
    os.fchown(0, pw.pw_uid, -1)
    os.initgroups(name, pw.pw_gid)
    os.setgid(pw.pw_gid)
    os.setuid(pw.pw_uid)
    os.environ.update(HOME=pw.pw_dir, USER=name, LOGNAME=name, SHELL="/bin/sh")
    os.chdir("/tmp")


def run_in_pty(argv, answer, user=None):
    """Runs argv in a pseudo terminal, as `user` if given, answering every
    sudo prompt with PASSWORD and every approval prompt with `answer`. Returns
    (exit status, number of sudo prompts, number of approval prompts, what
    argv printed until the first approval prompt)."""
    pid, fd = pty.fork()
    if pid == 0:
        try:
            if user:
                become_user(user)
            os.execvp(argv[0], argv)
        finally:
            os._exit(127)
    buf = b""
    before_approval = b""
    counts = {"sudo": 0, "approval": 0}
    deadline = time.time() + TIMEOUT
    try:
        while data := read_output(fd, deadline):
            sys.stdout.buffer.write(data)
            sys.stdout.flush()
            if not counts["approval"]:
                before_approval += data
            buf = answer_prompts(fd, ANSI_ESCAPE.sub(b"", buf + data), answer, counts)
    except TimeoutError:
        os.kill(pid, 9)
        raise RuntimeError(f"Timed out: {' '.join(argv)}") from None
    finally:
        code = wait_exit(pid)
        os.close(fd)
    return code, counts["sudo"], counts["approval"], before_approval


def log_cleanup(msg):
    print(f"[cleanup] {msg}", flush=True)


def cleanup_step(cleanup, desc, func, *args, **kwargs):
    """Registers func(*args, **kwargs) on the `cleanup` ExitStack, logging
    the step and whether it failed."""

    def step():
        log_cleanup(desc)
        try:
            func(*args, **kwargs)
        except Exception as e:
            log_cleanup(f"FAILED: {desc}: {e}")
            raise

    cleanup.callback(step)


def run_logged(argv):
    log_cleanup(f"$ {' '.join(argv)}")
    subprocess.run(argv, check=True, stdin=subprocess.DEVNULL)


def output_lines(argv, nonempty=False):
    """Returns the list of lines argv prints, or None if argv[0] isn't
    installed. Raises if argv fails, or prints nothing while `nonempty`: the
    teardown would otherwise take every package for one installed by the test
    and remove it."""
    if shutil.which(argv[0]) is None:
        return None
    out = subprocess.run(
        argv, capture_output=True, text=True, check=True, stdin=subprocess.DEVNULL
    ).stdout
    lines = [line.strip() for line in out.splitlines() if line.strip()]
    if nonempty and not lines:
        raise RuntimeError(f"{' '.join(argv)} listed nothing")
    return lines


def columns(argv, nonempty=False):
    """Maps the first column of each line argv prints to the rest of it."""
    lines = output_lines(argv, nonempty)
    if lines is None:
        return None
    return dict((line.split(None, 1) + [""])[:2] for line in lines)


def installed_debs():
    """Maps each installed deb to its version."""
    lines = output_lines(
        ["dpkg-query", "-W", "-f", "${Status} ${binary:Package} ${Version}\\n"],
        nonempty=True,
    )
    if lines is None:
        return None
    prefix = "install ok installed "
    return dict(
        line[len(prefix) :].split(" ", 1) for line in lines if line.startswith(prefix)
    )


def installed_rpms():
    """Maps each installed rpm name and arch to its set of NVRAs: gpg-pubkey,
    which holds the imported keys, and kernels can have several."""
    lines = output_lines(
        ["rpm", "-qa", "--qf", "%{NAME}.%{ARCH} %{NVRA}\\n"], nonempty=True
    )
    if lines is None:
        return None
    rpms = {}
    for line in lines:
        name, nvra = line.split()
        rpms.setdefault(name, set()).add(nvra)
    return {name: frozenset(nvras) for name, nvras in rpms.items()}


def fingerprint(path):
    """Returns what identifies the type, owner, mode and content of path."""
    st = os.lstat(path)
    if stat.S_ISLNK(st.st_mode):
        content = f"-> {os.readlink(path)}"
    elif stat.S_ISREG(st.st_mode):
        with open(path, "rb") as f:
            content = hashlib.file_digest(f, "sha256").hexdigest()
    else:
        content = stat.S_IFMT(st.st_mode)
    return stat.S_IMODE(st.st_mode), st.st_uid, st.st_gid, content


def accounts():
    """Maps (account file, name) to the entry's line, for each entry."""
    entries = {}
    for path in ACCOUNT_FILES:
        if not os.path.exists(path):
            continue
        with open(path) as f:
            for line in f.read().splitlines():
                if line and not line.startswith("#"):
                    entries[(path, line.split(":", 1)[0])] = line
    return entries


def snapshot():
    """Returns what install-firefox.sh may change on the system, as a dict of
    kind to a dict of item to its state. Package kinds whose package manager
    isn't installed are None."""
    paths = {p for pattern in WATCHED_PATHS for p in glob.glob(pattern)}
    return {
        "deb": installed_debs(),
        "rpm": installed_rpms(),
        "flatpak": columns(["flatpak", "list", "--system", "--columns=ref,active"]),
        "flatpak-remote": columns([
            "flatpak",
            "remotes",
            "--system",
            "--columns=name,url",
        ]),
        "path": {p: fingerprint(p) for p in paths},
        "account": accounts(),
        "user": {USER: ""} if user_exists(USER) else {},
    }


def remove_path(path):
    log_cleanup(f"rm -rf {path}")
    if os.path.isdir(path) and not os.path.islink(path):
        shutil.rmtree(path)
    elif os.path.lexists(path):
        os.remove(path)


def changes(before, after, kind):
    """Returns the items of `kind` that were added, removed or modified
    between the two snapshots, leaving out empty lists. Nothing changes in a
    kind that couldn't be listed before."""
    old, new = before[kind], after[kind]
    if old is None:
        return {}
    new = new or {}
    found = {
        "added": sorted(new.keys() - old.keys()),
        "removed": sorted(old.keys() - new.keys()),
        "modified": sorted(k for k in old.keys() & new.keys() if old[k] != new[k]),
    }
    return {change: items for change, items in found.items() if items}


def system_changes(before, after):
    found = {kind: changes(before, after, kind) for kind in after}
    return {kind: change for kind, change in found.items() if change}


def added(before, after, kind):
    return changes(before, after, kind).get("added", [])


def new_rpms(before, after):
    """Returns the NVRAs installed between the two snapshots, leaving out
    upgrades, which can't be undone by removing them."""
    if before["rpm"] is None:
        return []
    nvras = set()
    for name, versions in after["rpm"].items():
        old = before["rpm"].get(name, frozenset())
        if old <= versions:
            nvras |= versions - old
    return sorted(nvras)


def remove_new_packages(before):
    after = snapshot()
    debs = added(before, after, "deb")
    if debs:
        run_logged(["apt-get", "purge", "-y", *debs])
    rpms = new_rpms(before, after)
    if rpms:
        run_logged(["rpm", "-e", *rpms])
    refs = added(before, after, "flatpak")
    if refs:
        run_logged([
            "flatpak",
            "uninstall",
            "--system",
            "--noninteractive",
            "-y",
            *refs,
        ])
    if not (debs or rpms or refs):
        log_cleanup("No new packages or flatpaks")


def remove_new_accounts(before):
    new = added(before, snapshot(), "account")
    for path, name in new:
        if path == "/etc/passwd":
            run_logged(["userdel", name])
    for path, name in added(before, snapshot(), "account"):
        if path == "/etc/group":
            run_logged(["groupdel", name])
    if not new:
        log_cleanup("No new users or groups")


def remove_new_repositories(before):
    for remote in added(before, snapshot(), "flatpak-remote"):
        run_logged(["flatpak", "remote-delete", "--system", "--force", remote])
    zypper_repo = "/etc/zypp/repos.d/mozilla-firefox.repo"
    if os.path.exists(zypper_repo) and zypper_repo not in before["path"]:
        run_logged(["zypper", "--non-interactive", "removerepo", "mozilla-firefox"])
    new_paths = added(before, snapshot(), "path")
    for path in sorted(new_paths, key=len, reverse=True):
        remove_path(path)
    if not new_paths:
        log_cleanup("No new repository files or other paths")


def check_no_leftovers(before):
    leftovers = system_changes(before, snapshot())
    if leftovers:
        raise RuntimeError(f"Leftovers after cleanup: {leftovers}")
    log_cleanup("No leftovers: nothing was added, removed or modified")


def user_exists(name):
    try:
        pwd.getpwnam(name)
    except KeyError:
        return False
    return True


def sudo_asks_root_password():
    out = subprocess.run(
        ["sudo", "-l", "-U", USER], capture_output=True, text=True, check=True
    ).stdout
    return bool(TARGETPW.search(out))


def root_shadow_entry():
    """Returns root's (password hash, date of last password change)."""
    with open("/etc/shadow") as f:
        for line in f:
            fields = line.split(":")
            if fields[0] == "root":
                return fields[1], fields[2]
    raise RuntimeError("root not found in /etc/shadow")


def restore_root_password(old_hash, last_change):
    subprocess.run(["usermod", "-p", old_hash, "root"], check=True)
    if last_change:
        subprocess.run(["chage", "-d", last_change, "root"], check=True)


def set_password(user, password):
    subprocess.run(["chpasswd"], input=f"{user}:{password}\n".encode(), check=True)


def create_sudoer(cleanup):
    """Creates USER as a sudoer with PASSWORD, and registers its removal on
    the `cleanup` ExitStack."""
    if user_exists(USER):
        pytest.fail(f"User {USER} already exists; need a clean container")
    subprocess.check_call(["useradd", "-m", USER])
    cleanup_step(cleanup, f"Removing user {USER}", run_logged, ["userdel", "-r", USER])
    set_password(USER, PASSWORD)
    with open(SUDOERS_FILE, "w") as f:
        # Ask for the password on every sudo call so each scenario sees it.
        f.write(f"Defaults:{USER} timestamp_timeout=0\n{USER} ALL=(ALL) ALL\n")
    cleanup_step(cleanup, f"Removing {SUDOERS_FILE}", remove_path, SUDOERS_FILE)
    os.chmod(SUDOERS_FILE, 0o440)
    if sudo_asks_root_password():
        cleanup_step(
            cleanup,
            "Restoring root's password (sudo has targetpw)",
            restore_root_password,
            *root_shadow_entry(),
        )
        set_password("root", PASSWORD)


def firefox_installed(method):
    if method == "flatpak":
        return (
            subprocess.call(
                ["flatpak", "info", "--system", "org.mozilla.firefox"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            == 0
        )
    if method == "tarball":
        return os.path.exists("/opt/firefox/firefox")
    return shutil.which("firefox", path="/usr/bin:/usr/local/bin") is not None


def script_cmd(script, method, piped):
    args = ["--install-method", method, "--lang", "en-US"]
    if piped:
        # Like `curl ... | sh`: the script comes on stdin, not the terminal.
        return ["env", "LANG=C", "sh", "-c", 'cat "$0" | sh -s -- "$@"', script, *args]
    return ["env", "LANG=C", "sh", script, *args]


@pytest.fixture(scope="module")
def method():
    method = os.environ.get(METHOD_ENV)
    if method not in METHODS:
        pytest.fail(f"{METHOD_ENV} must be one of {', '.join(METHODS)}")
    return method


@pytest.fixture(scope="module")
def script(method):
    if os.getuid() != 0:
        pytest.fail("Must run as root")
    if os.environ.get("MOZ_AUTOMATION") != "1":
        pytest.fail(
            "Refusing to run outside automation (MOZ_AUTOMATION=1): this test "
            "creates a sudoer, may change the root password and installs "
            "Firefox system-wide."
        )
    if firefox_installed(method):
        pytest.fail("Firefox is already installed; need a clean container")
    before = snapshot()
    manager = {"apt": "deb", "rpm": "rpm", "flatpak": "flatpak"}.get(method)
    if manager and before[manager] is None:
        pytest.fail(f"Can't list installed {manager} packages")
    with contextlib.ExitStack() as cleanup:
        cleanup_step(cleanup, "Checking for leftovers", check_no_leftovers, before)
        cleanup_step(
            cleanup,
            "Removing the tarball install, repositories, keys and other files added during the test",
            remove_new_repositories,
            before,
        )
        cleanup_step(
            cleanup,
            "Removing the users and groups added by the packages",
            remove_new_accounts,
            before,
        )
        cleanup_step(
            cleanup,
            "Removing Firefox and the packages and flatpaks installed during the test",
            remove_new_packages,
            before,
        )
        # Not under pytest's tmp_path: its base directory is private to root,
        # so the sudoer could not read the script.
        workdir = tempfile.mkdtemp(prefix="install-firefox-")
        cleanup_step(cleanup, f"Removing {workdir}", remove_path, workdir)
        os.chmod(workdir, 0o755)
        script = os.path.join(workdir, "install-firefox.sh")
        shutil.copy(os.environ.get(SCRIPT_ENV, SCRIPT), script)
        os.chmod(script, 0o644)
        create_sudoer(cleanup)
        yield script
        # pytest prints PASSED without a newline before the teardown runs.
        print(flush=True)
        log_cleanup("Starting")


def test_no_terminal_refuses(script, method):
    # A new session has no controlling terminal, so /dev/tty can't be opened.
    proc = subprocess.run(
        ["sh", script, "--install-method", method],
        start_new_session=True,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=False,
    )
    assert proc.returncode != 0
    assert b"--yes" in proc.stdout
    assert not firefox_installed(method)


# Order matters: only the last scenario installs Firefox.
@pytest.mark.parametrize(
    "as_user,piped,answer",
    [
        pytest.param(False, False, "n", id="root-declines"),
        pytest.param(False, True, "n", id="root-piped-declines"),
        pytest.param(True, False, "n", id="sudoer-declines"),
        pytest.param(True, True, "n", id="sudoer-piped-declines"),
        pytest.param(True, False, "y", id="sudoer-approves"),
    ],
)
def test_prompt(script, method, as_user, piped, answer):
    approves = answer == "y"
    before = snapshot()
    code, sudo_n, approval_n, before_approval = run_in_pty(
        script_cmd(script, method, piped), answer, USER if as_user else None
    )
    assert (code == 0) == approves
    assert approval_n == 1, "asked for approval once"
    assert PLAN.search(before_approval.replace(b"\r\n", b"\n")), (
        "the plan is shown before asking"
    )
    if as_user and approves:
        assert sudo_n >= 1, "sudoer is asked for the password"
    else:
        assert sudo_n == 0, "no password is asked before approval, nor as root"
    assert firefox_installed(method) == approves
    if not approves:
        assert system_changes(before, snapshot()) == {}, "nothing changed when declined"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--install-method", required=True, choices=METHODS)
    parser.add_argument(
        "--script",
        help="install-firefox.sh to test, e.g. the one build-install-script.py writes "
        "(default: the source tree's)",
    )
    args = parser.parse_args()
    os.environ[METHOD_ENV] = args.install_method
    if args.script:
        os.environ[SCRIPT_ENV] = args.script
    sys.exit(pytest.main(["-v", "-s", "-p", "no:cacheprovider", __file__]))
