# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import sys
from pathlib import Path

import mozharness

external_tools_path = str(
    Path(
        os.path.abspath(Path(mozharness.__file__).parent.parent),
        "external_tools",
    )
)

config = {
    "virtualenv_path": "venv",
    "exes": {
        "python": sys.executable,
        "hg": str(Path(os.environ["PROGRAMFILES"], "Mercurial", "hg")),
    },
    "download_symbols": "ondemand",
    "default_actions": [
        "clobber",
        "download-and-extract",
        "create-virtualenv",
        "install",
        "run-tests",
    ],
}
