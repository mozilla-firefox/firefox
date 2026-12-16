# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate import CONCAT, COPY, REPLACE
from fluent.migrate.helpers import VARIABLE_REFERENCE, transforms_from


def migrate(ctx):
    """Bug 2103384 - Migrate DevTools accessibility.properties files to Fluent, part {index}."""

    client = "devtools/client/accessibility.properties"
    shared = "devtools/shared/accessibility.properties"
    inspector = "devtools/client/inspector.properties"

    sources = {
        client: lambda key: COPY(client, key),
        shared: lambda key: COPY(shared, key),
    }

    def message(id, path, key, attributes=None):
        copy = sources[path]
        return FTL.Message(
            id=FTL.Identifier(id),
            value=copy(key) if key else None,
            attributes=[
                FTL.Attribute(id=FTL.Identifier(name), value=copy(attr_key))
                for name, attr_key in (attributes or {}).items()
            ],
        )

    def with_link(key):
        return REPLACE(
            client,
            key,
            {
                "%1$S": CONCAT(
                    FTL.TextElement("<a>"),
                    COPY(client, "accessibility.learnMore"),
                    FTL.TextElement("</a>"),
                )
            },
        )

    def against_background(key):
        return REPLACE(
            client,
            key,
            {
                "%1$S": REPLACE(
                    inspector,
                    "colorPickerTooltip.contrastAgainstBgTitle",
                    {"%1$S": VARIABLE_REFERENCE("backgroundColor")},
                )
            },
        )

    target = "devtools/client/accessibility.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            message("accessibility-logo", client, None, {"alt": "accessibility.logo"}),
            FTL.Message(
                id=FTL.Identifier("accessibility-description-general"),
                value=with_link("accessibility.description.general.p1"),
            ),
            message(
                "accessibility-enable-disabled-by-pref",
                client,
                "accessibility.enable.disabledTitle",
            ),
            message("accessibility-pick-button-tooltip", client, "accessibility.pick"),
            message(
                "accessibility-tree-filters-label",
                client,
                "accessibility.tree.filters",
            ),
            message(
                "accessibility-prefs-button-tooltip",
                client,
                "accessibility.tree.filters.prefs",
            ),
            message(
                "accessibility-pref-scroll-into-view",
                client,
                None,
                {
                    "label": "accessibility.pref.scroll.into.view.label",
                    "title": "accessibility.pref.scroll.into.view.title",
                },
            ),
            message(
                "accessibility-prefs-documentation",
                client,
                None,
                {
                    "label": "accessibility.documentation.label",
                    "title": "accessibility.learnMore",
                },
            ),
            message(
                "accessibility-simulation-label", client, "accessibility.simulation"
            ),
            message(
                "accessibility-display-tabbing-order",
                client,
                "accessibility.toolbar.displayTabbingOrder.label",
                {"title": "accessibility.toolbar.displayTabbingOrder.tooltip"},
            ),
            message("accessibility-filter-none", client, "accessibility.filter.none"),
            message("accessibility-filter-all", client, "accessibility.filter.all2"),
            message(
                "accessibility-filter-contrast",
                client,
                "accessibility.filter.contrast",
            ),
            message(
                "accessibility-filter-keyboard",
                client,
                "accessibility.filter.keyboard",
            ),
            message(
                "accessibility-filter-text-label",
                client,
                "accessibility.filter.textLabel",
            ),
            message(
                "accessibility-simulation-protanopia",
                client,
                "accessibility.simulation.protanopia",
            ),
            message(
                "accessibility-simulation-deuteranopia",
                client,
                "accessibility.simulation.deuteranopia",
            ),
            message(
                "accessibility-simulation-tritanopia",
                client,
                "accessibility.simulation.tritanopia",
            ),
            message(
                "accessibility-simulation-contrast-loss",
                client,
                "accessibility.simulation.contrastLoss",
            ),
            message(
                "accessibility-simulation-achromatopsia",
                client,
                "accessibility.simulation.achromatopsia",
            ),
            message(
                "accessibility-simulation-documentation",
                client,
                "accessibility.documentation.label",
            ),
            message("accessibility-tree-label", client, "accessibility.treeName"),
            message("accessibility-tree-header-role", client, "accessibility.role"),
            message("accessibility-tree-header-name", client, "accessibility.name"),
            message(
                "accessibility-tree-print-to-json",
                client,
                "accessibility.tree.menu.printToJSON",
            ),
            message("accessibility-badges-label", client, "accessibility.badges"),
            message(
                "accessibility-badge-contrast",
                client,
                "accessibility.badge.contrast",
                {
                    "aria-label": "accessibility.badge.contrast.warning",
                    "title": "accessibility.badge.contrast.tooltip",
                },
            ),
            message(
                "accessibility-badge-keyboard",
                client,
                "accessibility.badge.keyboard",
                {"title": "accessibility.badge.keyboard.tooltip"},
            ),
            message(
                "accessibility-badge-text-label",
                client,
                "accessibility.badge.textLabel",
                {"title": "accessibility.badge.textLabel.tooltip"},
            ),
            message(
                "accessibility-sidebar-checks-header", client, "accessibility.checks"
            ),
            message(
                "accessibility-sidebar-properties-header",
                client,
                "accessibility.properties",
            ),
            message(
                "accessibility-checks-empty", client, "accessibility.checks.empty2"
            ),
            message(
                "accessibility-accessible-not-available",
                client,
                "accessibility.accessible.notAvailable",
            ),
            message(
                "accessibility-select-in-tree-tooltip",
                client,
                "accessibility.accessible.selectElement.title",
            ),
            message(
                "accessibility-select-in-inspector-tooltip",
                client,
                "accessibility.accessible.selectNodeInInspector.title",
            ),
            message(
                "accessibility-contrast-header",
                client,
                "accessibility.contrast.header",
            ),
            message(
                "accessibility-contrast-error", client, "accessibility.contrast.error"
            ),
            message(
                "accessibility-contrast-large-text",
                client,
                "accessibility.contrast.large.text",
                {"title": "accessibility.contrast.large.title"},
            ),
            FTL.Message(
                id=FTL.Identifier("accessibility-contrast-annotation-aa"),
                value=with_link("accessibility.contrast.annotation.AA"),
            ),
            FTL.Message(
                id=FTL.Identifier("accessibility-contrast-annotation-aaa"),
                value=with_link("accessibility.contrast.annotation.AAA"),
            ),
            FTL.Message(
                id=FTL.Identifier("accessibility-contrast-annotation-fail"),
                value=with_link("accessibility.contrast.annotation.FAIL"),
            ),
        ],
    )

    target = "devtools/client/colorpicker.ftl"
    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
