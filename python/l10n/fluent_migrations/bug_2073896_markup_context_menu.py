# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import re

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE, transforms_from
from fluent.migrate.transforms import COPY, REPLACE, Transform

# Locales that reuse the English accesskeys instead of picking their own.
EN_ACCESSKEY_LOCALES = {
    "as",
    "bn",
    "bn-BD",
    "bn-IN",
    "bo",
    "bqi",
    "brx",
    "en-CA",
    "en-GB",
    "en-US",
    "en-ZA",
    "gn",
    "gu-IN",
    "hi-IN",
    "ja",
    "ja-JP-mac",
    "km",
    "kn",
    "ko",
    "ks",
    "lb",
    "lo",
    "mai",
    "mr",
    "my",
    "ne-NP",
    "or",
    "pa-IN",
    "sat",
    "sco",
    "si",
    "skr",
    "ta",
    "ta-LK",
    "te",
    "tl",
    "trs",
    "ur",
    "vi",
    "zh-CN",
    "zh-TW",
}
DESCENDERS = "gjpqy"
NARROW = "ilI"


def english_accesskey(ctx, reference_path, reference_key):
    msg_key, _, attr_key = reference_key.partition(".")
    for entry in ctx.reference_resources[reference_path].body:
        if isinstance(entry, FTL.Message) and entry.id.name == msg_key:
            for attribute in entry.attributes:
                if attribute.id.name == attr_key:
                    return attribute.value.clone()
    raise KeyError(f"{reference_key} not found in {reference_path}")


class EN_OR_LOCALE_ACCESSKEY(COPY):
    """Pick the en-US accesskey for locales that use the English accesskey,
    otherwise copy the accesskey the locale currently uses.
    """

    def __init__(self, path, key, reference_path, reference_key):
        super().__init__(path, key)
        self.reference_path = reference_path
        self.reference_key = reference_key

    def __call__(self, ctx):
        if ctx.locale in EN_ACCESSKEY_LOCALES:
            return english_accesskey(ctx, self.reference_path, self.reference_key)
        return super().__call__(ctx)


class ACCESSKEY_FROM_LABEL(COPY):
    """Pick an accesskey from the text of a translated label, preferring
    characters that are neither narrow nor have descenders.

    The English accesskey is read from `reference_key` in the reference FTL
    file at `reference_path`.
    """

    def __init__(self, path, key, reference_path, reference_key):
        super().__init__(path, key)
        self.reference_path = reference_path
        self.reference_key = reference_key

    def __call__(self, ctx):
        if ctx.locale in EN_ACCESSKEY_LOCALES:
            return english_accesskey(ctx, self.reference_path, self.reference_key)
        pattern = super().__call__(ctx)
        label = "".join(
            element.value
            for element in pattern.elements
            if isinstance(element, FTL.TextElement)
        )
        label = re.sub(r"%(\d+\$)?S", "", label)
        candidates = [c for c in label if c.isalpha()]
        for allowed in (
            lambda c: c not in NARROW and c not in DESCENDERS,
            lambda c: c not in DESCENDERS,
            lambda c: True,
        ):
            for c in candidates:
                if allowed(c):
                    return Transform.pattern_of(FTL.TextElement(c))
        return english_accesskey(ctx, self.reference_path, self.reference_key)


def migrate(ctx):
    """Bug 2073896 - Migrate the Inspector markup view's context menu to Fluent, part {index}."""

    source = "devtools/client/inspector.properties"
    toolbox_source = "devtools/client/toolbox.properties"
    target = "devtools/client/inspector.ftl"

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
markup-context-menu-edit-as-html =
    .label = { COPY(from_path, "inspectorHTMLEdit.label") }
    .accesskey = { COPY(from_path, "inspectorHTMLEdit.accesskey") }
markup-context-menu-edit-as-svg =
    .label = { COPY(from_path, "inspectorSVGEdit.label") }
    .accesskey = { COPY(from_path, "inspectorHTMLEdit.accesskey") }
