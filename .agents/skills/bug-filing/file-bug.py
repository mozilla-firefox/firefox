#!/usr/bin/env python3
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""Open a prefilled Bugzilla "enter bug" form in the default browser and wait
for the bug to be filed.

Each argument is a ``field=value`` pair naming a Bugzilla ``enter_bug.cgi`` query
field; the values are URL-encoded for you. Any field the form accepts works, so
there is nothing to update here when a bug needs an extra field. Examples:

    file-bug.py product=Core component=General bug_type=defect \\
        short_desc="Crash in foo" comment="Steps: ..."

    # blocking/depends/see_also and anything else are just more fields:
    file-bug.py product=Core component=General short_desc="..." comment="..." \\
        blocked=12345 dependson=67890 see_also=https://crash-stats.example/123

Beyond the core fields (product, component, bug_type, short_desc, comment), any
``enter_bug.cgi`` field works -- e.g. ``blocked`` (blocks), ``dependson`` (depends
on), ``see_also``. A key that takes a list may repeat to pass multiple values: they
are joined with commas, since Bugzilla reads only the first of a repeated field.

A prefilled form carries the whole description percent-encoded in its query
string, which puts the URL past the length at which a terminal stops linkifying
it, so pasting one into a chat reply leaves the reader an unclickable wall of
``%20``. This opens the form and prints only a one-line confirmation, falling
back to the URL when no browser can be found. ``webbrowser`` is cross-platform,
so this works on Linux, macOS, and Windows.

When the browser runs on this host, a one-shot HTTP server on 127.0.0.1 is
passed to Bugzilla as the form's ``creation_callback``, with a random token in
its path so that no other local client can report a bug. Once the user submits,
Bugzilla redirects the browser to it with the new bug's ID; the server prints
``Filed bug <id>: <url>``, redirects the browser on to the bug, and exits. It
gives up after ``FILE_BUG_TIMEOUT`` seconds (default 3600) and exits with
status 2. Over SSH, or on Linux without a display, the callback would never
reach this host, so it is left out and the script exits straight away.

``BUGZILLA_URL`` overrides the Bugzilla instance, e.g. to test against a local
one.
"""

import os
import secrets
import subprocess
import sys
import time
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer

BUGZILLA = os.environ.get("BUGZILLA_URL", "https://bugzilla.mozilla.org").rstrip("/")
CALLBACK_PATH = "/bug-filed"
LIST_FIELDS = {"blocked", "cc", "dependson", "keywords", "regressed_by", "see_also"}
TIMEOUT = int(os.environ.get("FILE_BUG_TIMEOUT", "3600"))
NO_CALLBACK = "Not waiting for the bug to be filed; ask the user for its number."


class CallbackHandler(BaseHTTPRequestHandler):
    timeout = 10

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        bug_id = urllib.parse.parse_qs(url.query).get("bug_id", [""])[0]
        if url.path != self.server.callback_path or not bug_id.isdigit():
            self.send_error(404)
            return
        bug_url = f"{BUGZILLA}/show_bug.cgi?id={bug_id}"
        self.send_response(303)
        self.send_header("Location", bug_url)
        self.send_header("Content-Length", "0")
        self.end_headers()
        print(f"Filed bug {bug_id}: {bug_url}", flush=True)
        self.server.bug_id = bug_id

    def log_message(self, format, *args):
        pass


def build_url(pairs, callback=None):
    fields = {}
    for arg in pairs:
        key, sep, value = arg.partition("=")
        if not sep:
            sys.exit(f"argument is not a field=value pair: {arg!r}")
        if key not in fields:
            fields[key] = value
        elif key in LIST_FIELDS:
            fields[key] += f",{value}"
        else:
            sys.exit(f"{key} takes a single value but was given more than once")
    fields.setdefault("format", "__default__")
    if callback:
        fields["creation_callback"] = callback
    query = urllib.parse.urlencode(fields, quote_via=urllib.parse.quote)
    return f"{BUGZILLA}/enter_bug.cgi?{query}"


def open_via_wsl_interop(url):
    """Open the URL via PowerShell so WSL hands off to the Windows browser.

    The URL is passed as a single-quoted literal, so an embedded ``&``
    can't be parsed as a command separator.
    """
    if "WSL_DISTRO_NAME" not in os.environ:
        return False
    try:
        quoted = url.replace("'", "''")
        subprocess.run(
            ["powershell.exe", "-NoProfile", "-Command", f"Start-Process '{quoted}'"],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return True
    except (FileNotFoundError, subprocess.CalledProcessError):
        return False


def browser_is_local():
    """Whether a browser opened from here can reach this host's 127.0.0.1."""
    if os.environ.get("SSH_CONNECTION") or os.environ.get("SSH_TTY"):
        return False
    if "WSL_DISTRO_NAME" in os.environ or not sys.platform.startswith("linux"):
        return True
    return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))


def open_url(url):
    if open_via_wsl_interop(url) or webbrowser.open(url):
        print(f"Opened a prefilled form ({len(url)} chars).", flush=True)
        return True
    return False


def print_url(url):
    print("No browser to open; falling back to the URL:", file=sys.stderr)
    print(url)


def wait_for_bug(server):
    deadline = time.monotonic() + TIMEOUT
    while server.bug_id is None:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            print(f"Timed out after {TIMEOUT}s waiting for the bug to be filed.")
            sys.exit(2)
        server.timeout = remaining
        server.handle_request()


def main(argv):
    if not argv:
        sys.exit(f"usage: {sys.argv[0]} field=value [field=value ...]")
    if not browser_is_local():
        url = build_url(argv)
        if not open_url(url):
            print_url(url)
        print(NO_CALLBACK)
        return

    with HTTPServer(("127.0.0.1", 0), CallbackHandler) as server:
        server.bug_id = None
        server.callback_path = f"{CALLBACK_PATH}/{secrets.token_urlsafe()}"
        callback = f"http://127.0.0.1:{server.server_port}{server.callback_path}"
        if not open_url(build_url(argv, callback)):
            print_url(build_url(argv))
            print(NO_CALLBACK)
            return
        print("Waiting for the bug to be filed.", flush=True)
        wait_for_bug(server)


if __name__ == "__main__":
    main(sys.argv[1:])
