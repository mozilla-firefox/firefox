# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Runs Raptor on more than one build.

The builds are tested by the same task, on the same machine: the build of the
push the task belongs to, and the extra builds that are installed next to it.
An extra build comes from the installer that is given for it, or is found by
the task.

The detect modes are what tests more than one build at the moment, they compare
the build being tested against a base build.
"""

import os
from pathlib import Path

from mozharness.base.log import FATAL
from mozharness.mozilla.testing.raptor import Raptor
from mozharness.mozilla.testing.raptor_detect import (
    DetectBaseBuildFinder,
    NoPreviousRunError,
)

# The extra builds that can be tested: what finds the one to use when no
# installer is given for it, and the Raptor option its binary is given with.
EXTRA_BUILDS = {
    "base": {
        "finder": DetectBaseBuildFinder,
        "raptor_option": "--base-binary",
    },
}

# The directory that builds are installed in
EXTRA_BUILDS_DIR = "extra-builds"

# The name of the directory that the build being tested is installed in. This is next
# to the extra builds to handle bug 2104869.
MAIN_BUILD = "main"

# The extra builds that the detect modes compare the build being tested against.
DETECT_BUILDS = ("base",)

# Holds mozdetect, which compares the builds of a detect mode, and the pins of
# what it depends on.
DETECT_REQUIREMENTS = "requirements-detect.txt"

# The configs that profile the browser with something else than the Gecko
# profiler.
PROFILING_CONFIGS = ("etw_profile", "samply_profile", "perf_profile")


class RaptorMultiBuild(Raptor):
    """
    Install and run Raptor tests on more than one build
    """

    config_options = Raptor.config_options + [
        [
            ["--extra-build"],
            {
                "action": "append",
                "dest": "extra_builds",
                "default": None,
                "metavar": "NAME[=INSTALLER_URL]",
                "help": "An extra build to test along with the build being tested, "
                f"one of: {', '.join(EXTRA_BUILDS)}. It's installed from the "
                "installer at the URL. Without a URL, the build is found by the "
                "task. The task fails if the build can't be found, or downloaded. "
                "Only used along with a detect mode.",
            },
        ],
        [
            ["--detect-mode"],
            {
                "dest": "detect_mode",
                "default": None,
                "help": "Run each test on a base build as well as on the build "
                "being tested, and compare the two. The mode is how the two "
                "builds are run, one of the --detect-mode choices of Raptor. On "
                "try, the base build is the closest autoland or mozilla-central "
                "build to the base revision of the push. Elsewhere, it's the "
                "build that the task tested the last time it ran successfully on "
                "an earlier push, the first run of a task has none and runs "
                "without the mode. Use `--extra-build base=INSTALLER_URL` for "
                "another one. Also set with MOZ_RAPTOR_DETECT_MODE. Only available "
                "for Firefox desktop.",
            },
        ],
    ]

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        # The binary of each of the extra builds that were installed.
        self.extra_binaries = {}

    def query_detect_mode(self):
        """Returns the detect mode to use.

        None if there isn't one, they are only available for Firefox desktop,
        and when the browser isn't profiled.
        """
        mode = self.config.get("detect_mode") or os.environ.get(
            "MOZ_RAPTOR_DETECT_MODE"
        )
        if not mode or self.app != "firefox":
            return None
        # A task can be run again with a profiler by an action, after the
        # tasks that use one were kept from using a detect mode.
        if self.gecko_profile or any(
            self.config.get(name) for name in PROFILING_CONFIGS
        ):
            return None
        return mode

    def query_extra_builds(self):
        """Returns the extra builds to test, they are only tested when a
        detect mode is used.

        :return dict: The URL of the installer of each of the builds, None for
            the ones that have to be found.
        """
        builds = {}
        for build in self.config.get("extra_builds") or []:
            name, _, installer_url = build.partition("=")
            builds[name] = installer_url or None

        unknown = sorted(set(builds) - set(EXTRA_BUILDS))
        if unknown:
            self.fatal(
                f"Unknown extra builds: {', '.join(unknown)}. "
                f"Use any of: {', '.join(EXTRA_BUILDS)}"
            )

        # Raptor has no use for the binary of an extra build without a mode.
        if not self.query_detect_mode():
            return {}
        for name in DETECT_BUILDS:
            builds.setdefault(name, None)
        return builds

    def create_virtualenv(self, **kwargs):
        super().create_virtualenv(**kwargs)
        if self.query_detect_mode() and not self.is_python_package_installed(
            "mozdetect"
        ):
            self.install_module(
                requirements=[str(Path(self.raptor_path, DETECT_REQUIREMENTS))]
            )

    def query_abs_dirs(self):
        dirs = super().query_abs_dirs()
        if self.config.get("detect_mode") or os.environ.get("MOZ_RAPTOR_DETECT_MODE"):
            dirs["abs_app_install_dir"] = str(
                Path(dirs["abs_work_dir"], EXTRA_BUILDS_DIR, MAIN_BUILD, "application")
            )
        return dirs

    def install(self):
        super().install()
        for name, installer_url in self.query_extra_builds().items():
            self.install_extra_build(name, installer_url)

    def raptor_options(self, args=None, **kw):
        options = super().raptor_options(args=args, **kw)
        for name, binary in self.extra_binaries.items():
            options.extend([EXTRA_BUILDS[name]["raptor_option"], binary])
        # A detect mode is only used when the builds it compares are there.
        mode = self.query_detect_mode()
        if mode and all(name in self.extra_binaries for name in DETECT_BUILDS):
            options.extend(["--detect-mode", mode])
        return options

    def install_extra_build(self, name, installer_url=None):
        """Installs an extra build next to the build being tested.

        :param str name: The name of the build.
        :param str installer_url: The URL of its installer. Without one, the
            build to install is looked for.
        """
        if not installer_url:
            try:
                build = EXTRA_BUILDS[name]["finder"](
                    os.environ.get("TASK_ID"),
                    self.installer_url,
                    root_url=os.environ.get("TASKCLUSTER_ROOT_URL"),
                    log=self.info,
                ).find()
            except NoPreviousRunError as e:
                # The task would never have a successful run to take a build
                # from if its first run failed.
                self.warning(f"Not testing the {name} build: {e}")
                self.info(f"TinderboxPrint: {name} build<br/>not tested")
                return
            except Exception as e:
                self.fatal(f"The {name} build could not be found: {e}")
            installer_url = build["installer_url"]
            if not build.get("exact", True):
                self.warning(
                    f"The {name} build is not a build of the revision that was "
                    "looked for. The results also hold what changed between the two."
                )

        build_dir = Path(self.query_abs_dirs()["abs_work_dir"], EXTRA_BUILDS_DIR, name)
        installer_path = self.download_file(
            installer_url, parent_dir=str(build_dir), error_level=FATAL
        )

        self.extra_binaries[name] = self.install_app(
            app=self.config.get("application"),
            target_dir=str(build_dir / "application"),
            installer_path=str(Path(installer_path).resolve()),
        )
        self.info(f"Installed the {name} build: {self.extra_binaries[name]}")
