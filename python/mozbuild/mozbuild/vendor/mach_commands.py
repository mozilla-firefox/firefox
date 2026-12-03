# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, # You can obtain one at http://mozilla.org/MPL/2.0/.

import logging
import shutil
import sys

from mach.decorators import Command, CommandArgument, SubCommand

from mozbuild.vendor.moz_yaml import (
    MozYamlVerifyError,
    load_moz_yaml,
    select_stages,
)


# Fun quirk of ./mach - you can specify a default argument as well as subcommands.
# If the default argument matches a subcommand, the subcommand gets called. If it
# doesn't, we wind up in the default command.
@Command(
    "vendor",
    category="misc",
    description="Vendor third-party dependencies into the source repository.",
)
@CommandArgument(
    "--check-for-update",
    action="store_true",
    help="For scripted use, prints the new commit to update to, or nothing if up to date.",
    default=False,
)
@CommandArgument(
    "--add-to-exports",
    action="store_true",
    help="Will attempt to add new header files into any relevant EXPORTS block.",
    default=False,
)
@CommandArgument(
    "--ignore-modified",
    action="store_true",
    help="Ignore modified files in current checkout.",
    default=False,
)
@CommandArgument("-r", "--revision", help="Repository tag or commit to update to.")
@CommandArgument(
    "-f",
    "--force",
    action="store_true",
    help="Force a re-vendor even if we're up to date",
)
@CommandArgument(
    "--verify", "-v", action="store_true", help="(Only) verify the manifest."
)
@CommandArgument(
    "--stage",
    help="The stage to run, by name or number (from 1), for a library with several "
    "vendoring stages. It runs on top of the working directory and isn't committed. "
    "'all' runs every stage, committing after each one.",
)
@CommandArgument(
    "--new-files-only",
    action="store_true",
    help="Vendor files for the current revision that don't exist in the vendor directory.",
    default=False,
)
@CommandArgument("library", nargs=1, help="The moz.yaml file of the library to vendor.")
def vendor(
    command_context,
    library,
    revision,
    ignore_modified=False,
    check_for_update=False,
    add_to_exports=False,
    force=False,
    verify=False,
    stage=None,
    new_files_only=False,
):
    """
    Vendor third-party dependencies into the source repository.

    Vendoring rust and python can be done with ./mach vendor [rust/python].
    Vendoring other libraries can be done with ./mach vendor [arguments] path/to/file.yaml
    """
    library = library[0]
    assert library not in ["rust", "python", "node"]

    command_context.populate_logger()
    command_context.log_manager.enable_unstructured()
    if check_for_update:
        logging.disable(level=logging.CRITICAL)

    try:
        manifest = load_moz_yaml(library)
        if verify:
            print("%s: OK" % library)
            sys.exit(0)
    except MozYamlVerifyError as e:
        print(e)
        sys.exit(1)

    if "vendoring" not in manifest:
        raise Exception(
            "Cannot perform update actions if we don't have a 'vendoring' section in the moz.yaml"
        )

    if new_files_only:
        if manifest["vendoring"].get("flavor") != "individual-files":
            print("--new-files-only can only be used with individual-files flavor")
            sys.exit(1)
        if stage:
            print("--new-files-only can't be used with --stage")
            sys.exit(1)

        # New files only implies the current revision, ignoring modified files, and
        # only the fetch stage.
        revision = manifest["origin"]["revision"]
        ignore_modified = True
        stage = "1"

    if check_for_update or manifest["vendoring"].get("flavor") == "rust":
        if stage:
            print(
                "--stage can't be used with %s"
                % ("--check-for-update" if check_for_update else "a rust library")
            )
            sys.exit(1)
        stages, commit = [], False
    else:
        try:
            stages, commit = select_stages(library, manifest, stage)
        except ValueError as e:
            print(e)
            sys.exit(1)

    if commit:
        if ignore_modified:
            print(
                "--stage all commits each stage, so it can't be used with --ignore-modified."
            )
            sys.exit(1)
        if not command_context.repository.working_directory_clean():
            print(
                "--stage all commits each stage, so it needs a working directory "
                "without uncommitted changes."
            )
            sys.exit(1)
    elif not ignore_modified and not check_for_update and 0 in stages:
        # Later stages run on top of the uncommitted result of the ones before
        # them, so only the first needs an unmodified tree.
        check_modified_files(command_context)

    if not revision:
        revision = "HEAD"

    from mozbuild.vendor.vendor_manifest import MozBuildUpdateError, VendorManifest

    vendor_command = command_context._spawn(VendorManifest)
    try:
        vendor_command.vendor(
            command_context,
            library,
            manifest,
            revision,
            ignore_modified,
            check_for_update,
            force,
            add_to_exports,
            stages,
            commit,
            new_files_only,
        )
    except MozBuildUpdateError:
        # Exit with -1 to distinguish this from the Exception case of exiting with 1
        sys.exit(-1)

    return 0


