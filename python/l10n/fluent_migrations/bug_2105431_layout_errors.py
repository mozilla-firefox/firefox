# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE, transforms_from
from fluent.migrate.transforms import REPLACE


def number_without_grouping(name):
    return FTL.FunctionReference(
        id=FTL.Identifier("NUMBER"),
        arguments=FTL.CallArguments(
            positional=[VARIABLE_REFERENCE(name)],
            named=[
                FTL.NamedArgument(
                    name=FTL.Identifier("useGrouping"),
                    value=FTL.StringLiteral("false"),
                )
            ],
        ),
    )


def migrate(ctx):
    """Bug 2105431 - Migrate layout_errors.properties to Fluent, part {index}."""

    source = "dom/chrome/layout/layout_errors.properties"
    target = "dom/dom/layout.ftl"
    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
layout-image-map-rect-bounds-error = { COPY(from_path, "ImageMapRectBoundsError") }
layout-image-map-circle-wrong-number-of-coords = { COPY(from_path, "ImageMapCircleWrongNumberOfCoords") }
layout-image-map-circle-negative-radius = { COPY(from_path, "ImageMapCircleNegativeRadius") }
layout-image-map-poly-wrong-number-of-coords = { COPY(from_path, "ImageMapPolyWrongNumberOfCoords") }
layout-image-map-poly-odd-number-of-coords = { COPY(from_path, "ImageMapPolyOddNumberOfCoords") }
layout-forced-layout-start = { COPY(from_path, "ForcedLayoutStart") }
layout-compositor-animation-warning-non-scaling-stroke = { COPY(from_path, "CompositorAnimationWarningNonScalingStroke") }
layout-compositor-animation-warning-transform-svg = { COPY(from_path, "CompositorAnimationWarningTransformSVG") }
layout-compositor-animation-warning-transform-frame-inactive = { COPY(from_path, "CompositorAnimationWarningTransformFrameInactive") }
layout-compositor-animation-warning-transform-blocked-by-important-rules = { COPY(from_path, "CompositorAnimationWarningTransformIsBlockedByImportantRules") }
layout-compositor-animation-warning-opacity-frame-inactive = { COPY(from_path, "CompositorAnimationWarningOpacityFrameInactive") }
layout-compositor-animation-warning-has-rendering-observer = { COPY(from_path, "CompositorAnimationWarningHasRenderingObserver") }
layout-compositor-animation-warning-has-current-color = { COPY(from_path, "CompositorAnimationWarningHasCurrentColor") }
layout-compositor-animation-warning-maybe-anchor-or-ancestor-of = { COPY(from_path, "CompositorAnimationWarningMaybeAnchorOrAncestorOf") }
""",
            from_path=source,
        ),
    )

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("layout-scroll-linked-effect-found"),
                value=REPLACE(
                    source,
                    "ScrollLinkedEffectFound3",
                    {
                        "https://firefox-source-docs.mozilla.org/performance/scroll-linked_effects.html": VARIABLE_REFERENCE(
                            "url"
                        )
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("layout-principal-writing-mode-propagation-warning"),
                value=REPLACE(
                    source,
                    "PrincipalWritingModePropagationWarning",
                    {
                        "https://www.w3.org/TR/css-writing-modes-3/#principal-flow": VARIABLE_REFERENCE(
                            "url"
                        )
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("layout-scroll-anchoring-disabled-in-container"),
                value=REPLACE(
                    source,
                    "ScrollAnchoringDisabledInContainer",
                    {
                        "%1$S": VARIABLE_REFERENCE("adjustments"),
                        "%2$S": VARIABLE_REFERENCE("average"),
                        "%3$S": VARIABLE_REFERENCE("total"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier(
                    "layout-compositor-animation-warning-content-too-large-area"
                ),
                value=REPLACE(
                    source,
                    "CompositorAnimationWarningContentTooLargeArea",
                    {
                        "%1$S": number_without_grouping("frameArea"),
                        "%2$S": number_without_grouping("limitArea"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier(
                    "layout-compositor-animation-warning-content-too-large"
                ),
                value=REPLACE(
                    source,
                    "CompositorAnimationWarningContentTooLarge2",
                    {
                        "%1$S": number_without_grouping("frameWidth"),
                        "%2$S": number_without_grouping("frameHeight"),
                        "%3$S": number_without_grouping("viewportLimitWidth"),
                        "%4$S": number_without_grouping("viewportLimitHeight"),
                        "%5$S": number_without_grouping("absoluteLimitWidth"),
                        "%6$S": number_without_grouping("absoluteLimitHeight"),
                    },
                ),
            ),
        ],
    )
