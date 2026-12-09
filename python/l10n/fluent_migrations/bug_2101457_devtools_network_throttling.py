# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE, transforms_from
from fluent.migrate.transforms import REPLACE


def migrate(ctx):
    """Bug 2101457 - Migrate devtools network throttling strings to Fluent, part {index}."""

    source = "devtools/client/network-throttling.properties"
    target = "devtools/client/network-throttling.ftl"

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
network-throttling-no-throttling = { COPY(from_path, "responsive.noThrottling") }
network-throttling-offline = { COPY(from_path, "responsive.offline") }
""",
            from_path=source,
        ),
    )

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("network-throttling-profile-description"),
                value=REPLACE(
                    source,
                    "throttling.profile.description",
                    {
                        "%1$S": VARIABLE_REFERENCE("downloadValue"),
                        "%2$S": VARIABLE_REFERENCE("downloadUnit"),
                        "%3$S": VARIABLE_REFERENCE("uploadValue"),
                        "%4$S": VARIABLE_REFERENCE("uploadUnit"),
                        "%5$S": VARIABLE_REFERENCE("latency"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("network-throttling-profile-label"),
                value=REPLACE(
                    source,
                    "throttling.profile.label",
                    {
                        "%1$S": VARIABLE_REFERENCE("name"),
                        "%2$S": VARIABLE_REFERENCE("downloadValue"),
                        "%3$S": VARIABLE_REFERENCE("downloadUnit"),
                        "%4$S": VARIABLE_REFERENCE("uploadValue"),
                        "%5$S": VARIABLE_REFERENCE("uploadUnit"),
                        "%6$S": VARIABLE_REFERENCE("latency"),
                    },
                ),
            ),
        ],
    )