colorpicker-tooltip-spectrum-dragger-title = {COPY_PATTERN(from_path, "colorpicker-tooltip-spectrum-dragger-title")}
colorpicker-tooltip-eyedropper-title = {COPY_PATTERN(from_path, "colorpicker-tooltip-eyedropper-title")}
colorpicker-tooltip-color-name-title = {COPY_PATTERN(from_path, "colorpicker-tooltip-color-name-title")}
colorpicker-tooltip-hue-slider-title = {COPY_PATTERN(from_path, "colorpicker-tooltip-hue-slider-title")}
colorpicker-tooltip-alpha-slider-title = {COPY_PATTERN(from_path, "colorpicker-tooltip-alpha-slider-title")}
""",
            from_path="devtools/client/inspector.ftl",
        ),
    )
    ctx.add_transforms(
        target,
        target,
        [
            message(
                "colorpicker-tooltip-contrast-label",
                shared,
                "accessibility.contrast.ratio.label",
            ),
            FTL.Message(
                id=FTL.Identifier("colorpicker-tooltip-contrast-label-large-text"),
                value=REPLACE(
                    inspector,
                    "colorPickerTooltip.contrast.large.title",
                    {"%1$S": VARIABLE_REFERENCE("largeText")},
                ),
            ),
            message(
                "colorpicker-tooltip-contrast-large-text",
                client,
                "accessibility.contrast.large.text",
                {"title": "accessibility.contrast.large.title"},
            ),
            message(
                "colorpicker-tooltip-contrast-error",
                client,
                "accessibility.contrast.error",
                {"title": "accessibility.contrast.annotation.transparent.error"},
            ),
            message(
                "colorpicker-tooltip-contrast-learn-more",
                client,
                "accessibility.learnMore",
            ),
            FTL.Message(
                id=FTL.Identifier("colorpicker-tooltip-contrast-aa"),
                value=against_background("accessibility.contrast.annotation.AA"),
            ),
            FTL.Message(
                id=FTL.Identifier("colorpicker-tooltip-contrast-aaa"),
                value=against_background("accessibility.contrast.annotation.AAA"),
            ),
            FTL.Message(
                id=FTL.Identifier("colorpicker-tooltip-contrast-fail"),
                value=against_background("accessibility.contrast.annotation.FAIL"),
            ),
        ],
    )

    target = "devtools/shared/highlighters.ftl"
    issues = {
        "text-label-issue-area": "text.label.issue.area",
        "text-label-issue-dialog": "text.label.issue.dialog",
        "text-label-issue-document-title": "text.label.issue.document.title",
        "text-label-issue-embed": "text.label.issue.embed",
        "text-label-issue-figure": "text.label.issue.figure",
        "text-label-issue-fieldset": "text.label.issue.fieldset",
        "text-label-issue-fieldset-legend": "text.label.issue.fieldset.legend2",
        "text-label-issue-form": "text.label.issue.form",
        "text-label-issue-form-visible": "text.label.issue.form.visible",
        "text-label-issue-frame": "text.label.issue.frame",
        "text-label-issue-glyph": "text.label.issue.glyph",
        "text-label-issue-heading": "text.label.issue.heading",
        "text-label-issue-heading-content": "text.label.issue.heading.content",
        "text-label-issue-iframe": "text.label.issue.iframe",
        "text-label-issue-image": "text.label.issue.image",
        "text-label-issue-interactive": "text.label.issue.interactive",
        "text-label-issue-optgroup-label": "text.label.issue.optgroup.label2",
        "text-label-issue-toolbar": "text.label.issue.toolbar",
        "keyboard-issue-semantics": "keyboard.issue.semantics",
        "keyboard-issue-tabindex": "keyboard.issue.tabindex",
        "keyboard-issue-action": "keyboard.issue.action",
        "keyboard-issue-focusable": "keyboard.issue.focusable",
        "keyboard-issue-focus-visible": "keyboard.issue.focus.visible",
        "keyboard-issue-mouse-only": "keyboard.issue.mouse.only",
    }
    ctx.add_transforms(
        target,
        target,
        [
            message(
                "accessibility-infobar-contrast-label",
                shared,
                "accessibility.contrast.ratio.label",
            ),
            message(
                "accessibility-infobar-contrast-label-large-text",
                shared,
                "accessibility.contrast.ratio.label.large",
            ),
            message(
                "accessibility-infobar-contrast-error",
                shared,
                "accessibility.contrast.ratio.error",
            ),
        ]
        + [
            message(f"accessibility-infobar-{id}", shared, f"accessibility.{key}")
            for id, key in issues.items()
        ],
    )
