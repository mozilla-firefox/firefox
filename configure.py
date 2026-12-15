# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import itertools
import json
import logging
import os
import pprint
import sys
import textwrap
from collections.abc import Iterable

base_dir = os.path.abspath(os.path.dirname(__file__))
sys.path.insert(0, os.path.join(base_dir, "python", "mach"))
sys.path.insert(0, os.path.join(base_dir, "python", "mozboot"))
sys.path.insert(0, os.path.join(base_dir, "python", "mozbuild"))
sys.path.insert(0, os.path.join(base_dir, "third_party", "python", "packaging"))
sys.path.insert(0, os.path.join(base_dir, "testing", "mozbase", "mozfile"))
sys.path.insert(0, os.path.join(base_dir, "testing", "mozbase", "mozshellutil"))
sys.path.insert(0, os.path.join(base_dir, "third_party", "python", "six"))
sys.path.insert(0, os.path.join(base_dir, "third_party", "python", "looseversion"))
import mozpack.path as mozpath
from mach.site import (
    CommandSiteManager,
    MachSiteManager,
    MozSiteMetadata,
)
from mach.util import resource_marker
from mozbuild.backend.configenvironment import PartialConfigEnvironment
from mozbuild.configure import TRACE, ConfigureSandbox
from mozbuild.pythonutil import iter_modules_in_path
from mozbuild.util import FileAvoidWrite


def main(argv):
    # Check for CRLF line endings.
    with open(__file__) as fh:
        data = fh.read()
        if "\r" in data:
            print(
                "\n ***\n"
                " * The source tree appears to have Windows-style line endings.\n"
                " *\n"
                " * If using Git, Git is likely configured to use Windows-style\n"
                " * line endings.\n"
                " *\n"
                " * To convert the working copy to UNIX-style line endings, run\n"
                " * the following:\n"
                " *\n"
                " * $ git config core.autocrlf false\n"
                " * $ git config core.eof lf\n"
                " * $ git rm --cached -r .\n"
                " * $ git reset --hard\n"
                " *\n"
                " * If not using Git, the tool you used to obtain the source\n"
                " * code likely converted files to Windows line endings. See\n"
                " * usage information for that tool for more.\n"
                " ***",
                file=sys.stderr,
            )
            return 1

    config = {}

    sandbox = ConfigureSandbox(config, os.environ, argv)

    if not sandbox._help:
        # This limitation has mostly to do with GNU make. Since make can't represent
        # variables with spaces without correct quoting and many paths are used
        # without proper quoting, using paths with spaces commonly results in
        # targets or dependencies being treated as multiple paths. This, of course,
        # undermines the ability for make to perform up-to-date checks and makes
        # the build system not work very efficiently. In theory, a non-make build
        # backend will make this limitation go away. But there is likely a long tail
        # of things that will need fixing due to e.g. lack of proper path quoting.
        topsrcdir = os.path.realpath(os.path.dirname(__file__))
        if len(topsrcdir.split()) > 1:
            print(
                "Source directory cannot be located in a path with spaces: %s"
                % topsrcdir,
                file=sys.stderr,
            )
            return 1
        topobjdir = os.path.realpath(os.curdir)
        if len(topobjdir.split()) > 1:
            print(
                "Object directory cannot be located in a path with spaces: %s"
                % topobjdir,
                file=sys.stderr,
            )
            return 1

        if sys.platform == "win32":
            # Long paths cause two kinds of build failures on Windows:
            # 1. Tools like midl.exe do not support paths exceeding MAX_PATH
            #    (260 characters), even with the LongPathsEnabled registry setting.
            # 2. Long source paths repeated across many -I flags can exceed
            #    the CreateProcessW command line limit of 32,767 characters.
            WIN32_MAX_PATH = 260
            LONGEST_KNOWN_OBJDIR_RELATIVE_PATH = 170
            DEFAULT_OBJDIR_NAME_LEN = 28  # /obj-x86_64-pc-windows-msvc/
            max_objdir_len = WIN32_MAX_PATH - LONGEST_KNOWN_OBJDIR_RELATIVE_PATH
            # Account for the default objdir name in the srcdir limit so that
            # a user doesn't fix a srcdir error only to immediately hit the
            # objdir error with the default configuration.
            max_srcdir_len = max_objdir_len - DEFAULT_OBJDIR_NAME_LEN
            if len(topsrcdir) > max_srcdir_len:
                print(
                    f"Source directory path ({topsrcdir}) is "
                    f"{len(topsrcdir)} characters, which exceeds the "
                    f"Windows limit of {max_srcdir_len}.\n"
                    f"Move your source directory to a shorter path "
                    f"(e.g. D:\\mozilla-source\\firefox).",
                    file=sys.stderr,
                )
                return 1
            if len(topobjdir) > max_objdir_len:
                print(
                    f"Object directory path ({topobjdir}) is "
                    f"{len(topobjdir)} characters, which exceeds the "
                    f"Windows limit of {max_objdir_len}.\n"
                    + (
                        "Move your source directory to a shorter path or set "
                        "MOZ_OBJDIR to a shorter absolute path in your mozconfig."
                        if topobjdir.startswith(topsrcdir)
                        else "Set MOZ_OBJDIR to a shorter absolute path in your mozconfig."
                    ),
                    file=sys.stderr,
                )
                return 1

        # Do not allow topobjdir == topsrcdir
        if os.path.samefile(topsrcdir, topobjdir):
            print(
                "  ***\n"
                "  * Building directly in the main source directory is not allowed.\n"
                "  *\n"
                "  * To build, you must run configure from a separate directory\n"
                "  * (referred to as an object directory).\n"
                "  *\n"
                "  * If you are building with a mozconfig, you will need to change your\n"
                "  * mozconfig to point to a different object directory.\n"
                "  ***",
                file=sys.stderr,
            )
            return 1
        with resource_marker("configure", "activate virtualenv"):
            _activate_build_virtualenv()

    clobber_file = "CLOBBER"
    if not os.path.exists(clobber_file):
        # Simply touch the file.
        with open(clobber_file, "a"):
            pass

    if os.environ.get("MOZ_CONFIGURE_TRACE"):
        sandbox._logger.setLevel(TRACE)

    with resource_marker("configure", "read moz.configure"):
        sandbox.include_file(os.path.join(os.path.dirname(__file__), "moz.configure"))
    with resource_marker("configure", "run moz.configure"):
        sandbox.run()

    if sandbox._help:
        return 0

    logging.getLogger("moz.configure").info("Creating config.status")
    with resource_marker("configure", "config.status"):
        js_config = config.copy()
        pwd = os.getcwd()
        try:
            os.makedirs("js/src", exist_ok=True)
            os.chdir("js/src")
            # The build system frontend expects $objdir/js/src/config.status
            # to have $objdir/js/src as topobjdir.
            # We want forward slashes on all platforms.
            js_config["TOPOBJDIR"] += "/js/src"
            ret = config_status(js_config, execute=False, path="js/src/")
            if ret:
                return ret
        finally:
            os.chdir(pwd)
        return config_status(config)


