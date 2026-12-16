#!/usr/bin/env python3
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
#
# Check that the flags in nss-static.pc are enough to link a program against a
# static build of NSS, given the dist directory of that build.
#
# This test forces the use of GNU ld since GNU ld makes only one pass over each
# archive, unlike lld and ld64, which resolve references between archives in
# any order and so wouldn't notice a problem.

import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

INIT_PROGRAM = """\
#include <nss.h>

int
main(void)
{
    if (NSS_NoDB_Init(NULL) != SECSuccess) {
        return 1;
    }
    return NSS_Shutdown() == SECSuccess ? 0 : 1;
}
"""


def pkg_config(package, *args):
    out = subprocess.check_output(["pkg-config"] + list(args) + [package], text=True)
    return shlex.split(out)


def library_names(package):
    return {"lib" + flag[2:] for flag in pkg_config(package, "--libs-only-l")}


def exported_symbols(lib_dir, libraries):
    if not libraries:
        raise SystemExit("nss.pc lists no NSS libraries")
    symbols = set()
    for name in sorted(libraries):
        library = lib_dir / (name + ".so")
        out = subprocess.check_output(
            ["nm", "-D", "-P", "--defined-only", "--without-symbol-versions", library],
            text=True,
        )
        rows = map(str.split, out.splitlines())
        # ELF version nodes appear as absolute symbols.
        exports = {symbol for symbol, kind, *_ in rows if kind != "A"}
        if not exports:
            raise SystemExit(f"{library} has no exported symbols")
        symbols.update(exports)
    return sorted(symbols)


def check_no_shared_nss(program, shared_nss):
    out = subprocess.check_output(
        ["llvm-readobj", "--elf-output-style=JSON", "--needed-libs", program]
    )
    for dependency in json.loads(out)[0]["NeededLibraries"]:
        if Path(dependency).name.split(".")[0] in shared_nss:
            raise SystemExit(
                f"{program.name} links against shared NSS library {dependency}"
            )


def main():
    dist = Path(sys.argv[1]).resolve()
    lib_dir = dist / (dist / "latest").read_text().strip() / "lib"
    os.environ["PKG_CONFIG_PATH"] = str(lib_dir / "pkgconfig")
    cflags = pkg_config("nss-static", "--cflags")
    libs = pkg_config("nss-static", "--libs", "--static")
    # Without --no-as-needed, a shared library that no object file refers to
    # would be left out of DT_NEEDED, and check_no_shared_nss wouldn't see it.
    cc = shlex.split(os.environ.get("CC") or "cc")
    cc += ["-fuse-ld=bfd", "-Wl,--no-as-needed"]

    nspr = library_names("nspr")
    symbols = exported_symbols(lib_dir, library_names("nss") - nspr)
    shared_nss = {lib.stem for lib in lib_dir.glob("lib*.so") if lib.stem not in nspr}

    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        # A program that needs little of NSS pulls in only part of each archive
        # as the linker passes over it, so this fails if the archives refer to
        # one another in a way that a single pass doesn't resolve.
        init = work / "init"
        init_c = work / "init.c"
        init_c.write_text(INIT_PROGRAM)
        subprocess.check_call(cc + ["-o", init] + cflags + [init_c] + libs)
        check_no_shared_nss(init, shared_nss)

        # One that needs all of it fails if an archive is missing.
        required = work / "exports.rsp"
        required.write_text("".join(f"--require-defined={s}\n" for s in symbols))
        exports = work / "exports"
        subprocess.check_call(
            cc + ["-o", exports] + cflags + [init_c, f"-Wl,@{required}"] + libs
        )
        check_no_shared_nss(exports, shared_nss)


if __name__ == "__main__":
    main()
