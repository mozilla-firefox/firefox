# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2105446 - Share the unnamed tab group label between sidebar panels, part {index}."""

    path = "browser/browser/sidebar.ftl"
    ctx.add_transforms(
        path,
        path,
        transforms_from(
            """
sidebar-tab-group-unnamed =
    .label = {COPY_PATTERN(from_path, "sidebar-syncedtabs-tab-group-unnamed.label")}
""",
            from_path=path,
        ),
    )