def check_unicode(obj):
    """Recursively check that all strings in the object are unicode strings."""
    if isinstance(obj, dict):
        result = True
        for k, v in obj.items():
            if not check_unicode(k):
                print("%s key is not unicode." % k, file=sys.stderr)
                result = False
            elif not check_unicode(v):
                print("%s value is not unicode." % k, file=sys.stderr)
                result = False
        return result
    if isinstance(obj, bytes):
        return False
    if isinstance(obj, str):
        return True
    if isinstance(obj, Iterable):
        return all(check_unicode(o) for o in obj)
    return True


def config_status(config, execute=True, path=""):
    with resource_marker("configure", f"write {path}config.status files"):
        sanitized_config = write_config_status(config, execute)
    if sanitized_config is None:
        return 1
    if execute:
        with resource_marker("configure", "import mozbuild.config_status"):
            from mozbuild.config_status import config_status

        return config_status(args=[], **sanitized_config)
    return 0


def write_config_status(config, execute):
    # Sanitize config data to feed config.status
    # Ideally, all the backend and frontend code would handle the booleans, but
    # there are so many things involved, that it's easier to keep config.status
    # untouched for now.
    def sanitize_config(v):
        if v is True:
            return "1"
        if v is False:
            return ""
        # Serialize types that look like lists and tuples as lists.
        if not isinstance(v, (bytes, str, dict)) and isinstance(v, Iterable):
            return list(v)
        return v

    sanitized_config = {}
    sanitized_config["substs"] = {
        k: sanitize_config(v)
        for k, v in config.items()
        if k
        not in (
            "DEFINES",
            "TOPSRCDIR",
            "TOPOBJDIR",
            "CONFIG_STATUS_DEPS",
        )
    }
    sanitized_config["defines"] = {
        k: sanitize_config(v) for k, v in config["DEFINES"].items()
    }
    sanitized_config["topsrcdir"] = config["TOPSRCDIR"]
    sanitized_config["topobjdir"] = config["TOPOBJDIR"]
    sanitized_config["mozconfig"] = config.get("MOZCONFIG")

    if not check_unicode(sanitized_config):
        print("Configuration should be all unicode.", file=sys.stderr)
        print("Please file a bug for the above.", file=sys.stderr)
        return None

    # Create config.status. Eventually, we'll want to just do the work it does
    # here, when we're able to skip configure tests/use cached results/not rely
    # on autoconf.
    with open("config.status", "w", encoding="utf-8") as fh:
        fh.write(
            textwrap.dedent(
                """\
            #!%(python)s
            # coding=utf-8
            from mozbuild.configure.constants import *
        """
            )
            % {"python": config["PYTHON3"]}
        )
        for k, v in sorted(sanitized_config.items()):
            fh.write("%s = " % k)
            pprint.pprint(v, stream=fh, indent=4)
        fh.write(
            "__all__ = ['topobjdir', 'topsrcdir', 'defines', 'substs', 'mozconfig']"
        )

        if execute:
            fh.write(
                textwrap.dedent(
                    """
                if __name__ == '__main__':
                    from mozbuild.config_status import config_status
                    args = dict([(name, globals()[name]) for name in __all__])
                    config_status(**args)
            """
                )
            )

    partial_config = PartialConfigEnvironment(config["TOPOBJDIR"])
    partial_config.write_vars(sanitized_config)

    mach_env = {
        "topobjdir": sanitized_config["topobjdir"],
        "topsrcdir": sanitized_config["topsrcdir"],
        "defines": dict(sanitized_config["defines"]),
        "substs": dict(sanitized_config["substs"]),
    }
    # Write config.status.json for fast Gradle configuration.
    with FileAvoidWrite("config.status.json") as fh:
        fh.write(json.dumps(mach_env, indent=2, sort_keys=True))

    # Write out a file so the build backend knows to re-run configure when
    # relevant Python changes. Use FileAvoidWrite to only write if the
    # deps_content has changed to avoid invalidating Gradle's configuration cache
    with FileAvoidWrite("config_status_deps.in") as fh:
        for f in sorted(
            itertools.chain(
                config["CONFIG_STATUS_DEPS"],
                iter_modules_in_path(config["TOPOBJDIR"], config["TOPSRCDIR"]),
            )
        ):
            fh.write("%s\n" % mozpath.normpath(f))

    # Other things than us are going to run this file, so we need to give it
    # executable permissions.
    os.chmod("config.status", 0o755)
    return sanitized_config


