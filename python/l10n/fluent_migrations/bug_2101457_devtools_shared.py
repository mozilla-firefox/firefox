# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import REPLACE


def migrate(ctx):
    """Bug 2101457 - Migrate devtools shared.properties strings to Fluent, part {index}."""

    source = "devtools/client/shared.properties"
    target = "devtools/client/boxmodel.ftl"

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("boxmodel-dimensions"),
                value=REPLACE(
                    source,
                    "dimensions",
                    {
                        "%1$S": VARIABLE_REFERENCE("width"),
                        "%2$S": VARIABLE_REFERENCE("height"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("boxmodel-size-label"),
                value=REPLACE(
                    source,
                    "boxModelSize.accessibleLabel",
                    {
                        "%1$S": VARIABLE_REFERENCE("width"),
                        "%2$S": VARIABLE_REFERENCE("height"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("boxmodel-info-label"),
                value=REPLACE(
                    source,
                    "boxModelInfo.accessibleLabel",
                    {
                        "%1$S": VARIABLE_REFERENCE("width"),
                        "%2$S": VARIABLE_REFERENCE("height"),
                        "%3$S": VARIABLE_REFERENCE("position"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("boxmodel-editable-label"),
                value=REPLACE(
                    source,
                    "boxModelEditable.accessibleLabel",
                    {
                        "%1$S": VARIABLE_REFERENCE("property"),
                        "%2$S": VARIABLE_REFERENCE("value"),
                    },
                ),
            ),
        ],
    )
