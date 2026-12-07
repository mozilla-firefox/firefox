# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import socket
import sys
from pathlib import Path

PYTHON = sys.executable
VENV_PATH = str(Path(os.getcwd(), "venv"))

config = {
    "log_name": "talos",
    "installer_path": "installer.exe",
    "virtualenv_path": VENV_PATH,
    "exes": {
        "python": PYTHON,
        "hg": str(Path(os.environ["PROGRAMFILES"], "Mercurial", "hg")),
    },
    "title": socket.gethostname().split(".")[0],
    "default_actions": [
        "populate-webroot",
        "create-virtualenv",
        "install",
        "run-tests",
    ],
    "tooltool_cache": os.environ["TOOLTOOL_CACHE"],
}