def _activate_build_virtualenv():
    """Ensure that the build virtualenv is activated

    configure.py may be executed through Mach, or via "./configure, make".
    In the first case, the build virtualenv should already be activated.
    In the second case, we're likely being executed with the system Python, and must
    prepare the virtualenv and activate it ourselves.
    """

    version = ".".join(str(i) for i in sys.version_info[0:3])
    print(f"Using Python {version} from {sys.executable}")

    active_site = MozSiteMetadata.from_runtime()
    if active_site and active_site.site_name == "build":
        # We're already running within the "build" virtualenv, no additional work is
        # needed.
        return

    # We're using the system python (or are nested within a non-build mach-managed
    # virtualenv), so we should activate the build virtualenv as expected by the rest of
    # configure.

    topsrcdir = os.path.realpath(os.path.dirname(__file__))

    from mach.util import get_state_dir as _get_state_dir
    from mach.util import get_virtualenv_base_dir

    def get_state_dir():
        return _get_state_dir(specific_to_topsrcdir=True, topsrcdir=topsrcdir)

    mach_site = MachSiteManager.from_environment(topsrcdir, get_state_dir)
    mach_site.activate()

    build_site = CommandSiteManager.from_environment(
        topsrcdir,
        get_state_dir,
        "build",
        get_virtualenv_base_dir(topsrcdir),
    )
    if not build_site.ensure():
        print("Created Python 3 virtualenv")
    build_site.activate()


if __name__ == "__main__":
    sys.exit(main(sys.argv))
