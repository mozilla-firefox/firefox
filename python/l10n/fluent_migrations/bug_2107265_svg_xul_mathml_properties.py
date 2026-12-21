# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 2107265 - Migrate svg.properties, xul.properties and mathml.properties to Fluent, part {index}."""

    target = "dom/dom/dom.ftl"

    svg = "dom/chrome/svg/svg.properties"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("dom-svg-attribute-parse-warning"),
                value=REPLACE(
                    svg,
                    "AttributeParseWarning",
                    {
                        "%1$S": VARIABLE_REFERENCE("attribute"),
                        "%2$S": VARIABLE_REFERENCE("value"),
                    },
                ),
            ),
        ],
    )

    xul = "dom/chrome/layout/xul.properties"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("dom-xul-processing-instruction-not-in-prolog"),
                value=REPLACE(
                    xul,
                    "PINotInProlog2",
                    {"%1$S": VARIABLE_REFERENCE("target")},
                ),
            ),
        ],
    )

    mathml = "dom/chrome/mathml/mathml.properties"
    layout_target = "dom/dom/layout.ftl"
    ctx.add_transforms(
        layout_target,
        layout_target,
        [
            FTL.Message(
                id=FTL.Identifier("mathml-invalid-child"),
                value=REPLACE(
                    mathml,
                    "InvalidChild",
                    {
                        "%1$S": VARIABLE_REFERENCE("childTag"),
                        "%2$S": VARIABLE_REFERENCE("parentTag"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("mathml-incorrect-child-count"),
                value=REPLACE(
                    mathml,
                    "ChildCountIncorrect",
                    {"%1$S": VARIABLE_REFERENCE("tagName")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("mathml-duplicate-mprescripts"),
                value=COPY(mathml, "DuplicateMprescripts"),
            ),
            FTL.Message(
                id=FTL.Identifier("mathml-no-base"),
                value=COPY(mathml, "NoBase"),
            ),
            FTL.Message(
                id=FTL.Identifier("mathml-sub-sup-mismatch"),
                value=COPY(mathml, "SubSupMismatch"),
            ),
            FTL.Message(
                id=FTL.Identifier("mathml-attribute-parsing-error"),
                value=REPLACE(
                    mathml,
                    "AttributeParsingError",
                    {
                        "%1$S": VARIABLE_REFERENCE("value"),
                        "%2$S": VARIABLE_REFERENCE("attribute"),
                        "%3$S": VARIABLE_REFERENCE("tagName"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("mathml-attribute-parsing-error-no-tag"),
                value=REPLACE(
                    mathml,
                    "AttributeParsingErrorNoTag",
                    {
                        "%1$S": VARIABLE_REFERENCE("value"),
                        "%2$S": VARIABLE_REFERENCE("attribute"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("mathml-length-parsing-error"),
                value=REPLACE(
                    mathml,
                    "LengthParsingError",
                    {"%1$S": VARIABLE_REFERENCE("value")},
                ),
            ),
        ],
    )
