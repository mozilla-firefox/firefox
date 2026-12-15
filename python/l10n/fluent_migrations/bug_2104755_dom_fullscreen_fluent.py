# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.transforms import COPY


def migrate(ctx):
    """Bug 2104755 - Migrate fullscreen console messages from dom.properties to Fluent, part {index}."""

    source = "dom/chrome/dom/dom.properties"
    target = "dom/dom/dom.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(id=FTL.Identifier(new_id), value=COPY(source, old_id))
            for new_id, old_id in (
                ("dom-fullscreen-denied-disabled", "FullscreenDeniedDisabled"),
                ("dom-fullscreen-denied-pip", "FullscreenDeniedPiP"),
                ("dom-fullscreen-denied-hidden", "FullscreenDeniedHidden"),
                ("dom-fullscreen-denied-html-dialog", "FullscreenDeniedHTMLDialog"),
                (
                    "dom-fullscreen-denied-container-not-allowed",
                    "FullscreenDeniedContainerNotAllowed",
                ),
                (
                    "dom-fullscreen-denied-not-input-driven",
                    "FullscreenDeniedNotInputDriven",
                ),
                (
                    "dom-fullscreen-denied-mouse-event-only-left-button",
                    "FullscreenDeniedMouseEventOnlyLeftBtn",
                ),
                (
                    "dom-fullscreen-denied-not-html-svg-or-mathml",
                    "FullscreenDeniedNotHTMLSVGOrMathML",
                ),
                (
                    "dom-fullscreen-denied-not-in-document",
                    "FullscreenDeniedNotInDocument",
                ),
                (
                    "dom-fullscreen-denied-moved-document",
                    "FullscreenDeniedMovedDocument",
                ),
                ("dom-fullscreen-denied-lost-window", "FullscreenDeniedLostWindow"),
                ("dom-fullscreen-denied-popover-open", "FullscreenDeniedPopoverOpen"),
                (
                    "dom-fullscreen-denied-subdocument-fullscreen",
                    "FullscreenDeniedSubDocFullscreen",
                ),
                (
                    "dom-fullscreen-denied-not-focused-tab",
                    "FullscreenDeniedNotFocusedTab",
                ),
                (
                    "dom-fullscreen-denied-permissions-policy",
                    "FullscreenDeniedPermissionsPolicy",
                ),
                ("dom-fullscreen-exit-window-focus", "FullscreenExitWindowFocus"),
                ("dom-fullscreen-element-removed", "RemovedFullscreenElement"),
            )
        ],
    )
