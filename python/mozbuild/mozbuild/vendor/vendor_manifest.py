# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, # You can obtain one at http://mozilla.org/MPL/2.0/.

import functools
import glob
import logging
import os
import re
import shutil
import stat
import sys
import tarfile
import tempfile
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict

import buildconfig
import mozfile
import mozpack.path as mozpath

from mozbuild.base import MozbuildObject
from mozbuild.vendor.host_base import TagNotFound
from mozbuild.vendor.moz_yaml import (
    get_stages,
    load_moz_yaml,
    stage_commit_message,
    stage_patch_patterns,
)
from mozbuild.vendor.rewrite_mozbuild import (
    MozBuildFileAlreadyListedException,
    MozBuildFileNotListedException,
    MozBuildRewriteException,
    add_file_to_moz_build_file,
    moz_build_mentions_file,
    remove_file_from_moz_build_file,
)

DEFAULT_EXCLUDE_FILES = [".git*", ".git*/**", "**/.cvsignore"]
DEFAULT_KEEP_FILES = ["**/moz.build", "**/moz.yaml", "**/LICENSE-NOTICE.txt"]
DEFAULT_INCLUDE_FILES = []


def iglob_hidden(*args, **kwargs):
    # glob._ishidden exists from 3.5 up to 3.12 (and beyond?)
    old_ishidden = glob._ishidden
    glob._ishidden = lambda x: False
    try:
        yield from glob.iglob(*args, **kwargs)
    finally:
        glob._ishidden = old_ishidden


def throwe():
    raise Exception


def _replace_in_file(file, pattern, replacement, regex=False):
    def replacer(matchobj: re.Match):
        if matchobj.group(0) == replacement:
            print(f"WARNING: {action} replaced '{matchobj.group(0)}' with same.")
        return replacement

    with open(file) as f:
        contents = f.read()

    action = "replace-in-file-regex"
    if not regex:
        pattern = re.escape(pattern)
        action = "replace-in-file"

    newcontents, count = re.subn(pattern, replacer, contents)
    if count < 1:
        raise Exception(
            f"{action} could not find '{pattern}' in {file} to replace with '{replacement}'."
        )

    with open(file, "w") as f:
        f.write(newcontents)


def list_of_paths_to_readable_string(paths):
    # From https://stackoverflow.com/a/41578071
    dic = defaultdict(list)
    for item in paths:
        if os.path.isdir(item):  # To check path is a directory
            _ = dic[item]  # will set default value as empty list
        else:
            path, file = os.path.split(item)
            dic[path].append(file)

    final_string = "["
    for key, val in dic.items():
        if len(val) == 0:
            final_string += key + ", "
        elif len(val) < 3:
            final_string += ", ".join([os.path.join(key, v) for v in val]) + ", "
        elif len(val) < 10:
            final_string += (
                f"{len(val)} items in {key}: {', '.join(val[0:-1])} and {val[-1]}, "
            )
        else:
            final_string += f"{len(val)} (omitted) items in {key}, "

    if final_string[-2:] == ", ":
        final_string = final_string[:-2]

    return final_string + "]"


def safe_extract_tar(tar, path=".", *, numeric_owner=False):
    def validate_tar_member(member, path):
        def is_within_directory(directory, target):
            real_directory = os.path.realpath(directory)
            real_target = os.path.realpath(target)
            prefix = os.path.commonprefix([real_directory, real_target])
            return prefix == real_directory

        member_path = os.path.join(path, member.name)
        if not is_within_directory(path, member_path):
            raise Exception("Attempted path traversal in tar file: " + member.name)
        if member.issym():
            link_path = os.path.join(os.path.dirname(member_path), member.linkname)
            if not is_within_directory(path, link_path):
                raise Exception(
                    "Attempted link path traversal in tar file: " + member.name
                )
        if member.mode & (stat.S_ISUID | stat.S_ISGID):
            raise Exception("Attempted setuid or setgid in tar file: " + member.name)

    def _files(tar, path):
        for member in tar:
            validate_tar_member(member, path)
            yield member

    tar.extractall(path, members=_files(tar, path), numeric_owner=numeric_owner)


class MozBuildUpdateError(Exception):
    """update_moz_build couldn't update every moz.build file. `mach vendor` exits
    with -1 for it, to distinguish it from other failures."""


def stage_changes(added, removed, changed_before):
    """The files a stage added and removed, given the files added and removed
    in the working directory now, and changed_before, the (added, removed) files
    from before the stage ran."""
    added_before, removed_before = changed_before
    # An earlier stage removed these, and this one put them back
    restored = {f for f in removed_before - set(removed) if os.path.exists(f)}
    # An earlier stage added these, and this one removed them
    undone = {f for f in added_before - set(added) if not os.path.exists(f)}
    return (
        sorted((set(added) - added_before) | restored),
        sorted((set(removed) - removed_before) | undone),
    )


