# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2090633 - Drop the access key from Use Selection for Find, part {index}."""

    path = "browser/browser/menubar.ftl"
    ctx.add_transforms(
        path,
        path,
        transforms_from(
            """
menu-edit-use-selection-for-find =
    .label = {COPY_PATTERN(from_path, "menu-edit-find-selection.label")}
""",
            from_path=path,
        ),
    )