markup-context-menu-edit-as-mathml =
    .label = { COPY(from_path, "inspectorMathMLEdit.label") }
    .accesskey = { COPY(from_path, "inspectorHTMLEdit.accesskey") }
markup-context-menu-edit-as-xml =
    .label = { COPY(from_path, "inspectorXMLEdit.label") }
    .accesskey = { COPY(from_path, "inspectorHTMLEdit.accesskey") }
markup-context-menu-delete-node =
    .label = { COPY(from_path, "inspectorHTMLDelete.label") }
    .accesskey = { COPY(from_path, "inspectorHTMLDelete.accesskey") }
markup-context-menu-attributes =
    .label = { COPY(from_path, "inspectorAttributesSubmenu.label") }
    .accesskey = { COPY(from_path, "inspectorAttributesSubmenu.accesskey") }
markup-context-menu-scroll-into-view =
    .label = { COPY(from_path, "inspectorScrollNodeIntoView.label") }
    .accesskey = { COPY(from_path, "inspectorScrollNodeIntoView.accesskey") }
markup-context-menu-copy-inner-html =
    .label = { COPY(from_path, "inspectorCopyInnerHTML.label") }
    .accesskey = { COPY(from_path, "inspectorCopyInnerHTML.accesskey") }
markup-context-menu-copy-outer-html =
    .label = { COPY(from_path, "inspectorCopyOuterHTML.label") }
    .accesskey = { COPY(from_path, "inspectorCopyOuterHTML.accesskey") }
markup-context-menu-copy-css-selector =
    .label = { COPY(from_path, "inspectorCopyCSSSelector.label") }
    .accesskey = { COPY(from_path, "inspectorCopyCSSSelector.accesskey") }
markup-context-menu-copy-css-path =
    .label = { COPY(from_path, "inspectorCopyCSSPath.label") }
    .accesskey = { COPY(from_path, "inspectorCopyCSSPath.accesskey") }
markup-context-menu-copy-xpath =
    .label = { COPY(from_path, "inspectorCopyXPath.label") }
    .accesskey = { COPY(from_path, "inspectorCopyXPath.accesskey") }
