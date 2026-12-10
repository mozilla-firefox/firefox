# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import importlib.util
import os

import buildconfig
import mozunit
import pytest

from mozbuild.repackaging import desktop_file

SCRIPT_DIR = os.path.join(
    buildconfig.topsrcdir, "browser", "installer", "linux", "script"
)


@pytest.fixture
def builder():
    spec = importlib.util.spec_from_file_location(
        "build_install_script", os.path.join(SCRIPT_DIR, "build-install-script.py")
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def script():
    with open(os.path.join(SCRIPT_DIR, "install-firefox.sh"), encoding="utf-8") as f:
        return f.read()


def template(script):
    """Returns the body of tarball_desktop_entry_template in script."""
    start = script.index("tarball_desktop_entry_template() {\n")
    return script[start : script.index("\n}\n", start)]


def test_with_desktop_entry(builder, script):
    # The packages' entry without translations, which need the l10n repository.
    lines = desktop_file._generate_browser_desktop_entry(builder.BUILD_VARIABLES, {})
    lines += [
        "Name[fr]=Nouvelle fenêtre",
        "Comment[yy]=a\\b",
    ]
    built = builder.with_desktop_entry(script, "\n".join(lines))

    assert built.isascii()
    body = template(built)
    assert "    cat <<'DESKTOPEOF'\n[Desktop Entry]\nVersion=1.0\n" in body
    assert "\nExec=@EXEC@ %u\n" in body
    assert "\nName[fr]=Nouvelle fen\\0303\\0252tre\n" in body
    assert "\nComment[yy]=a\\0134b\n" in body
    assert built.replace(body, "") == script.replace(template(script), "")


def test_with_desktop_entry_needs_the_block(builder):
    with pytest.raises(ValueError):
        builder.with_desktop_entry("#!/bin/sh\n", "[Desktop Entry]")


if __name__ == "__main__":
    mozunit.main()
