# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""
Superclass to handle profiling in Raptor-Browsertime.
"""

import gzip
import json
import os
import platform
import subprocess
import zipfile
from pathlib import Path

import mozfile
import mozversion
from logger.logger import RaptorLogger
from mozgeckoprofiler import source_path_mapping_args

here = Path(__file__).resolve().parent
LOG = RaptorLogger(component="raptor-profiling")
import tempfile


def _profile_name_parts(profile_path):
    """Split a name like geckoProfile-2.json.gz into ("2", ".json.gz")."""
    number, dot, extension = Path(profile_path).name.split("-")[-1].partition(".")
    return number, dot + extension


def _profile_archive_path(test_config, profile_info, suffix=None):
    """Build the in-archive path of a profile.

    suffix states the archived profile's own compression, e.g. ".json" for a
    profile that was symbolicated into plain JSON. When it is None the
    extension of the collected profile is kept as-is.
    """
    test_type = test_config.get("type", "pageload")
    test_run_type = (
        "{}-{}".format(test_type, profile_info["type"])
        if test_type == "pageload"
        else test_type
    )
    folder_name = f"{test_config['name']}-{test_run_type}"
    number, extension = _profile_name_parts(profile_info["path"])
    if "iteration" in profile_info:
        number = str(profile_info["iteration"])
    iteration = number + (extension if suffix is None else suffix)
    if test_type == "pageload" and profile_info["type"] == "cold":
        iteration_type = "browser-cycle"
    elif profile_info["type"] == "warm":
        iteration_type = "page-cycle"
    else:
        iteration_type = "iteration"
    profile_name = "-".join([iteration_type, iteration])
    return str(Path(folder_name, profile_name))


def _profile_archive_paths(test_config, profiles, suffixes=None):
    if suffixes is None:
        suffixes = [None] * len(profiles)
    archive_paths = [
        _profile_archive_path(test_config, profile_info, suffix)
        for profile_info, suffix in zip(profiles, suffixes)
    ]
    has_collisions = len(set(archive_paths)) != len(archive_paths)
    used_archive_paths = set()
    resolved_archive_paths = []

    for profile_info, base_archive_path in zip(profiles, archive_paths):
        path_in_zip = base_archive_path
        if has_collisions:
            folder_name = str(Path(base_archive_path).parent)
            profile_name = Path(base_archive_path).name
            alias = Path(profile_info["path"]).parent.parent.name
            path_in_zip = str(Path(folder_name, alias, profile_name))
            dedup_index = 2
            while path_in_zip in used_archive_paths:
                path_in_zip = str(
                    Path(folder_name, f"{alias}-{dedup_index}", profile_name)
                )
                dedup_index += 1
        used_archive_paths.add(path_in_zip)
        resolved_archive_paths.append(path_in_zip)

    return resolved_archive_paths


# Written into the custom-car toolchain artifact by build-custom-car.sh.
CHROMIUM_REVISION_FILE = "chromium_revision.txt"


def _build_info_args(app, binary):
    """Return the profiler-edit arguments that record which build was profiled.

    Profiles that samply imports, such as ETW traces, have no build ID and no
    link to the commit the browser was built from. Missing information is
    left out, so that it never fails the post-processing.
    """
    if not binary:
        return []

    if app == "firefox":
        try:
            info = mozversion.get_version(binary=binary)
        except Exception as e:
            LOG.warning(f"Failed to read the build info of {binary}: {e}")
            return []
        args = []
        build_id = info.get("application_buildid")
        if build_id:
            args.extend(["--set-build-id", build_id])
        repo = info.get("application_repository")
        changeset = info.get("application_changeset")
        if repo and changeset and repo.startswith(("https://", "http://")):
            # The same URL as MOZ_SOURCE_URL, see build/variables.py.
            rev_path = "/rev/" if "hg.mozilla.org" in repo else "/commit/"
            args.extend(["--set-source-url", f"{repo}{rev_path}{changeset}"])
        return args

    if app == "custom-car":
        # The artifact unpacks into a "chromium" directory, which holds the
        # revision file and, a few levels down, the binary.
        chromium_dir = next(
            (d for d in Path(binary).parents if d.name == "chromium"), None
        )
        revision_file = chromium_dir / CHROMIUM_REVISION_FILE if chromium_dir else None
        if revision_file and revision_file.is_file():
            try:
                revision = revision_file.read_text(encoding="utf-8").strip()
            except (OSError, UnicodeDecodeError) as e:
                LOG.warning(f"Failed to read {revision_file}: {e}")
                return []
            if revision:
                return [
                    "--set-source-url",
                    f"https://chromium.googlesource.com/chromium/src/+/{revision}",
                ]
        LOG.info(f"No Chromium revision found for {binary}")
        return []

    return []


class RaptorProfiling:
    """
    Superclass for handling profiling for Firefox and Chrome applications.
    """

    def __init__(
        self, upload_dir, raptor_config, test_config, source_path_mappings=None
    ):
        """
        source_path_mappings is a list of dicts with "urlPrefix" and "localPath"
        keys, mapping URL prefixes to the local directories they were served
        from. The JS sources found there, and their source maps, are embedded
        into the profile.
        """
        self.upload_dir = upload_dir
        self.raptor_config = raptor_config
        self.test_config = test_config
        self.source_path_mappings = source_path_mappings
        self.profile = None
        # Profilers such as SamplyProfile replace the binary in raptor_config
        # with a wrapper while they run.
        self.profiled_binary = raptor_config.get("binary")
        # Create a temporary directory into which the tests can put
        # their profiles. These files will be assembled into one big
        # zip file later on, which is put into the MOZ_UPLOAD_DIR.
        self.temp_profile_dir = tempfile.mkdtemp()

    def _open_profile_file(self, profile_path):
        """Open a profile file given a path and return the contents."""
        if profile_path.endswith(".gz"):
            with gzip.open(profile_path, "r") as profile_file:
                profile = json.load(profile_file)
        else:
            with open(profile_path, encoding="utf-8") as profile_file:
                profile = json.load(profile_file)
        return profile

    def collect_profiles(self):
        """Collect and return all profile files"""

        def __get_test_type():
            """Returns the type of test that was run.

            For benchmark/scenario tests, we return those specific types,
            but for pageloads we return cold or warm depending on the --cold
            flag or the test's cold setting.
            """
            if self.test_config.get("type", "pageload") not in (
                "benchmark",
                "scenario",
            ):
                cold = self.raptor_config.get("cold") or self.test_config.get("cold")
                return "cold" if cold else "warm"
            else:
                return self.test_config.get("type", "benchmark")

        res = []
        if self.raptor_config.get("browsertime"):
            topdir = self.raptor_config.get("browsertime_result_dir")

            # Get the browsertime.json file along with the cold/warm splits
            # if they exist from a chimera test
            results = {"main": None, "cold": None, "warm": None}
            profiling_dir = Path(topdir, "profiling")
            result_dir = profiling_dir if self._is_extra_profiler_run else Path(topdir)

            if not result_dir.is_dir():
                # Result directory not found. Return early. Caller will decide
                # if this should throw an error or not.
                LOG.info("Could not find the result directory.")
                return []
            for entry in result_dir.iterdir():
                filename = entry.name
                if filename == "browsertime.json":
                    results["main"] = entry
                elif filename == "cold-browsertime.json":
                    results["cold"] = entry
                elif filename == "warm-browsertime.json":
                    results["warm"] = entry
                if all(results.values()):
                    break

            if not any(results.values()):
                if self._is_extra_profiler_run:
                    LOG.info(
                        "Could not find any browsertime result JSONs in the artifacts "
                        " for the extra profiler run"
                    )
                    return []
                else:
                    raise Exception(
                        "Could not find any browsertime result JSONs in the artifacts"
                    )

            profile_locations = []
            if self.raptor_config.get("chimera", False):
                if results["warm"] is None or results["cold"] is None:
                    if self._is_extra_profiler_run:
                        LOG.info(
                            "The test ran in chimera mode but we found no cold "
                            "and warm browsertime JSONs. Cannot collect profiles. "
                            "Failing silently because this is an extra profiler run."
                        )
                        return []
                    else:
                        raise Exception(
                            "The test ran in chimera mode but we found no cold "
                            "and warm browsertime JSONs. Cannot collect profiles."
                        )
                profile_locations.extend([
                    ("cold", results["cold"]),
                    ("warm", results["warm"]),
                ])
            else:
                # When we don't run in chimera mode, it means that we
                # either ran a benchmark, scenario test or separate
                # warm/cold pageload tests.
                profile_locations.append((
                    __get_test_type(),
                    results["main"],
                ))

            for testtype, results_json in profile_locations:
                with open(results_json, encoding="utf-8") as f:
                    data = json.load(f)
                results_dir = Path(results_json).parent
                for page_index, entry in enumerate(data):
                    try:
                        for rel_profile_path in entry["files"][
                            self.profile_entry_string
                        ]:
                            profile_info = {
                                "path": str(results_dir / rel_profile_path),
                                "type": testtype,
                            }
                            # Benchmarks and scenarios run every page cycle in
                            # each browser cycle, and browsertime.json has one
                            # entry per page cycle, so number the profiles in
                            # the order they were recorded.
                            browser_cycle, _ = _profile_name_parts(rel_profile_path)
                            if (
                                testtype in ("benchmark", "scenario")
                                and len(data) > 1
                                and browser_cycle.isdigit()
                            ):
                                profile_info["iteration"] = (
                                    (int(browser_cycle) - 1) * len(data)
                                    + page_index
                                    + 1
                                )
                            res.append(profile_info)
                    except KeyError:
                        if self._is_extra_profiler_run:
                            LOG.info("Failed to find profiles for extra profiler run.")
                        else:
                            LOG.error("Failed to find profiles.")
        else:
            # Legacy non-browsertime path (browsertime is always used now):
            # profiles are read from the self.temp_profile_dir directory
            for profile in Path(self.temp_profile_dir).iterdir():
                res.append({
                    "path": str(profile),
                    "type": __get_test_type(),
                })

        LOG.info(f"Found {len(res)} profiles: {res}")
        return res

    def post_process_profiles(self):
        """Process profiles with profiler-edit and return the processed profile paths."""

        def _edit_profile(
            input_profile=None,
            output_profile=None,
            name=None,
            labels=False,
            compact=False,
            profiler_edit_args=None,
        ):
            if self.raptor_config.get("run_local"):
                toolchain_dir = Path(
                    os.environ.get("MOZBUILD_STATE_PATH", Path.home() / ".mozbuild")
                )
            else:
                toolchain_dir = Path(os.environ.get("MOZ_FETCHES_DIR", ""))

            profiler_edit = toolchain_dir / "profiler-node-tools" / "profiler-edit.js"

            if platform.system() == "Windows":
                node = toolchain_dir / "node" / "node.exe"
            else:
                node = toolchain_dir / "node" / "bin" / "node"

            if not node.is_file():
                raise FileNotFoundError(f"Node executable not found at {node}")

            if not profiler_edit.is_file():
                raise FileNotFoundError(f"profiler-edit not found at {profiler_edit}")

            if input_profile is None:
                input_profile = self.profile

            if input_profile is None:
                raise ValueError("No input profile specified.")

            if output_profile is None:
                raise ValueError("No output profile path specified.")

            input_profile = Path(input_profile)
            output_profile = Path(output_profile)

            if not input_profile.is_file():
                raise FileNotFoundError(f"Input profile not found: {input_profile}")

            profiler_edit_cmd = [
                str(node),
                "--max-old-space-size=8192",  # Avoid node heap limit problems when post-processing
                str(profiler_edit),
                "-i",
                str(input_profile),
                "-o",
                str(output_profile),
            ]

            if profiler_edit_args is None:
                profiler_edit_args = []

            if labels:
                browser_labels_toml = (
                    Path(__file__).resolve().parent / "browser_function_labels.toml"
                )
                profiler_edit_args.extend([
                    "--insert-label-frames",
                    str(browser_labels_toml),
                ])

            if compact:
                profiler_edit_args.append(
                    "--only-keep-threads-with-markers-matching=-async,-sync"
                )
                profiler_edit_args.append("--merge-non-overlapping-threads-by-name")

            if name:
                profiler_edit_args.extend(["--set-name", name])

            profiler_edit_cmd.extend(profiler_edit_args)

            LOG.info(f"Running: {' '.join(profiler_edit_cmd)}")
            result = subprocess.run(
                profiler_edit_cmd,
                check=False,
                capture_output=True,
                text=True,
            )
            for line in result.stdout.splitlines():
                LOG.info(f"profiler-edit stdout: {line}")
            for line in result.stderr.splitlines():
                LOG.info(f"profiler-edit stderr: {line}")
            if result.returncode != 0:
                raise RuntimeError(
                    f"profiler-edit exited with code {result.returncode}"
                )
            if not output_profile.exists():
                raise RuntimeError(
                    f"profiler-edit did not produce a profile at {output_profile}"
                )

        if self.profile.exists():
            cycles = self.test_config.get("browser_cycles", "")
            browser_cycles = f"{cycles}x" if cycles else ""
            test_name = self.test_config.get("name", "test")

            profiles = []

            profile_configs = [
                {
                    "suffix": "compact",
                    "name_suffix": "(with labels, combined main threads)",
                    "labels": True,
                    "compact": True,
                },
                {
                    "suffix": "raw_all_processes",
                    "name_suffix": "(all processes)",
                },
                {
                    "suffix": "all_processes",
                    "name_suffix": "(with labels, all processes)",
                    "labels": True,
                },
            ]

            build_info_args = _build_info_args(
                self.raptor_config.get("app"), self.profiled_binary
            )

            with source_path_mapping_args(self.source_path_mappings) as mapping_args:
                for config in profile_configs:
                    output_profile_path = (
                        self.upload_dir
                        / f"profile_{test_name}_{config['suffix']}.jslb.gz"  # .jslb.gz should be more space-efficient than .json.gz
                    )
                    _edit_profile(
                        output_profile=output_profile_path,
                        name=f"{test_name.capitalize()} {browser_cycles} {config['name_suffix']}",
                        labels=config.get("labels", False),
                        compact=config.get("compact", False),
                        profiler_edit_args=list(mapping_args) + build_info_args,
                    )
                    LOG.info(
                        f"Created {output_profile_path.name} ({output_profile_path.stat().st_size} bytes)"
                    )
                    profiles.append(output_profile_path)

            self.profile.unlink(missing_ok=True)
            self.profile = None

            return profiles

        raise FileNotFoundError(
            f"Profile post-process failed. Unprocessed profile not found: {self.profile}"
        )

    def archive(self, profiles):
        """Archive profile file(s) into a zip file."""
        if not profiles:
            raise ValueError("No profile(s) to archive")

        test_name = self.test_config.get("name", "test")
        archive_path = self.upload_dir / f"profiles_{test_name}.zip"

        try:
            mode = zipfile.ZIP_DEFLATED
        except RuntimeError:
            mode = zipfile.ZIP_STORED

        with zipfile.ZipFile(archive_path, "w", mode) as zipf:
            for profile in profiles:
                profile_path = Path(profile)
                if not profile_path.is_file():
                    LOG.warning(f"Profile not found, skipping: {profile_path}")
                    continue
                zipf.write(profile_path, arcname=profile_path.name)
                LOG.info(f"Added to archive: {profile_path.name}")

        LOG.info(
            f"Archive created successfully: {archive_path} ({archive_path.stat().st_size} bytes)"
        )
        return archive_path

    def clean(self):
        """Clean up temp profile directory created during initialization."""
        if self.temp_profile_dir and Path(self.temp_profile_dir).exists():
            mozfile.remove(self.temp_profile_dir)
