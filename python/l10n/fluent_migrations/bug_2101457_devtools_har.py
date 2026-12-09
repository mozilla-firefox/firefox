# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2101457 - Migrate devtools HAR export strings to Fluent, part {index}."""

    ctx.add_transforms(
        "devtools/client/netmonitor.ftl",
        "devtools/client/netmonitor.ftl",
        transforms_from(
            """
network-har-request-bodies-not-included = { COPY(from_path, "har.requestBodyNotIncluded") }
network-har-response-bodies-not-included = { COPY(from_path, "har.responseBodyNotIncluded") }
""",
            from_path="devtools/client/har.properties",
        ),
    )
