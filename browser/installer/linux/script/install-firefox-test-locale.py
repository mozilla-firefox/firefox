#!/usr/bin/env python3
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Check that an installed Firefox shows its UI in the expected locale.

Used by the linux-install-test integration tasks after install-firefox.sh.
It starts Firefox headless with a new profile and the system locale set to
the expected locale, connects over Marionette, and checks that:

- Services.locale.appLocale matches the expected locale, and
- the label shown on the toolbar's reload button is the expected locale's
  string (and, for non en-US locales, not the en-US one).

Only the Python standard library is used, so it runs on a stock distro.
"""

import argparse
import json
import os
import shlex
import shutil
import socket
import subprocess
import sys
import tempfile
import time

PREFS = {
    "marionette.port": 0,
    "browser.shell.checkDefaultBrowser": False,
    "browser.startup.homepage_override.mstone": "ignore",
    "browser.aboutwelcome.enabled": False,
    "datareporting.policy.dataSubmissionEnabled": False,
    "toolkit.telemetry.reportingpolicy.firstRun": False,
    "app.update.disabledForTesting": True,
}

# Runs in the browser window's chrome scope. Compares what the reload button
# shows with what the expected locale (and en-US) would show for it.
CHECK_SCRIPT = """
const [expected, resolve] = arguments;
(async () => {
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  await win.delayedStartupPromise;
  await win.document.l10n.ready;
  const button = win.document.getElementById("reload-button");
  const id = button.getAttribute("data-l10n-id");
  const resources = Array.from(
    win.document.querySelectorAll('link[rel="localization"]'),
    link => link.getAttribute("href")
  );
  const labelIn = async locale => {
    const l10n = new Localization(resources, false, undefined, [locale]);
    const [msg] = await l10n.formatMessages([{ id }]);
    return msg?.attributes?.find(a => a.name == "label")?.value ?? null;
  };
  return {
    appLocale: Services.locale.appLocale ?? Services.locale.appLocaleAsBCP47,
    requestedLocales: Services.locale.requestedLocales,
    availableLocales: Services.locale.availableLocales,
    l10nId: id,
    displayed: button.getAttribute("label"),
    expectedLabel: await labelIn(expected),
    enUSLabel: await labelIn("en-US"),
  };
})().then(resolve, e => resolve({ error: String(e) }));
"""


def posix_locale(locale):
    """en-US -> en_US.UTF-8, fr -> fr_FR.UTF-8, ja -> ja_JP.UTF-8."""
    lang, _, region = locale.partition("-")
    region = region or {"ja": "JP", "en": "US"}.get(lang, lang.upper())
    return f"{lang}_{region.upper()}.UTF-8"


def locale_matches(actual, expected):
    # Firefox ships fr, ja and en-US: compare the region only when asked to.
    if "-" in expected:
        return actual.lower() == expected.lower()
    return actual.split("-")[0].lower() == expected.lower()


class Marionette:
    def __init__(self, port, timeout):
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=timeout)
        self.buf = b""
        self.msg_id = 0
        self._read()  # server hello

    def _read(self):
        while b":" not in self.buf:
            self._recv()
        length, _, self.buf = self.buf.partition(b":")
        length = int(length)
        while len(self.buf) < length:
            self._recv()
        data, self.buf = self.buf[:length], self.buf[length:]
        return json.loads(data)

    def _recv(self):
        chunk = self.sock.recv(65536)
        if not chunk:
            raise ConnectionError("Marionette closed the connection")
        self.buf += chunk

    def send(self, name, params=None):
        self.msg_id += 1
        data = json.dumps([0, self.msg_id, name, params or {}]).encode()
        self.sock.sendall(str(len(data)).encode() + b":" + data)
        _, _, error, result = self._read()
        if error:
            raise RuntimeError(f"{name} failed: {error}")
        return result


def wait_for_port(profile, proc, timeout):
    port_file = os.path.join(profile, "MarionetteActivePort")
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"Firefox exited early with code {proc.returncode}")
        try:
            with open(port_file) as f:
                return int(f.read().strip())
        except (OSError, ValueError):
            time.sleep(0.5)
    raise TimeoutError(f"Marionette did not start within {timeout}s")


def run_check(binary, expected, profile, timeout):
    with open(os.path.join(profile, "user.js"), "w") as f:
        for name, value in PREFS.items():
            f.write(f"user_pref({json.dumps(name)}, {json.dumps(value)});\n")

    env = dict(os.environ)
    for var in ("LANGUAGE", "LC_MESSAGES", "LC_ALL"):
        env.pop(var, None)
    env["LANG"] = env["LC_ALL"] = posix_locale(expected)
    env["MOZ_HEADLESS"] = "1"
    env["MOZ_REMOTE_ALLOW_SYSTEM_ACCESS"] = "1"
    cmd = shlex.split(binary) + [
        "--headless",
        "--marionette",
        "--no-remote",
        "--profile",
        profile,
        "about:blank",
    ]
    print(f"[info] LANG={env['LANG']} {shlex.join(cmd)}", flush=True)
    proc = subprocess.Popen(cmd, env=env)
    try:
        client = Marionette(wait_for_port(profile, proc, timeout), timeout)
        client.send("WebDriver:NewSession", {"capabilities": {}})
        client.send("Marionette:SetContext", {"value": "chrome"})
        result = client.send(
            "WebDriver:ExecuteAsyncScript",
            {"script": CHECK_SCRIPT, "args": [expected], "scriptTimeout": 60000},
        )["value"]
        try:
            client.send("Marionette:Quit", {"flags": ["eForceQuit"]})
        except (OSError, RuntimeError):
            pass
        return result
    finally:
        try:
            proc.wait(timeout=30)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def check_result(result, expected):
    """Returns a list of failure messages (empty if the locale is right)."""
    if "error" in result:
        return [f"check script failed: {result['error']}"]
    failures = []
    if not locale_matches(result["appLocale"], expected):
        failures.append(
            f"app locale is {result['appLocale']!r}, expected {expected!r} "
            f"(available: {result['availableLocales']})"
        )
    if not result["displayed"] or result["displayed"] != result["expectedLabel"]:
        failures.append(
            f"reload button shows {result['displayed']!r}, expected "
            f"{result['expectedLabel']!r} ({expected})"
        )
    if (
        expected.split("-")[0].lower() != "en"
        and result["displayed"] == result["enUSLabel"]
    ):
        failures.append(f"reload button shows the en-US string {result['displayed']!r}")
    return failures


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--expect", required=True, help="Locale, e.g. en-US, fr, ja")
    parser.add_argument(
        "--binary", default="firefox", help="Firefox command (default: firefox)"
    )
    parser.add_argument(
        "--profile-root",
        default=os.environ.get("HOME") or os.getcwd(),
        help="Where to create the profile. Defaults to $HOME, because a snap "
        "can't see the host's /tmp.",
    )
    parser.add_argument("--timeout", type=int, default=120)
    args = parser.parse_args(argv)

    profile = tempfile.mkdtemp(prefix="locale-check-", dir=args.profile_root)
    try:
        result = run_check(args.binary, args.expect, profile, args.timeout)
    finally:
        shutil.rmtree(profile, ignore_errors=True)
    print(f"[info] {json.dumps(result, ensure_ascii=False)}")
    failures = check_result(result, args.expect)
    for failure in failures:
        print(f"[error] {failure}", file=sys.stderr)
    if failures:
        return 1
    print(
        f"[ok] Firefox UI is in {result['appLocale']} "
        f"(reload button: {result['displayed']!r})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
