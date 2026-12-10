# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Writes the install-firefox.sh that linux.firefox.com publishes: the source
# tree's, with the desktop entry the deb and rpm packages ship, in all their
# locales. Run from the top of the source tree:
#   ./mach python --virtualenv repackage-desktop-file \
#       browser/installer/linux/script/build-install-script.py OUTPUT

import argparse
import logging
import os
import re
import tempfile

from mozbuild.repackaging import desktop_file

SCRIPT = os.path.join(os.path.dirname(__file__), "install-firefox.sh")
BEGIN = "# BEGIN GENERATED DESKTOP ENTRY (build-install-script.py)\n"
END = "# END GENERATED DESKTOP ENTRY\n"

# Placeholders that tarball_desktop_entry() in install-firefox.sh replaces.
BUILD_VARIABLES = {
    "PKG_NAME": "@EXEC@",
    "Icon": "@ICON@",
    "REMOTING_NAME": "@WMCLASS@",
}
# The translations of linuxDesktopEntry.ftl only use -brand-shortcut-name and
# -brand-full-name. The other terms of brand.ftl are defined so that a
# translation using one still resolves, though Nightly's and Developer
# Edition's short names differ from their shortcut names.
BRAND_FTL = """\
-brand-shorter-name = @BRAND_SHORTCUT_NAME@
-brand-short-name = @BRAND_SHORTCUT_NAME@
-brand-shortcut-name = @BRAND_SHORTCUT_NAME@
-brand-full-name = @BRAND_FULL_NAME@
-brand-product-name = Firefox
-vendor-short-name = Mozilla
"""


def log(level, action, params, fmt):
    logging.log(level, fmt.format(**params))


def generate():
    from fluent.runtime.fallback import FluentLocalization, FluentResourceLoader

    with tempfile.TemporaryDirectory() as brand_dir:
        brand_ftl = os.path.join(brand_dir, "brand.ftl")
        with open(brand_ftl, "w") as f:
            f.write(BRAND_FTL)
        return desktop_file.generate_browser_desktop_entry_file_text(
            log,
            BUILD_VARIABLES,
            "firefox",
            "release",
            FluentLocalization,
            FluentResourceLoader,
            brand_ftl,
        )


def printf_escaped(entry):
    """Escapes the non-ASCII bytes and backslashes of entry for printf's %b.
    linux.firefox.com serves install-firefox.sh without a charset, otherwise
    non-ASCII characters show as mojibake to people reading it."""
    return "".join(
        chr(byte) if byte < 0x80 and byte != ord("\\") else f"\\0{byte:03o}"
        for byte in entry.encode("utf-8")
    )


def with_desktop_entry(script, entry):
    """Returns script with entry as the output of tarball_desktop_entry_template."""
    entry = printf_escaped(entry)
    block = f"{BEGIN}    cat <<'DESKTOPEOF'\n{entry.rstrip()}\nDESKTOPEOF\n    {END}"
    script, count = re.subn(
        re.escape(BEGIN) + r".*?" + re.escape(END),
        lambda _: block,
        script,
        flags=re.DOTALL,
    )
    if count != 1:
        raise ValueError(f"Expected one generated block in {SCRIPT}, found {count}")
    return script


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", help="Path of the install-firefox.sh to write")
    args = parser.parse_args()
    with open(SCRIPT, encoding="utf-8") as f:
        script = with_desktop_entry(f.read(), generate())
    with open(args.output, "w", encoding="utf-8") as f:
        f.write(script)


if __name__ == "__main__":
    main()
