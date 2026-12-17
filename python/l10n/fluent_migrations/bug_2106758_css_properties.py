# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 2106758 - Migrate CSS parser errors and rendering warnings from css.properties to Fluent, part {index}."""

    source = "dom/chrome/layout/css.properties"
    target = "dom/dom/layout.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("css-declaration-dropped"),
                value=COPY(source, "PEDeclDropped"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-declaration-skipped"),
                value=COPY(source, "PEDeclSkipped"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-unknown-property"),
                value=REPLACE(
                    source,
                    "PEUnknownProperty",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-missing"),
                value=COPY(source, "PEPRSyntaxFieldMissing"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-empty"),
                value=COPY(source, "PEPRSyntaxFieldEmptyInput"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-expected-pipe"),
                value=REPLACE(
                    source,
                    "PEPRSyntaxFieldExpectedPipe",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-invalid-name-start"),
                value=REPLACE(
                    source,
                    "PEPRSyntaxFieldInvalidNameStart",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-invalid-name"),
                value=REPLACE(
                    source,
                    "PEPRSyntaxFieldInvalidName",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-unclosed-data-type-name"),
                value=REPLACE(
                    source,
                    "PEPRSyntaxFieldUnclosedDataTypeName",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-unexpected-eof"),
                value=REPLACE(
                    source,
                    "PEPRSyntaxFieldUnexpectedEOF",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-syntax-unknown-data-type-name"),
                value=REPLACE(
                    source,
                    "PEPRSyntaxFieldUnknownDataTypeName",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-inherits-missing"),
                value=COPY(source, "PEPRInheritsFieldMissing"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-property-inherits-invalid"),
                value=REPLACE(
                    source,
                    "PEPRInheritsFieldInvalid",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-value-parsing-error"),
                value=REPLACE(
                    source,
                    "PEValueParsingError",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-unknown-at-rule"),
                value=REPLACE(
                    source,
                    "PEUnknownAtRule",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-media-query-unexpected-operator"),
                value=COPY(source, "PEMQUnexpectedOperator"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-media-query-unexpected-token"),
                value=REPLACE(
                    source,
                    "PEMQUnexpectedToken",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-namespace-unexpected-token"),
                value=REPLACE(
                    source,
                    "PEAtNSUnexpected",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-keyframes-bad-name"),
                value=COPY(source, "PEKeyframeBadName"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-ruleset-ignored-bad-selector"),
                value=COPY(source, "PEBadSelectorRSIgnored"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-selector-expected"),
                value=COPY(source, "PESelectorGroupNoSelector"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-selector-dangling-combinator"),
                value=COPY(source, "PESelectorGroupExtraCombinator"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-class-selector-not-identifier"),
                value=REPLACE(
                    source,
                    "PEClassSelNotIdent",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-type-selector-not-type"),
                value=REPLACE(
                    source,
                    "PETypeSelNotType",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-unknown-namespace-prefix"),
                value=REPLACE(
                    source,
                    "PEUnknownNamespacePrefix",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-attribute-name-expected"),
                value=REPLACE(
                    source,
                    "PEAttributeNameExpected",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-attribute-name-or-namespace-expected"),
                value=REPLACE(
                    source,
                    "PEAttributeNameOrNamespaceExpected",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-attribute-selector-no-bar"),
                value=REPLACE(
                    source,
                    "PEAttSelNoBar",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-attribute-selector-unexpected-token"),
                value=REPLACE(
                    source,
                    "PEAttSelUnexpected",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-attribute-selector-bad-value"),
                value=REPLACE(
                    source,
                    "PEAttSelBadValue",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-pseudo-selector-bad-name"),
                value=REPLACE(
                    source,
                    "PEPseudoSelBadName",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-pseudo-selector-end-or-user-action"),
                value=REPLACE(
                    source,
                    "PEPseudoSelEndOrUserActionPC",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-pseudo-selector-unknown"),
                value=REPLACE(
                    source,
                    "PEPseudoSelUnknown",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-pseudo-class-argument-not-identifier"),
                value=REPLACE(
                    source,
                    "PEPseudoClassArgNotIdent",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-declaration-expected"),
                value=REPLACE(
                    source,
                    "PEParseDeclarationDeclExpected",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-unknown-font-face-descriptor"),
                value=REPLACE(
                    source,
                    "PEUnknownFontDesc",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-media-query-expected-feature-name"),
                value=REPLACE(
                    source,
                    "PEMQExpectedFeatureName",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-media-query-min-max-without-value"),
                value=COPY(source, "PEMQNoMinMaxWithoutValue"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-media-query-invalid-feature-value"),
                value=COPY(source, "PEMQExpectedFeatureValue"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-import-rule-disallowed"),
                value=COPY(source, "PEDisallowedImportRule"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-never-matching-host-selector"),
                value=REPLACE(
                    source,
                    "PENeverMatchingHostSelector",
                    {"%1$S": VARIABLE_REFERENCE("snippet")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("css-important-declaration-error"),
                value=COPY(source, "PEImportantDeclError"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-border-radius-too-large-dashed"),
                value=COPY(source, "TooLargeDashedRadius"),
            ),
            FTL.Message(
                id=FTL.Identifier("css-border-radius-too-large-dotted"),
                value=COPY(source, "TooLargeDottedRadius"),
            ),
        ],
    )