class VendorManifest(MozbuildObject):
    def should_perform_step(self, step):
        return step not in self.manifest["vendoring"].get("skip-steps", [])

    def vendor(  # noqa: PLR0913
        self,
        command_context,
        yaml_file,
        manifest,
        revision,
        ignore_modified,
        check_for_update,
        force,
        add_to_exports,
        stages,
        commit,
        new_files_only,
    ):
        """Vendor the library.

        `stages` lists the indexes of the stages to run, in order. If `commit` is
        set, each stage that changes something is committed with its message.
        """
        self.manifest = manifest
        self.yaml_file = yaml_file
        self._extract_directory = throwe
        self.logInfo = functools.partial(self.log, logging.INFO, "vendor")
        self.new_files_only = new_files_only
        self.stages = get_stages(manifest)
        if "vendor-directory" not in self.manifest["vendoring"]:
            self.manifest["vendoring"]["vendor-directory"] = os.path.dirname(
                self.yaml_file
            )

        # ==========================================================
        # Later stages build on the first, which recorded the revision it brought
        # in, so there's nothing to look up.
        flavor = self.manifest["vendoring"].get("flavor", "regular")
        if flavor != "rust" and not check_for_update and 0 not in stages:
            in_tree = load_moz_yaml(self.yaml_file, verify=False)["origin"]["revision"]
            self.run_stages(stages, in_tree, None, add_to_exports, commit)
            return

        # ==========================================================
        self.source_host = self.get_source_host()

        ref_type = self.manifest["vendoring"].get("tracking", "commit")
        # Individiual files are special

        if revision == "tip":
            # This case allows us to force-update a tag-tracking library to master
            new_revision, timestamp = self.source_host.upstream_commit("HEAD")
        elif ref_type == "tag":
            try:
                new_revision, timestamp = self.source_host.upstream_tag(revision)
            except TagNotFound:
                # A tag-tracking library can be pinned to a specific commit hash
                # (e.g. an untagged post-release fix on its release branch), which
                # is not a tag; fall back to resolving it as a commit when the
                # revision looks like a hash.
                if not re.fullmatch(r"[0-9a-fA-F]{7,40}", revision):
                    raise
                new_revision, timestamp = self.source_host.upstream_commit(revision)
        else:
            new_revision, timestamp = self.source_host.upstream_commit(revision)

        self.logInfo(
            {"ref_type": ref_type, "ref": new_revision, "timestamp": timestamp},
            "Latest {ref_type} is {ref} from {timestamp}",
        )

        # ==========================================================
        if (
            not force
            and not new_files_only
            and self.manifest["origin"]["revision"] == new_revision
        ):
            # We're up to date, don't do anything
            self.logInfo({}, "Latest upstream matches in-tree.")
            return
        elif flavor != "individual-file" and check_for_update:
            # Only print the new revision to stdout
            print(f"{new_revision} {timestamp}")
            return

        # ==========================================================
        if new_files_only:
            # The revision doesn't change.
            self.manifest["vendoring"].setdefault("skip-steps", [])
            self.manifest["vendoring"]["skip-steps"] += ["update-moz-yaml"]

        # ==========================================================
        if flavor in ("regular", "individual-files"):
            self.run_stages(stages, new_revision, timestamp, add_to_exports, commit)
        elif flavor == "rust":
            self.process_rust(
                command_context,
                self.manifest["origin"]["revision"],
                new_revision,
                timestamp,
                ignore_modified,
            )
        else:
            raise Exception("Unknown flavor")

    def process_rust(
        self, command_context, old_revision, new_revision, timestamp, ignore_modified
    ):
        # First update the Cargo.toml
        cargo_file = os.path.join(os.path.dirname(self.yaml_file), "Cargo.toml")
        try:
            _replace_in_file(cargo_file, old_revision, new_revision)
        except Exception:
            # If we can't find it the first time, try again with a short hash
            _replace_in_file(cargo_file, old_revision[:8], new_revision)

        # Then call ./mach vendor rust
        from mozbuild.vendor.vendor_rust import VendorRust

        vendor_command = command_context._spawn(VendorRust)
        vendor_command.vendor(ignore_modified=True)

        self.update_yaml(new_revision, timestamp)

    def fetch_individual(self, new_revision):
        # This design is used because there is no github API to query
        # for the last commit that modified a file; nor a way to get file
        # blame.  So really all we can do is just download and replace the
        # files and see if they changed...

        def download_file_revision(upstream_path, revision, destination):
            if self.new_files_only and os.path.isfile(destination):
                return

            url = self.source_host.upstream_path_to_file(revision, upstream_path)
            self.logInfo(
                {"local_file": destination, "url": url},
                "Downloading {local_file} from {url}...",
            )

            if not self.source_host.download_single_file(url, destination):
                self.log(
                    logging.WARNING,
                    "vendor",
                    {"local_file": destination},
                    "Remote file not found, {local_file} removed if it "
                    "existed, please remove from moz.yaml",
                )

        # Only one of these loops will have content, so just do them both
        for f in self.manifest["vendoring"].get("individual-files", []):
            destination = self.get_full_path(f["destination"])
            download_file_revision(f["upstream"], new_revision, destination)

        for f in self.manifest["vendoring"].get("individual-files-list", []):
            upstream_path = (
                self.manifest["vendoring"]["individual-files-default-upstream"] + f
            )
            destination = self.get_full_path(
                self.manifest["vendoring"]["individual-files-default-destination"] + f
            )
            download_file_revision(upstream_path, new_revision, destination)

    def stage_label(self, index):
        return f"Stage {index + 1}/{len(self.stages)} ({self.stages[index]['name']})"

    def error_label(self, index):
        return self.stage_label(index) if len(self.stages) > 1 else None

    def is_last_stage(self, index):
        return index == len(self.stages) - 1

    def run_stages(self, indexes, revision, timestamp, add_to_exports, commit):
        if not self.stages:
            self.logInfo(
                {},
                "There are no stages to run: this library skips the fetch and "
                "defines no stages of its own.",
            )
            return

        # Removed files that may still be in a moz.build file, as a later stage may
        # put them back: those a stage couldn't remove from it, and, when the run
        # starts after the first stage, the earlier stages' removals, which are
        # still in the working directory
        self.pending_removals = self.changed_files()[1] if indexes[0] else set()
        for index in indexes:
            message = stage_commit_message(self.manifest, index, revision)
            if len(self.stages) > 1:
                self.logInfo(
                    {"stage": self.stage_label(index), "message": message},
                    "{stage}: {message}",
                )
            try:
                self.run_stage(index, revision, timestamp, add_to_exports)
            except Exception:
                if len(self.stages) > 1:
                    self.log(
                        logging.ERROR,
                        "vendor",
                        {"stage": self.stage_label(index)},
                        "{stage} failed.",
                    )
                raise
            if commit:
                self.commit_stage(index, message)

        self.logInfo({"rev": revision}, "Updated to '{rev}'.")

    def run_stage(self, index, revision, timestamp, add_to_exports):
        stage = self.stages[index]
        vendor_dir = self.manifest["vendoring"]["vendor-directory"]
        yaml_dir = os.path.dirname(self.yaml_file)
        # update_moz_build() must only see this stage's changes, not those of the
        # stages before it, which may still be in the working directory.
        changed_before = self.changed_files()

        if "patches" in stage:
            self.import_local_patches(
                stage["patches"], yaml_dir, vendor_dir, self.error_label(index)
            )
        elif "actions" in stage:
            self.run_vendoring_actions(revision, stage["actions"], index)
        else:
            self.fetch(revision)
        self._extract_directory = throwe

        if self.should_perform_step("hg-add"):
            self.logInfo({}, "Registering changes with version control.")
            self.repository.add_remove_files(vendor_dir, yaml_dir)
        else:
            self.logInfo({}, "Skipping registering changes.")

        # individual flavor does not need this step, but performing it should
        # always be a no-op
        moz_build_error = None
        if self.should_perform_step("update-moz-build"):
            self.logInfo({}, "Updating moz.build files")
            try:
                self.update_moz_build(
                    vendor_dir,
                    yaml_dir,
                    add_to_exports,
                    changed_before,
                    self.pending_removals,
                    self.is_last_stage(index),
                )
            except MozBuildUpdateError as e:
                # The stage's files are in place, so still record the revision
                moz_build_error = e
        else:
            self.logInfo({}, "Skipping update of moz.build files")

        if index == 0:
            if self.should_perform_step("update-moz-yaml"):
                self.logInfo({}, "Updating moz.yaml.")
                self.update_yaml(revision, timestamp)
            else:
                self.logInfo({}, "Skipping updating the moz.yaml file.")

        if self.should_perform_step("hg-add"):
            # So the moz.build and moz.yaml edits are registered like the rest of the
            # stage, rather than by the next stage
            self.repository.add_remove_files(vendor_dir, yaml_dir)

        if moz_build_error:
            raise moz_build_error

    def commit_stage(self, index, message):
        if self.repository.working_directory_clean():
            self.logInfo(
                {"stage": self.stage_label(index)},
                "{stage} changed nothing, so there is nothing to commit.",
            )
            return
        self.repository.commit(message, include_unstaged=True)
        self.logInfo({"message": message}, "Committed '{message}'.")

    def fetch(self, revision):
        if self.manifest["vendoring"].get("flavor", "regular") == "individual-files":
            self.fetch_individual(revision)
        else:
            self.fetch_and_unpack(revision)

    def changed_files(self):
        # Staged, like the changes update_moz_build compares these with
        return (
            set(self.repository.get_changed_files("A", mode="staged")),
            set(self.repository.get_changed_files("D", mode="staged")),
        )

    def get_source_host(self):
        if self.manifest["vendoring"]["source-hosting"] == "gitlab":
            from mozbuild.vendor.host_gitlab import GitLabHost

            return GitLabHost(self.manifest)
        elif self.manifest["vendoring"]["source-hosting"] == "github":
            from mozbuild.vendor.host_github import GitHubHost

            return GitHubHost(self.manifest)
        elif self.manifest["vendoring"]["source-hosting"] == "git":
            from mozbuild.vendor.host_git import GitHost

            return GitHost(self.manifest)
        elif self.manifest["vendoring"]["source-hosting"] == "googlesource":
            from mozbuild.vendor.host_googlesource import GoogleSourceHost

            return GoogleSourceHost(self.manifest)
        elif self.manifest["vendoring"]["source-hosting"] == "angle":
            from mozbuild.vendor.host_angle import AngleHost

            return AngleHost(self.manifest)
        elif self.manifest["vendoring"]["source-hosting"] == "codeberg":
            from mozbuild.vendor.host_codeberg import CodebergHost

            return CodebergHost(self.manifest)
        elif self.manifest["vendoring"]["source-hosting"] == "yaml-dir":
            import importlib.util

            modulename, classname = self.manifest["vendoring"][
                "source-host-path"
            ].rsplit(".", 1)
            spec = importlib.util.spec_from_file_location(
                modulename,
                os.path.join(
                    os.path.dirname(self.yaml_file),
                    modulename.replace(".", os.sep) + ".py",
                ),
            )
            module = importlib.util.module_from_spec(spec)
            sys.modules[modulename] = module
            spec.loader.exec_module(module)
            return getattr(module, classname)(self.manifest)
        else:
            raise Exception(
                "Unknown source host: " + self.manifest["vendoring"]["source-hosting"]
            )

    def get_full_path(self, path, support_cwd=False):
        if support_cwd and path[0:5] == "{cwd}":
            path = path.replace("{cwd}", ".")
        elif "{tmpextractdir}" in path:
            # _extract_directory() will throw an exception if it is invalid to use it
            path = path.replace("{tmpextractdir}", self._extract_directory())
        elif "{yaml_dir}" in path:
            path = path.replace("{yaml_dir}", os.path.dirname(self.yaml_file))
        elif "{vendor_dir}" in path:
            path = path.replace(
                "{vendor_dir}", self.manifest["vendoring"]["vendor-directory"]
            )
        elif "{topsrcdir}" in path:
            path = path.replace("{topsrcdir}", buildconfig.topsrcdir)
        else:
            path = mozpath.join(self.manifest["vendoring"]["vendor-directory"], path)
        return os.path.abspath(path)

    def convert_patterns_to_paths(self, directory, patterns):
        # glob.iglob uses shell-style wildcards for path name completion.
        # "recursive=True" enables the double asterisk "**" wildcard which matches
        # for nested directories as well as the directory we're searching in.
        paths = []
        for pattern in patterns:
            pattern_full_path = mozpath.join(directory, pattern)
            # If pattern is a directory recursively add contents of directory
            # Sort the list to ensure we preserve 01_, 02_ ordering
            if os.path.isdir(pattern_full_path):
                # Append double asterisk to the end to make glob.iglob recursively match
                # contents of directory
                paths.extend(
                    sorted(
                        iglob_hidden(
                            mozpath.join(pattern_full_path, "**"), recursive=True
                        )
                    )
                )
            # Otherwise pattern is a file or wildcard expression so add it without altering it
            # Sort the list to ensure we preserve 01_, 02_ ordering for e.g. *.patch globs
            else:
                paths.extend(sorted(iglob_hidden(pattern_full_path, recursive=True)))
        # Remove folder names from list of paths in order to avoid prematurely
        # truncating directories elsewhere
        final_paths = [
            mozpath.normsep(path) for path in paths if not os.path.isdir(path)
        ]
        return final_paths

    def fetch_and_unpack(self, revision):  # noqa: PLR0912, PLR0915
        """Fetch and unpack upstream source"""

        release_artifact = self.manifest["vendoring"].get("release-artifact", False)

        if release_artifact:
            url = self.source_host.upstream_release_artifact(revision, release_artifact)
        else:
            url = self.source_host.upstream_snapshot(revision)

        self.logInfo({"url": url}, "Fetching code archive from {url}")

        with mozfile.NamedTemporaryFile() as tmptarfile:
            tmpextractdir = tempfile.TemporaryDirectory()
            try:
                if url.startswith("file://"):
                    path = urllib.request.url2pathname(urllib.parse.urlparse(url).path)
                    with open(path, "rb") as tarinput:
                        tmptarfile.write(tarinput.read())
                else:
                    req = self.source_host.session.get(url, stream=True)
                    req.raise_for_status()
                    for data in req.iter_content(4096):
                        tmptarfile.write(data)
                tmptarfile.seek(0)

                vendor_dir = mozpath.normsep(
                    self.manifest["vendoring"]["vendor-directory"]
                )
                if self.should_perform_step("keep"):
                    self.logInfo({}, "Retaining wanted in-tree files.")
                    to_keep = self.convert_patterns_to_paths(
                        vendor_dir,
                        self.manifest["vendoring"].get("keep", []) + DEFAULT_KEEP_FILES,
                    )
                    # The patches of every stage, which may live in the vendor
                    # directory.
                    patches = [
                        p for stage in self.stages for p in stage_patch_patterns(stage)
                    ]
                    to_keep += [
                        mozpath.normsep(os.path.relpath(p))
                        for p in self.convert_patterns_to_paths(
                            os.path.dirname(self.yaml_file), patches
                        )
                    ]
                    to_keep = set(mozpath.normpath(p) for p in to_keep)
                else:
                    self.logInfo({}, "Skipping retention of in-tree files.")
                    to_keep = []

                self.logInfo({"vd": vendor_dir}, "Cleaning {vd} to import changes.")
                # We use double asterisk wildcard here to get complete list of recursive contents
                for path in self.convert_patterns_to_paths(vendor_dir, ["**"]):
                    norm_path = mozpath.normsep(path)
                    if mozpath.normpath(norm_path) not in to_keep:
                        mozfile.remove(norm_path)

                self.logInfo({"vd": vendor_dir}, "Unpacking upstream files for {vd}.")

                def get_first_dir(p):
                    halves = os.path.split(p)
                    return get_first_dir(halves[0]) if halves[0] else halves[1]

                if zipfile.is_zipfile(tmptarfile.name):
                    with zipfile.ZipFile(tmptarfile.name) as zf:
                        zf.extractall(tmpextractdir.name)
                        one_prefix = get_first_dir(zf.namelist()[0])
                        has_prefix = all(
                            map(
                                lambda name: name.startswith(one_prefix),
                                zf.namelist(),
                            )
                        )
                    if has_prefix:
                        zipdir = mozpath.join(tmpextractdir.name, one_prefix)
                        mozfile.copy_contents(
                            zipdir, tmpextractdir.name, ignore_dangling_symlinks=True
                        )
                        mozfile.remove(zipdir)
                else:
                    with tarfile.open(tmptarfile.name) as tar:
                        safe_extract_tar(tar, tmpextractdir.name)

                        one_prefix = get_first_dir(tar.getnames()[0])
                        has_prefix = all(
                            map(
                                lambda name: name.startswith(one_prefix),
                                tar.getnames(),
                            )
                        )

                    # GitLab puts everything down a directory; move it up.
                    if has_prefix:
                        tardir = mozpath.join(tmpextractdir.name, one_prefix)
                        mozfile.copy_contents(
                            tardir, tmpextractdir.name, ignore_dangling_symlinks=True
                        )
                        mozfile.remove(tardir)

                if self.should_perform_step("include"):
                    self.logInfo({}, "Retaining wanted files from upstream changes.")
                    to_include = self.convert_patterns_to_paths(
                        tmpextractdir.name,
                        self.manifest["vendoring"].get("include", [])
                        + DEFAULT_INCLUDE_FILES,
                    )
                else:
                    self.logInfo({}, "Skipping retention of included files.")
                    to_include = []

                if self.should_perform_step("exclude"):
                    self.logInfo({}, "Removing excluded files from upstream changes.")
                    to_exclude = self.convert_patterns_to_paths(
                        tmpextractdir.name,
                        self.manifest["vendoring"].get("exclude", [])
                        + DEFAULT_EXCLUDE_FILES,
                    )
                else:
                    self.logInfo({}, "Skipping removing excluded files.")
                    to_exclude = []

                # If we have files that match both patterns, figure out the _longer_
                # pattern that it matches. (We hope this will be the more precise/stricter one)
                conflicts = list(set(to_exclude).intersection(set(to_include)))
                if conflicts:
                    remove_from_include = []
                    remove_from_exclude = []

                    for c in conflicts:
                        longest_exclude = ""
                        longest_include = ""

                        for pattern in (
                            self.manifest["vendoring"].get("exclude", [])
                            + DEFAULT_EXCLUDE_FILES
                        ):
                            if c in self.convert_patterns_to_paths(
                                tmpextractdir.name,
                                [pattern],
                            ):
                                if len(pattern) > len(longest_exclude):
                                    longest_exclude = pattern

                        for pattern in (
                            self.manifest["vendoring"].get("include", [])
                            + DEFAULT_INCLUDE_FILES
                        ):
                            if c in self.convert_patterns_to_paths(
                                tmpextractdir.name,
                                [pattern],
                            ):
                                if len(pattern) > len(longest_include):
                                    longest_include = pattern

                        if len(longest_include) == len(longest_exclude):
                            # If it's a tie, give 'include' precedence'
                            remove_from_exclude.append(c)
                        elif len(longest_include) == 0 or len(longest_exclude) == 0:
                            raise Exception("Pattern didn't match both.")
                        elif len(longest_include) > len(longest_exclude):
                            remove_from_exclude.append(c)
                        else:
                            remove_from_include.append(c)

                    to_exclude = list(set(to_exclude) - set(remove_from_exclude))
                    to_include = list(set(to_include) - set(remove_from_include))

                if to_exclude:
                    self.logInfo(
                        {"files": list_of_paths_to_readable_string(to_exclude)},
                        "Removing: {files}",
                    )
                    for exclusion in to_exclude:
                        mozfile.remove(exclusion)

                # Clear out empty directories
                # removeEmpty() won't remove directories containing only empty directories
                #   so just keep callign it as long as it's doing something
                def removeEmpty(tmpextractdir):
                    removed = False
                    folders = list(os.walk(tmpextractdir))[1:]
                    for folder in folders:
                        if not folder[2]:
                            try:
                                os.rmdir(folder[0])
                                removed = True
                            except Exception:
                                pass
                    return removed

                while removeEmpty(tmpextractdir.name):
                    pass

                # Then copy over the directories
                if self.should_perform_step("move-contents"):
                    self.logInfo({"d": vendor_dir}, "Copying to {d}.")
                    mozfile.copy_contents(
                        tmpextractdir.name, vendor_dir, ignore_dangling_symlinks=True
                    )
                else:
                    self.logInfo({}, "Skipping copying contents into tree.")
                # For the rest of the fetch stage's actions
                self._extract_directory = lambda: tmpextractdir.name
            except Exception as e:
                tmpextractdir.cleanup()
                raise e

    def update_yaml(self, revision, timestamp):
        with open(self.yaml_file) as f:
            yaml = f.readlines()

        replaced = 0
        replacements = [
            ["  release:", f" {revision} ({timestamp})."],
            ["  revision:", f" {revision}"],
        ]

        for i in range(0, len(yaml)):
            l = yaml[i]

            for r in replacements:
                if r[0] in l:
                    print("Found " + l)
                    # Replace the whole value, including any surrounding quotes
                    # (e.g. revision: "v1.3.0"), and count the actual
                    # substitution so a silent no-op fails the assert below
                    # instead of leaving a stale field behind.
                    yaml[i], count = re.subn(r[0] + r".*$", r[0] + r[1], yaml[i])
                    replaced += count

        assert len(replacements) == replaced, (
            f"update_yaml expected to update {len(replacements)} fields "
            f"but updated {replaced} in {self.yaml_file}"
        )

        with open(self.yaml_file, "wb") as f:
            f.write(("".join(yaml)).encode("utf-8"))

    def run_vendoring_actions(self, revision, actions, stage_index):
        for action in actions:
            if action["action"] == "fetch":
                self.fetch(revision)
            elif action["action"] == "apply-patches":
                self.import_local_patches(
                    action["patches"],
                    os.path.dirname(self.yaml_file),
                    self.get_full_path(action.get("directory", "{vendor_dir}")),
                    self.error_label(stage_index),
                )
            elif action["action"] == "copy-file":
                src = self.get_full_path(action["from"])
                dst = self.get_full_path(action["to"])

                self.logInfo(
                    {"s": src, "d": dst}, "action: copy-file src: {s} dst: {d}"
                )

                with open(src) as f:
                    contents = f.read()
                with open(dst, "w") as f:
                    f.write(contents)
            elif action["action"] == "vcs-add-remove-files":
                directory = self.get_full_path(action["path"])

                self.logInfo({"d": directory}, "action: vcs-add-remove-files dir: {d}")

                self.repository.add_remove_files(directory)
            elif action["action"] == "move-file":
                src = self.get_full_path(action["from"])
                dst = self.get_full_path(action["to"])

                self.logInfo(
                    {"s": src, "d": dst}, "action: move-file src: {s} dst: {d}"
                )

                shutil.move(src, dst)
            elif action["action"] == "move-dir":
                src = self.get_full_path(action["from"])
                dst = self.get_full_path(action["to"])

                self.logInfo(
                    {"src": src, "dst": dst}, "action: move-dir src: {src} dst: {dst}"
                )

                if not os.path.isdir(src):
                    raise Exception(
                        f"Cannot move from a source directory {src} "
                        "that is not a directory"
                    )
                os.makedirs(dst, exist_ok=True)

                def copy_tree(src, dst):
                    names = os.listdir(src)
                    os.makedirs(dst, exist_ok=True)

                    for name in names:
                        srcname = os.path.join(src, name)
                        dstname = os.path.join(dst, name)

                        if os.path.isdir(srcname):
                            copy_tree(srcname, dstname)
                        else:
                            shutil.copy2(srcname, dstname)

                copy_tree(src, dst)
                shutil.rmtree(src)

            elif action["action"] in ["replace-in-file", "replace-in-file-regex"]:
                file = self.get_full_path(action["file"])

                self.logInfo({"file": file}, "action: replace-in-file file: {file}")

                replacement = action["with"].replace("{revision}", revision)
                _replace_in_file(
                    file,
                    action["pattern"],
                    replacement,
                    regex=action["action"] == "replace-in-file-regex",
                )
            elif action["action"] == "delete-path":
                path = self.get_full_path(action["path"])
                self.logInfo({"path": path}, "action: delete-path path: {path}")
                mozfile.remove(path)
            elif action["action"] in ["run-script", "run-command"]:
                if action["action"] == "run-script":
                    command = self.get_full_path(action["script"], support_cwd=True)
                else:
                    command = action["command"]

                run_dir = self.get_full_path(action["cwd"], support_cwd=True)

                args = []
                for a in action.get("args", []):
                    if a == "{revision}":
                        args.append(revision)
                    elif any(
                        s in a
                        for s in [
                            "{cwd}",
                            "{vendor_dir}",
                            "{yaml_dir}",
                            "{tmpextractdir}",
                            "{topsrcdir}",
                        ]
                    ):
                        args.append(self.get_full_path(a, support_cwd=True))
                    else:
                        args.append(a)

                self.logInfo(
                    {
                        "command": command,
                        "run_dir": run_dir,
                        "args": args,
                        "type": action["action"],
                    },
                    "action: {type} command: {command} working dir: {run_dir} args: {args}",
                )
                extra_env = (
                    {"GECKO_PATH": os.getcwd()}
                    if "GECKO_PATH" not in os.environ
                    else {}
                )
                # We also add a signal to scripts that they are running under mach vendor
                extra_env["MACH_VENDOR"] = "1"
                self.run_process(
                    args=[command] + args,
                    cwd=run_dir,
                    log_name=command,
                    require_unix_environment=True,
                    append_env=extra_env,
                )
            else:
                assert False, "Unknown action supplied (how did this pass validation?)"

    def update_moz_build(
        self,
        vendoring_dir,
        moz_yaml_dir,
        add_to_exports,
        changed_before=None,
        pending_removals=None,
        last_stage=True,
    ):
        """Add and remove the vendored files in moz.build files. If
        changed_before, the (added, removed) files from changed_files() before
        the stage ran, is given, only the stage's own changes count.

        A later stage can put back a file an earlier one removed, such as a source
        that only a local patch adds. So the stages of a run share pending_removals,
        the set of removed files that may still need taking out of a moz.build file:
        before the last stage, a file that can't be taken out of its moz.build file
        goes into it instead of being reported. The last stage then takes out the
        ones that are still gone."""
        if vendoring_dir == moz_yaml_dir:
            vendoring_dir = moz_yaml_dir = None

        # If you edit this (especially for header files) you should double check
        # rewrite_mozbuild.py around 'assignment_type'
        source_suffixes = (".cc", ".c", ".cpp", ".S", ".asm")
        header_suffixes = (".h", ".hpp")
        tracked_suffixes = source_suffixes + header_suffixes

        # Registering the vendored changes with version control has staged them
        # on Git, so they are no longer in the unstaged diff.
        files_removed = self.repository.get_changed_files("D", mode="staged")
        files_added = self.repository.get_changed_files("A", mode="staged")
        if changed_before is not None:
            files_added, files_removed = stage_changes(
                files_added, files_removed, changed_before
            )

        # Filter the files added to just source files we track in moz.build files.
        files_added = [f for f in files_added if f.endswith(source_suffixes)]
        # Filter the files removed to just files we track in moz.build files.
        files_removed = [f for f in files_removed if f.endswith(tracked_suffixes)]
        header_files_to_add = [f for f in files_added if f.endswith(header_suffixes)]
        if add_to_exports:
            files_added += header_files_to_add
        elif header_files_to_add:
            self.log(
                logging.WARNING,
                "header_files_warning",
                {
                    "num_headers": len(header_files_to_add),
                    "headers": header_files_to_add,
                },
                (
                    "We found {num_headers} header files in the update, pass "
                    + "--add-to-exports if you want to attempt to include them "
                    + "in EXPORTS blocks: {header_files_to_add}"
                ),
            )

        self.logInfo(
            {"added": len(files_added), "removed": len(files_removed)},
            "Found {added} files added and {removed} files removed.",
        )

        # Find the removed files that no moz.build mentions before adding any:
        # an added file with the same name would make them look listed. The
        # removals still come last, as a renamed file's old entry helps place it.
        not_listed_message = (
            "{f} is not listed in any moz.build file, nothing to remove"
        )
        files_to_remove = []
        unlisted_files_by_name = {}
        for f in files_removed:
            if moz_build_mentions_file(f, moz_yaml_dir, vendoring_dir):
                files_to_remove.append(f)
            else:
                unlisted_files_by_name.setdefault(os.path.basename(f), f)
                self.logInfo({"f": f}, not_listed_message)
        if last_stage and pending_removals is not None:
            files_to_remove += [
                f
                for f in sorted(pending_removals)
                if f.endswith(tracked_suffixes)
                and not os.path.exists(f)
                and moz_build_mentions_file(f, moz_yaml_dir, vendoring_dir)
            ]

        should_abort = False
        for f in files_added:
            try:
                add_file_to_moz_build_file(f, moz_yaml_dir, vendoring_dir)
            except MozBuildFileAlreadyListedException as e:
                self.logInfo({"message": str(e)}, "{message}, so it isn't added again")
                continue
            except MozBuildRewriteException:
                self.log(
                    logging.ERROR,
                    "vendor",
                    {"f": f},
                    "Could not add {f} to the appropriate moz.build file",
                )
                should_abort = True
                continue

            # An added file with the same name as an unlisted removed file may be
            # that file moved, which nothing built before, so report it for review.
            removed = unlisted_files_by_name.get(os.path.basename(f))
            if removed:
                self.log(
                    logging.ERROR,
                    "vendor",
                    {"f": f, "removed": removed},
                    "Added {f} to a moz.build file, but it has the same name as "
                    + "{removed}, which no moz.build file listed. Check whether it "
                    + "should be built.",
                )
                should_abort = True

        for f in files_to_remove:
            try:
                remove_file_from_moz_build_file(f, moz_yaml_dir, vendoring_dir)
            except MozBuildFileNotListedException:
                self.logInfo({"f": f}, not_listed_message)
            except MozBuildRewriteException:
                if not last_stage:
                    pending_removals.add(f)
                    self.logInfo(
                        {"f": f},
                        "Could not remove {f} from the appropriate moz.build file "
                        + "yet, which is an error if it is still gone after the "
                        + "last stage",
                    )
                    continue
                self.log(
                    logging.ERROR,
                    "vendor",
                    {"f": f},
                    "Could not remove {f} from the appropriate moz.build file",
                )
                should_abort = True

        if should_abort:
            self.log(
                logging.ERROR,
                "vendor",
                {},
                "This is a deficiency in ./mach vendor . "
                + "Please review the affected files before committing.",
            )
            raise MozBuildUpdateError("Could not update every moz.build file")

    def import_local_patches(self, patches, yaml_dir, vendor_dir, stage_label=None):
        self.logInfo({}, "Importing local patches...")
        try:
            for patch in self.convert_patterns_to_paths(yaml_dir, patches):
                # Create temporary reject file
                with tempfile.NamedTemporaryFile(
                    mode="w+", suffix=".rej", delete=False
                ) as reject_file:
                    reject_path = reject_file.name

                try:
                    script = [
                        "patch",
                        "-r",
                        reject_path,
                        "-p1",
                        "--directory",
                        vendor_dir,
                        "--input",
                        os.path.abspath(patch),
                        "--no-backup-if-mismatch",
                        "--batch",
                        # --forward makes patch skip (and exit nonzero on) a
                        # patch that looks already-applied or reversed, rather
                        # than silently applying its reverse. Without it,
                        # re-vendoring after a local patch was upstreamed could
                        # quietly undo the upstreamed change.
                        "--forward",
                    ]
                    self.run_process(
                        args=script,
                        log_name=script,
                        ensure_exit_code=0,
                    )
                except Exception as e:
                    # Check if reject file has content (patch failed)
                    if os.path.exists(reject_path) and os.path.getsize(reject_path) > 0:
                        with open(reject_path) as f:
                            reject_content = f.read()
                        self.log(
                            logging.ERROR,
                            "vendor",
                            {"reject_content": reject_content},
                            "Patch rejection details:\n{reject_content}",
                        )
                    raise e
                finally:
                    # Clean up temporary reject file
                    if os.path.exists(reject_path):
                        os.unlink(reject_path)

        except Exception as e:
            prefix = f"{stage_label}: " if stage_label else ""
            msgs = [f"{prefix}Could not apply {patch}, possible reasons:"]
            msgs.append(" - You ran this stage before the stages it builds on")
            msgs.append(" - You tried to apply the patches twice")
            msgs.append(
                " - The library update has modified the files so the patch no longer applies cleanly"
            )
            msgs.append("I am going to re-throw the exception now.")
            for m in msgs:
                self.log(logging.WARN, "vendor", {"m": m}, "{m}")
            raise e