""",
            from_path=source,
        ),
    )

    def message(id, label, accesskey):
        return FTL.Message(
            id=FTL.Identifier(id),
            attributes=[
                FTL.Attribute(id=FTL.Identifier("label"), value=label),
                FTL.Attribute(id=FTL.Identifier("accesskey"), value=accesskey),
            ],
        )

    def changed_accesskey(id, key):
        return EN_OR_LOCALE_ACCESSKEY(source, key, target, f"{id}.accesskey")

    def new_accesskey(id, path, label_key):
        return ACCESSKEY_FROM_LABEL(path, label_key, target, f"{id}.accesskey")

    ctx.add_transforms(
        target,
        target,
        [
            message(
                "markup-context-menu-create-new-node",
                COPY(source, "inspectorAddNode.label"),
                changed_accesskey(
                    "markup-context-menu-create-new-node", "inspectorAddNode.accesskey"
                ),
            ),
            message(
                "markup-context-menu-duplicate-node",
                COPY(source, "inspectorDuplicateNode.label"),
                new_accesskey(
                    "markup-context-menu-duplicate-node",
                    source,
                    "inspectorDuplicateNode.label",
                ),
            ),
            message(
                "markup-context-menu-break-on",
                COPY(source, "inspectorBreakpointSubmenu.label"),
                new_accesskey(
                    "markup-context-menu-break-on",
                    source,
                    "inspectorBreakpointSubmenu.label",
                ),
            ),
            message(
                "markup-context-menu-use-in-console",
                COPY(source, "inspectorUseInConsole.label"),
                new_accesskey(
                    "markup-context-menu-use-in-console",
                    source,
                    "inspectorUseInConsole.label",
                ),
            ),
            message(
                "markup-context-menu-show-dom-properties",
                COPY(source, "inspectorShowDOMProperties.label"),
                new_accesskey(
                    "markup-context-menu-show-dom-properties",
                    source,
                    "inspectorShowDOMProperties.label",
                ),
            ),
            message(
                "markup-context-menu-show-accessibility-properties",
                COPY(source, "inspectorShowAccessibilityProperties.label"),
                new_accesskey(
                    "markup-context-menu-show-accessibility-properties",
                    source,
                    "inspectorShowAccessibilityProperties.label",
                ),
            ),
            message(
                "markup-context-menu-show-custom-element",
                COPY(source, "inspectorCustomElementDefinition.label"),
                new_accesskey(
                    "markup-context-menu-show-custom-element",
                    source,
                    "inspectorCustomElementDefinition.label",
                ),
            ),
            message(
                "markup-context-menu-change-pseudo-class",
                COPY(source, "inspectorPseudoClassSubmenu.label"),
                new_accesskey(
                    "markup-context-menu-change-pseudo-class",
                    source,
                    "inspectorPseudoClassSubmenu.label",
                ),
            ),
            message(
                "markup-context-menu-screenshot-node",
                COPY(source, "inspectorScreenshotNode.label"),
                new_accesskey(
                    "markup-context-menu-screenshot-node",
                    source,
                    "inspectorScreenshotNode.label",
                ),
            ),
            message(
                "markup-context-menu-copy",
                COPY(source, "inspectorCopyHTMLSubmenu.label"),
                new_accesskey(
                    "markup-context-menu-copy", source, "inspectorCopyHTMLSubmenu.label"
                ),
            ),
            message(
                "markup-context-menu-paste",
                COPY(source, "inspectorPasteHTMLSubmenu.label"),
                new_accesskey(
                    "markup-context-menu-paste",
                    source,
                    "inspectorPasteHTMLSubmenu.label",
                ),
            ),
            message(
                "markup-context-menu-expand-all",
                COPY(source, "inspectorExpandNode.label"),
                new_accesskey(
                    "markup-context-menu-expand-all",
                    source,
                    "inspectorExpandNode.label",
                ),
            ),
            message(
                "markup-context-menu-collapse-all",
                COPY(source, "inspectorCollapseAll.label"),
                new_accesskey(
                    "markup-context-menu-collapse-all",
                    source,
                    "inspectorCollapseAll.label",
                ),
            ),
            message(
                "markup-context-menu-open-link-in-new-tab",
                COPY(source, "inspector.menu.openUrlInNewTab.label"),
                new_accesskey(
                    "markup-context-menu-open-link-in-new-tab",
                    source,
                    "inspector.menu.openUrlInNewTab.label",
                ),
            ),
            message(
                "markup-context-menu-open-in-style-editor",
                COPY(toolbox_source, "toolbox.viewCssSourceInStyleEditor.label"),
                new_accesskey(
                    "markup-context-menu-open-in-style-editor",
                    toolbox_source,
                    "toolbox.viewCssSourceInStyleEditor.label",
                ),
            ),
            message(
                "markup-context-menu-open-in-debugger",
                COPY(toolbox_source, "toolbox.viewJsSourceInDebugger.label"),
                new_accesskey(
                    "markup-context-menu-open-in-debugger",
                    toolbox_source,
                    "toolbox.viewJsSourceInDebugger.label",
                ),
            ),
            message(
                "markup-context-menu-copy-link-address",
                COPY(source, "inspector.menu.copyUrlToClipboard.label"),
                new_accesskey(
                    "markup-context-menu-copy-link-address",
                    source,
                    "inspector.menu.copyUrlToClipboard.label",
                ),
            ),
            message(
                "markup-context-menu-select-element",
                REPLACE(
                    source,
                    "inspector.menu.selectElement.label",
                    {"%1$S": VARIABLE_REFERENCE("id")},
                ),
                new_accesskey(
                    "markup-context-menu-select-element",
                    source,
                    "inspector.menu.selectElement.label",
                ),
            ),
            message(
                "markup-context-menu-copy-image-data-url",
                COPY(source, "inspectorImageDataUri.label"),
                new_accesskey(
                    "markup-context-menu-copy-image-data-url",
                    source,
                    "inspectorImageDataUri.label",
                ),
            ),
        ],
    )