def check_modified_files(command_context):
    """
    Ensure that there aren't any uncommitted changes to files
    in the working copy, since we're going to change some state
    on the user.
    """
    modified = command_context.repository.get_changed_files("M")
    if modified:
        command_context.log(
            logging.ERROR,
            "modified_files",
            {},
            """You have uncommitted changes to the following files:

{files}

Please commit or stash these changes before vendoring, or re-run with `--ignore-modified`.
""".format(files="\n".join(sorted(modified))),
        )
        sys.exit(1)


# =====================================================================


@SubCommand(
    "vendor",
    "rust",
    description="Vendor rust crates from crates.io into third_party/rust",
)
@CommandArgument(
    "--ignore-modified",
    action="store_true",
    help="Ignore modified files in current checkout",
    default=False,
)
@CommandArgument(
    "--force",
    action="store_true",
    help=("Ignore any kind of error that happens during vendoring"),
    default=False,
)
@CommandArgument(
    "--issues-json",
    help="Path to a code-review issues.json file to write out",
)
@CommandArgument(
    "--vcs-diff",
    help="Path to a diff. file to write out, if there are uncommitted changes present after running",
)
def vendor_rust(command_context, **kwargs):
    from mozbuild.vendor.vendor_rust import VendorRust

    vendor_command = command_context._spawn(VendorRust)
    issues_json = kwargs.pop("issues_json", None)
    vcs_diff = kwargs.pop("vcs_diff", None)
    ok = vendor_command.vendor(**kwargs)
    if issues_json:
        with open(issues_json, "w") as fh:
            fh.write(vendor_command.serialize_issues_json())
    if vcs_diff:
        with open(vcs_diff, "w", encoding="utf-8", newline="\n") as fh:
            shutil.copyfileobj(vendor_command.generate_diff_stream(), fh)
    if ok:
        sys.exit(0)
    else:
        print("Errors occurred; new rust crates were not vendored.")
        sys.exit(1)


# =====================================================================


