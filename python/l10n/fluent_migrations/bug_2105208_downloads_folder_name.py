# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2105208 - Migrate downloads.properties to Fluent, part {index}."""

    source = "toolkit/chrome/mozapps/downloads/downloads.properties"
    target = "toolkit/toolkit/downloads/downloadUI.ftl"
    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
download-ui-downloads-folder-name = {COPY(from_path, "downloadsFolder")}
""",
            from_path=source,
        ),
    )
