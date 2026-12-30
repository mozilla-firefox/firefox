# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2111412 - Rename the Smart Window single-page onboarding strings, part {index}."""

    source = "browser/browser/aiWindow.ftl"
    ctx.add_transforms(
        source,
        source,
        transforms_from(
            """
smartwindow-firstrun-title = {COPY_PATTERN(from_path, "smartwindow-onboarding-title")}
smartwindow-firstrun-subtitle = {COPY_PATTERN(from_path, "smartwindow-onboarding-subtitle")}
""",
            from_path=source,
        ),
    )
