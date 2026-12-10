# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE, transforms_from
from fluent.migrate.transforms import PLURALS, REPLACE, REPLACE_IN_TEXT


def migrate(ctx):
    """Bug 2103808 - Migrate devtools components.properties to Fluent, part {index}."""

    source = "devtools/client/components.properties"
    target = "devtools/client/components.ftl"

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
frame-unknown-source = { COPY(from_path, "frame.unknownSource") }
notification-box-close-button-tooltip = { COPY(from_path, "notificationBox.closeTooltip") }
app-error-boundary-file-bug-button = { COPY(from_path, "appErrorBoundary.fileBugButton") }
app-error-boundary-reload-panel-info = { COPY(from_path, "appErrorBoundary.reloadPanelInfo") }
search-modifier-regexp = { COPY(from_path, "searchModifier.regExpModifier") }
search-modifier-case-sensitive = { COPY(from_path, "searchModifier.caseSensitiveModifier") }
search-modifier-whole-word = { COPY(from_path, "searchModifier.wholeWordModifier") }
search-box-clear-button-title = { COPY(from_path, "searchBox.clearButtonTitle") }
tree-node-collapse-button-title = { COPY(from_path, "treeNode.collapseButtonTitle") }
tree-node-expand-button-title = { COPY(from_path, "treeNode.expandButtonTitle") }
source-search-no-results = { COPY(from_path, "editor.noResultsFound") }
source-search-next-result = { COPY(from_path, "editor.searchResults.nextResult") }
source-search-previous-result = { COPY(from_path, "editor.searchResults.prevResult") }
source-search-close = { COPY(from_path, "editor.searchResults.close") }
source-search-placeholder = { COPY(from_path, "sourceSearch.search.placeholder2") }
source-search-key = { COPY(from_path, "sourceSearch.search.key2") }
splitter-label = { COPY(from_path, "splitter.label") }
""",
            from_path=source,
        ),
    )

    def message(id, key, variables):
        return FTL.Message(
            id=FTL.Identifier(id),
            value=REPLACE(
                source,
                key,
                {
                    placeholder: VARIABLE_REFERENCE(name)
                    for placeholder, name in variables.items()
                },
            ),
        )

    def plural(id, key, selector, replacements):
        return FTL.Message(
            id=FTL.Identifier(id),
            value=PLURALS(
                source,
                key,
                VARIABLE_REFERENCE(selector),
                lambda text: REPLACE_IN_TEXT(
                    text,
                    {
                        placeholder: VARIABLE_REFERENCE(name)
                        for placeholder, name in replacements.items()
                    },
                ),
            ),
        )

    ctx.add_transforms(
        target,
        target,
        [
            message(
                "frame-view-source-in-debugger",
                "frame.viewsourceindebugger",
                {"%1$S": "url"},
            ),
            message(
                "frame-view-source-in-style-editor",
                "frame.viewsourceinstyleeditor",
                {"%1$S": "url"},
            ),
            message(
                "app-error-boundary-description",
                "appErrorBoundary.description",
                {"%1$S": "panel"},
            ),
            plural(
                "source-search-selected-result",
                "editor.searchResults1",
                "total",
                {"%d": "current", "#1": "total"},
            ),
            plural(
                "source-search-results-summary",
                "sourceSearch.resultsSummary2",
                "count",
                {"#1": "count"},
            ),
        ],
    )
