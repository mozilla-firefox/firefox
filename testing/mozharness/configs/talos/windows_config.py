# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import platform
import socket
import sys
from pathlib import Path

PYTHON = sys.executable
VENV_PATH = str(Path(os.getcwd(), "build/venv"))

config = {
    "log_name": "talos",
    "installer_path": "installer.exe",
    "virtualenv_path": VENV_PATH,
    "exes": {
        "python": PYTHON,
        "hg": str(Path(os.environ["PROGRAMFILES"], "Mercurial", "hg")),
        "tooltool.py": [
            PYTHON,
            str(Path(os.environ["MOZILLABUILD"], "tooltool.py")),
        ],
    },
    "title": socket.gethostname().split(".")[0],
    "default_actions": [
        "clobber",
        "download-and-extract",
        "populate-webroot",
        "create-virtualenv",
        "install",
        "run-tests",
    ],
    "tooltool_cache": str(Path("c:\\", "build", "tooltool_cache")),
    "run_cmd_checks_enabled": True,
    "preflight_run_cmd_suites": [
        {
            "name": "run mouse & screen adjustment script",
            "cmd": [
                sys.executable,
                str(
                    Path(
                        os.getcwd(),
                        "mozharness",
                        "external_tools",
                        "mouse_and_screen_resolution.py",
                    )
                ),
                "--configuration-file",
                str(
                    Path(
                        os.getcwd(),
                        "mozharness",
                        "external_tools",
                        "machine-configuration.json",
                    )
                ),
                (
                    "--platform=win10-hw"
                    if (platform.uname().version == "10.0.19045")
                    else (
                        "--platform=win11-hw"
                        if (platform.uname().version == "10.0.26100")
                        else "--platform=win7"
                    )
                ),
            ],
            "architectures": ["32bit", "64bit"],
            "halt_on_failure": True,
            "enabled": True,
        },
        {
            "name": "ensure display refresh rate == 60",
            "cmd": [
                "powershell",
                "-command",
                'if (-Not ((Get-WmiObject win32_videocontroller).CurrentRefreshRate | Out-String).contains("60")) { echo "Screen refresh rate != 60: " + ((Get-WmiObject win32_videocontroller).CurrentRefreshRate | Out-String); exit 4; }',
            ],
            "architectures": ["32bit", "64bit"],
            "halt_on_failure": True,
            "enabled": True,
            "fatal_exit_code": 4,
        },
    ],
}
