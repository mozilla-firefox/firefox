# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 2101113 - Migrate AccessFu.properties to Fluent, part {index}."""

    source = "dom/chrome/accessibility/AccessFu.properties"
    target = "dom/dom/accessible.ftl"

    def message(l10n_id, value):
        return FTL.Message(id=FTL.Identifier(l10n_id), value=value)

    roles = [
        "menubar",
        "scrollbar",
        "menupopup",
        "pane",
        "toolbar",
        "statusbar",
        "columnheader",
        "rowheader",
        "link",
        "outline",
        "outlineitem",
        "propertypage",
        "combobox",
        "spinbutton",
        "diagram",
        "animation",
        "buttonmenu",
        "whitespace",
        "pagetablist",
        "canvas",
        "checkmenuitem",
        "radiomenuitem",
        "textcontainer",
        "togglebutton",
        "treetable",
        "caption",
        "comboboxlist",
        "comboboxoption",
        "imagemap",
        "listboxoption",
        "listbox",
        "flatequation",
        "definitionlist",
        "mathmltable",
        "mathmlcell",
        "mathmlenclosed",
        "mathmlfraction",
        "mathmlroot",
        "mathmlsquareroot",
        "subscript",
        "superscript",
    ]

    reused = [
        ("a11y-role-alert", "alert"),
        ("a11y-role-dialog", "dialog"),
        ("a11y-role-document", "document"),
        ("a11y-role-separator", "separator"),
        ("a11y-role-heading", "heading"),
        ("a11y-role-note", "note"),
        ("a11y-role-figure", "figure"),
        ("a11y-role-term", "term"),
        ("a11y-role-definition", "definition"),
        ("a11y-role-summary", "summary"),
        ("a11y-role-tab", "pagetab"),
        ("a11y-landmark-banner", "banner"),
        ("a11y-landmark-complementary", "complementary"),
        ("a11y-landmark-main", "main"),
        ("a11y-landmark-navigation", "navigation"),
        ("a11y-landmark-search", "search"),
        ("a11y-landmark-region", "region"),
    ]

    ctx.add_transforms(
        target,
        target,
        [message(f"a11y-android-role-{key}", COPY(source, key)) for key in roles]
        + [message(l10n_id, COPY(source, key)) for l10n_id, key in reused]
        + [
            message(
                "a11y-android-heading-level",
                REPLACE(
                    source,
                    "headingLevel",
                    {"%1$S": VARIABLE_REFERENCE("level")},
                ),
            ),
            message("a11y-android-state-required", COPY(source, "stateRequired")),
            message(
                "a11y-android-state-partially-checked",
                COPY(source, "statePartiallyChecked"),
            ),
        ],
    )
