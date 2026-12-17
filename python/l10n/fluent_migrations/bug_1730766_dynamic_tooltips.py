# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 1730766 - Migrate dynamic shortcut tooltips from browser.properties to Fluent, part {index}."""

    source = "browser/chrome/browser/browser.properties"
    target = "browser/browser/browser.ftl"

    def tooltip(message_id, key):
        return FTL.Message(
            id=FTL.Identifier(message_id),
            value=REPLACE(
                source,
                key,
                {"%1$S": VARIABLE_REFERENCE("shortcut")},
            ),
        )

    ctx.add_transforms(
        target,
        target,
        [
            tooltip(
                "dynamic-shortcut-tooltip-bookmarks-menu", "bookmarksMenuButton.tooltip"
            ),
            tooltip("dynamic-shortcut-tooltip-reload", "reloadButton.tooltip"),
            tooltip("dynamic-shortcut-tooltip-stop", "stopButton.tooltip"),
            tooltip("dynamic-shortcut-tooltip-downloads", "downloads.tooltip"),
            tooltip("dynamic-shortcut-tooltip-fullscreen", "fullscreenButton.tooltip"),
            tooltip("dynamic-shortcut-tooltip-new-window", "newWindowButton.tooltip"),
            tooltip("dynamic-shortcut-tooltip-new-tab", "newTabButton.tooltip"),
            tooltip(
                "dynamic-shortcut-tooltip-new-tab-container",
                "newTabContainer.tooltip",
            ),
            tooltip(
                "dynamic-shortcut-tooltip-urlbar-zoom-reset",
                "urlbar-zoom-button.tooltip",
            ),
            tooltip("dynamic-shortcut-tooltip-zoom-reset", "zoomReset-button.tooltip"),
            tooltip("dynamic-shortcut-tooltip-zoom-in", "zoomEnlarge-button.tooltip"),
            tooltip("dynamic-shortcut-tooltip-zoom-out", "zoomReduce-button.tooltip"),
            tooltip(
                "dynamic-shortcut-tooltip-reader-mode", "reader-mode-button.tooltip"
            ),
            FTL.Message(
                id=FTL.Identifier("dynamic-shortcut-tooltip-new-tab-always-container"),
                value=COPY(source, "newTabAlwaysContainer.tooltip"),
            ),
        ],
    )
