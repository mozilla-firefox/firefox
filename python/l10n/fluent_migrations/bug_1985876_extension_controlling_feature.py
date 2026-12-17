# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 1985876 - Add a generic extension-controlling-feature string, part {index}."""

    source = "browser/browser/preferences/preferences.ftl"
    target = source
    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
extension-controlling-feature = {COPY_PATTERN(from_path, "extension-controlling-password-saving-noicon")}
""",
            from_path=source,
        ),
    )
