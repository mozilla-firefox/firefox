# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import argparse
import os
import subprocess
import sys
import tempfile

from mozcrash.mozcrash import CrashInfo

CANARY = "minidump-canary"


def fail(msg, output=None):
    print(f"TEST-UNEXPECTED-FAIL | check-minidump | {msg}")
    if output:
        print(output)
    sys.exit(1)


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Crash the JS shell and check that it writes a minidump and that"
            "minidump-stackwalk can produce a symbolicated stack."
        )
    )
    parser.add_argument("shell")
    parser.add_argument("symbols_path")
    parser.add_argument("shell_args", nargs=argparse.REMAINDER)
    args = parser.parse_args()

    with tempfile.TemporaryDirectory(prefix="check-minidump-") as dump_dir:
        env = dict(os.environ, TMPDIR=dump_dir, JS_MINIDUMP_DIR=dump_dir)
        cmd = [args.shell, *args.shell_args, "-e", f'crash("{CANARY}")']
        print("Running: " + " ".join(cmd))
        proc = subprocess.run(
            cmd,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            check=False,
        )
        if proc.returncode >= 0:
            fail(
                f"shell exited with {proc.returncode} instead of crashing", proc.stdout
            )

        dumps = [f for f in os.listdir(dump_dir) if f.endswith(".dmp")]
        if len(dumps) != 1:
            fail(f"expected 1 minidump, found {len(dumps)}", proc.stdout)

        crashes = list(CrashInfo(dump_dir, args.symbols_path, dump_save_path=""))
        info = crashes[0]
        stack = info.crashing_thread_stack or []
        frames = [
            "{} [{}]".format(f.get("function", "?"), f.get("file", "?")) for f in stack
        ]
        details = "\n".join(
            [f"signature: {info.signature}", "crashing thread:"]
            + [f"  {f}" for f in frames]
            + info.stackwalk_errors
            + ([info.stackwalk_stderr] if info.stackwalk_stderr else [])
        )

        if info.stackwalk_retcode != 0:
            fail(f"minidump-stackwalk exited with {info.stackwalk_retcode}", details)

        found = any(
            f.get("function", "").startswith("Crash(")
            and "shell/js.cpp" in f.get("file", "")
            for f in stack
        )
        if not found:
            fail("no symbolicated Crash() frame from js.cpp in the stack", details)

        print(f"TEST-PASS | check-minidump | symbolicated stack found\n{details}")


if __name__ == "__main__":
    main()