@SubCommand(
    "vendor",
    "python",
    description="Vendor Python packages from pypi.org into third_party/python. "
    "Some extra files like docs and tests will automatically be excluded."
    "Downloads the packages listed in third_party/python/pyproject.toml, along "
    "with their transitive dependencies, and adds them to version control.",
    virtualenv_name="uv",
)
@CommandArgument(
    "--keep-extra-files",
    action="store_true",
    default=False,
    help="Keep all files, including tests and documentation.",
)
@CommandArgument(
    "--add",
    action="append",
    default=[],
    help="Specify one or more dependencies to vendor.\nUse the format: '<dependency>==<version>' (e.g. '--add pip==24.1.1')",
)
@CommandArgument(
    "--remove",
    action="append",
    default=[],
    help="Remove one or more vendored dependencies.\nUse the format: '<dependency>' (e.g. '--remove pip')",
)
@CommandArgument(
    "-P",
    "--upgrade-package",
    action="append",
    default=[],
    help="Specify one or more dependencies to upgrade.\nFormat: '<dependency>' (e.g. '--upgrade-package pip)\n\nNote: This will not do anything is the package is pinned with '==' in the pyproject.toml",
)
@CommandArgument(
    "-U",
    "--upgrade",
    action="store_true",
    default=False,
    help="Upgrade all unpinned dependencies to their latest compatible versions before vendoring.",
)
@CommandArgument(
    "-f",
    "--force",
    action="store_true",
    help="Force a re-vendor even if we're up to date.",
)
def vendor_python(
    command_context, keep_extra_files, add, remove, upgrade, upgrade_package, force
):
    from mozbuild.vendor.vendor_python import VendorPython

    if (upgrade or upgrade_package) and (add or remove):
        command_context.log(
            logging.ERROR,
            "vendor-python-upgrade-and-add-or-remove",
            {},
            "Upgrading packages and adding or removing others at the same time is forbidden. Please complete them as separate commits.",
        )
        return 1

    vendor_command = command_context._spawn(VendorPython)
    changes_made = vendor_command.vendor(
        keep_extra_files, add, remove, upgrade, upgrade_package, force
    )

    if not changes_made:
        return 0

    print(
        "\nVendoring python dependencies finished successfully."
        "\nPlease review and update any affected <site>.txt files, then run "
        '"./mach generate-python-lockfiles" to verify no incompatibilities were introduced.'
        "\n\nNote: If there are incompatibilities, it may be useful to re-run with the "
        '"--keep-lockfiles" flag and inspect the lockfiles manually to determine the culprit(s).'
    )


# =====================================================================


@SubCommand(
    "vendor",
    "node",
    description="Vendor node packages needed to build Firefox into "
    "third_party/node. Resolves third_party/node/package.json with pnpm, "
    "prunes documentation and tests, and adds the result to version control.",
)
@CommandArgument(
    "--add",
    action="append",
    default=[],
    metavar="PACKAGE",
    help="Specify one or more dependencies to vendor.\n"
    "Use the format: '<dependency>@<version>' (e.g. '--add webpack@5.89.0')",
)
@CommandArgument(
    "--remove",
    action="append",
    default=[],
    metavar="PACKAGE",
    help="Remove one or more vendored dependencies.\n"
    "Use the format: '<dependency>' (e.g. '--remove webpack')",
)
@CommandArgument(
    "-P",
    "--upgrade-package",
    action="append",
    default=[],
    metavar="PACKAGE",
    help="Resolve one or more packages already in pnpm-lock.yaml again, taking "
    "the newest version their dependents accept. Every other package keeps "
    "the version it has.\n"
    "Use the format: '<dependency>' (e.g. '--upgrade-package cross-spawn')",
)
@CommandArgument(
    "-f",
    "--force",
    action="store_true",
    help="Discard pnpm-lock.yaml and resolve again, taking the newest versions "
    "that satisfy third_party/node/package.json. Without this, a dependency "
    "already in the lock file keeps the version it has.",
)
@CommandArgument(
    "--ignore-modified",
    action="store_true",
    default=False,
    help="Ignore modified files under third_party/node in the current checkout.",
)
def vendor_node(command_context, add, remove, upgrade_package, force, ignore_modified):
    from mozbuild.vendor.vendor_node import VendorNode

    if upgrade_package and force:
        command_context.log(
            logging.ERROR,
            "vendor-node-upgrade-package-and-force",
            {},
            "--upgrade-package cannot be combined with --force, which resolves "
            "every package again.",
        )
        return 1

    vendor_command = command_context._spawn(VendorNode)
    return vendor_command.vendor(
        add=add,
        remove=remove,
        upgrade_package=upgrade_package,
        force=force,
        ignore_modified=ignore_modified,
    )
