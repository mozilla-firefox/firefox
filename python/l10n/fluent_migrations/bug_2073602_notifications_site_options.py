# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2073602 - Make the notification state on each Notifications row a dropdown, part {index}."""

    source = "browser/browser/preferences/preferences.ftl"
    target = source

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
notifications-option-always =
    .label = {COPY_PATTERN(from_path, "notifications-state-always")}
notifications-option-allow =
    .label = {COPY_PATTERN(from_path, "notifications-state-allow")}
notifications-option-never =
    .label = {COPY_PATTERN(from_path, "notifications-state-never")}
""",
            from_path=source,
        ),
    )
