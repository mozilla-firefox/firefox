# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2102332 - Migrate IP Protection auto-on confirmation hint string, part {index}."""

    path = "browser/browser/ipProtection.ftl"
    ctx.add_transforms(
        path,
        path,
        transforms_from(
            """
ip-protection-auto-on-confirmation-hint = {COPY_PATTERN(from_path, "ipprotection-connection-status-connected-1")}
""",
            from_path=path,
        ),
    )
