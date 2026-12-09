# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2101457 - Migrate devtools Eyedropper strings to Fluent, part {index}."""

    ctx.add_transforms(
        "devtools/shared/highlighters.ftl",
        "devtools/shared/highlighters.ftl",
        transforms_from(
            """
eyedropper-color-copied = { COPY(from_path, "colorValue.copied") }
""",
            from_path="devtools/shared/eyedropper.properties",
        ),
    )
