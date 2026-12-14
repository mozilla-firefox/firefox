# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 2104757 - Migrate htmlparser.properties to Fluent, part {index}."""

    source = "dom/chrome/layout/htmlparser.properties"
    target = "dom/dom/htmlparser.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(id=FTL.Identifier(new_id), value=COPY(source, old_id))
            for new_id, old_id in (
                ("html-parser-encoding-no-declaration-frame", "EncNoDeclarationFrame"),
                ("html-parser-encoding-xml-decl", "EncXmlDecl"),
                ("html-parser-encoding-meta-too-late", "EncMetaTooLate"),
                ("html-parser-encoding-meta-too-late-frame", "EncMetaTooLateFrame"),
                (
                    "html-parser-encoding-meta-after-head-in-kilobyte",
                    "EncMetaAfterHeadInKilobyte",
                ),
                ("html-parser-encoding-no-decl", "EncNoDecl"),
                ("html-parser-encoding-no-decl-plain", "EncNoDeclPlain"),
                ("html-parser-encoding-meta-unsupported", "EncMetaUnsupported"),
                ("html-parser-encoding-protocol-unsupported", "EncProtocolUnsupported"),
                ("html-parser-encoding-meta-utf16", "EncMetaUtf16"),
                ("html-parser-encoding-meta-user-defined", "EncMetaUserDefined"),
                ("html-parser-encoding-meta-replacement", "EncMetaReplacement"),
                ("html-parser-encoding-protocol-replacement", "EncProtocolReplacement"),
                ("html-parser-encoding-detector-reload", "EncDetectorReload"),
                (
                    "html-parser-encoding-detector-reload-plain",
                    "EncDetectorReloadPlain",
                ),
                ("html-parser-encoding-error", "EncError"),
                ("html-parser-encoding-error-frame", "EncErrorFrame"),
                ("html-parser-encoding-error-frame-plain", "EncErrorFramePlain"),
                (
                    "html-parser-encoding-speculation-fail-meta",
                    "EncSpeculationFailMeta",
                ),
                ("html-parser-encoding-speculation-fail-xml", "EncSpeculationFailXml"),
                (
                    "html-parser-encoding-speculation-fail-2022",
                    "EncSpeculationFail2022",
                ),
                ("html-parser-error-garbage-after-lt-slash", "errGarbageAfterLtSlash"),
                ("html-parser-error-lt-slash-gt", "errLtSlashGt"),
                (
                    "html-parser-error-char-ref-lacks-semicolon",
                    "errCharRefLacksSemicolon",
                ),
                ("html-parser-error-no-digits-in-ncr", "errNoDigitsInNCR"),
                ("html-parser-error-gt-in-system-id", "errGtInSystemId"),
                ("html-parser-error-gt-in-public-id", "errGtInPublicId"),
                ("html-parser-error-nameless-doctype", "errNamelessDoctype"),
                ("html-parser-error-consecutive-hyphens", "errConsecutiveHyphens"),
                (
                    "html-parser-error-premature-end-of-comment",
                    "errPrematureEndOfComment",
                ),
                ("html-parser-error-bogus-comment", "errBogusComment"),
                ("html-parser-error-unquoted-attribute-lt", "errUnquotedAttributeLt"),
                (
                    "html-parser-error-unquoted-attribute-grave",
                    "errUnquotedAttributeGrave",
                ),
                (
                    "html-parser-error-unquoted-attribute-quote",
                    "errUnquotedAttributeQuote",
                ),
                (
                    "html-parser-error-unquoted-attribute-equals",
                    "errUnquotedAttributeEquals",
                ),
                (
                    "html-parser-error-slash-not-followed-by-gt",
                    "errSlashNotFollowedByGt",
                ),
                (
                    "html-parser-error-no-space-between-attributes",
                    "errNoSpaceBetweenAttributes",
                ),
                (
                    "html-parser-error-unquoted-attribute-start-lt",
                    "errUnquotedAttributeStartLt",
                ),
                (
                    "html-parser-error-unquoted-attribute-start-grave",
                    "errUnquotedAttributeStartGrave",
                ),
                (
                    "html-parser-error-unquoted-attribute-start-equals",
                    "errUnquotedAttributeStartEquals",
                ),
                (
                    "html-parser-error-attribute-value-missing",
                    "errAttributeValueMissing",
                ),
                (
                    "html-parser-error-bad-char-before-attribute-name-lt",
                    "errBadCharBeforeAttributeNameLt",
                ),
                (
                    "html-parser-error-equals-sign-before-attribute-name",
                    "errEqualsSignBeforeAttributeName",
                ),
                ("html-parser-error-bad-char-after-lt", "errBadCharAfterLt"),
                ("html-parser-error-lt-gt", "errLtGt"),
                (
                    "html-parser-error-processing-instruction",
                    "errProcessingInstruction",
                ),
                (
                    "html-parser-error-eof-in-processing-instruction",
                    "errEofInProcessingInstruction",
                ),
                (
                    "html-parser-error-invalid-first-character-of-processing-instruction-target",
                    "errInvalidFirstCharacterOfProcessingInstructionTarget",
                ),
                (
                    "html-parser-error-invalid-processing-instruction-target",
                    "errInvalidProcessingInstructionTarget",
                ),
                (
                    "html-parser-error-disallowed-processing-instruction-target",
                    "errDisallowedProcessingInstructionTarget",
                ),
                (
                    "html-parser-error-unescaped-ampersand-interpreted-as-character-reference",
                    "errUnescapedAmpersandInterpretedAsCharacterReference",
                ),
                (
                    "html-parser-error-not-semicolon-terminated",
                    "errNotSemicolonTerminated",
                ),
                (
                    "html-parser-error-no-named-character-match",
                    "errNoNamedCharacterMatch",
                ),
                (
                    "html-parser-error-quote-before-attribute-name",
                    "errQuoteBeforeAttributeName",
                ),
                ("html-parser-error-lt-in-attribute-name", "errLtInAttributeName"),
                (
                    "html-parser-error-quote-in-attribute-name",
                    "errQuoteInAttributeName",
                ),
                ("html-parser-error-expected-public-id", "errExpectedPublicId"),
                ("html-parser-error-bogus-doctype", "errBogusDoctype"),
                (
                    "html-parser-maybe-error-attributes-on-end-tag",
                    "maybeErrAttributesOnEndTag",
                ),
                ("html-parser-maybe-error-slash-in-end-tag", "maybeErrSlashInEndTag"),
                ("html-parser-error-ncr-surrogate", "errNcrSurrogate"),
                ("html-parser-error-ncr-in-c1-range", "errNcrInC1Range"),
                ("html-parser-error-eof-in-public-id", "errEofInPublicId"),
                ("html-parser-error-eof-in-comment", "errEofInComment"),
                ("html-parser-error-eof-in-doctype", "errEofInDoctype"),
                ("html-parser-error-eof-in-attribute-value", "errEofInAttributeValue"),
                ("html-parser-error-eof-in-attribute-name", "errEofInAttributeName"),
                ("html-parser-error-eof-without-gt", "errEofWithoutGt"),
                ("html-parser-error-eof-in-tag-name", "errEofInTagName"),
                ("html-parser-error-eof-in-end-tag", "errEofInEndTag"),
                ("html-parser-error-eof-after-lt", "errEofAfterLt"),
                ("html-parser-error-ncr-out-of-range", "errNcrOutOfRange"),
                ("html-parser-error-ncr-unassigned", "errNcrUnassigned"),
                ("html-parser-error-duplicate-attribute", "errDuplicateAttribute"),
                ("html-parser-error-eof-in-system-id", "errEofInSystemId"),
                ("html-parser-error-expected-system-id", "errExpectedSystemId"),
                (
                    "html-parser-error-missing-space-before-doctype-name",
                    "errMissingSpaceBeforeDoctypeName",
                ),
                ("html-parser-error-nested-comment", "errNestedComment"),
                ("html-parser-error-ncr-zero", "errNcrZero"),
                (
                    "html-parser-error-no-space-between-doctype-system-keyword-and-quote",
                    "errNoSpaceBetweenDoctypeSystemKeywordAndQuote",
                ),
                (
                    "html-parser-error-no-space-between-public-and-system-ids",
                    "errNoSpaceBetweenPublicAndSystemIds",
                ),
                (
                    "html-parser-error-no-space-between-doctype-public-keyword-and-quote",
                    "errNoSpaceBetweenDoctypePublicKeywordAndQuote",
                ),
                ("html-parser-error-deep-tree", "errDeepTree"),
                ("html-parser-error-unclosed-elements-cell", "errUnclosedElementsCell"),
                ("html-parser-error-stray-doctype", "errStrayDoctype"),
                (
                    "html-parser-error-almost-standards-doctype",
                    "errAlmostStandardsDoctype",
                ),
                ("html-parser-error-quirky-doctype", "errQuirkyDoctype"),
                (
                    "html-parser-error-almost-standards-doctype-verbose",
                    "errAlmostStandardsDoctypeVerbose",
                ),
                ("html-parser-error-quirky-doctype-verbose", "errQuirkyDoctypeVerbose"),
                ("html-parser-error-non-space-in-trailer", "errNonSpaceInTrailer"),
                (
                    "html-parser-error-non-space-after-frameset",
                    "errNonSpaceAfterFrameset",
                ),
                ("html-parser-error-non-space-in-frameset", "errNonSpaceInFrameset"),
                ("html-parser-error-non-space-after-body", "errNonSpaceAfterBody"),
                (
                    "html-parser-error-non-space-in-colgroup-in-fragment",
                    "errNonSpaceInColgroupInFragment",
                ),
                (
                    "html-parser-error-non-space-in-noscript-in-head",
                    "errNonSpaceInNoscriptInHead",
                ),
                (
                    "html-parser-error-start-tag-without-doctype",
                    "errStartTagWithoutDoctype",
                ),
                (
                    "html-parser-error-no-select-in-table-scope",
                    "errNoSelectInTableScope",
                ),
                (
                    "html-parser-error-start-select-where-end-select-expected",
                    "errStartSelectWhereEndSelectExpected",
                ),
                ("html-parser-error-image", "errImage"),
                (
                    "html-parser-error-heading-when-heading-open",
                    "errHeadingWhenHeadingOpen",
                ),
                ("html-parser-error-frameset-start", "errFramesetStart"),
                ("html-parser-error-no-cell-to-close", "errNoCellToClose"),
                ("html-parser-error-form-when-form-open", "errFormWhenFormOpen"),
                (
                    "html-parser-error-table-seen-while-table-open",
                    "errTableSeenWhileTableOpen",
                ),
                (
                    "html-parser-error-end-tag-seen-without-doctype",
                    "errEndTagSeenWithoutDoctype",
                ),
                ("html-parser-error-end-tag-after-body", "errEndTagAfterBody"),
                ("html-parser-error-garbage-in-colgroup", "errGarbageInColgroup"),
                ("html-parser-error-end-tag-br", "errEndTagBr"),
                ("html-parser-error-no-table-row-to-close", "errNoTableRowToClose"),
                ("html-parser-error-non-space-in-table", "errNonSpaceInTable"),
                (
                    "html-parser-error-unclosed-children-in-ruby",
                    "errUnclosedChildrenInRuby",
                ),
                ("html-parser-error-self-closing", "errSelfClosing"),
                (
                    "html-parser-error-no-check-unclosed-elements-on-stack",
                    "errNoCheckUnclosedElementsOnStack",
                ),
                (
                    "html-parser-error-list-unclosed-start-tags",
                    "errListUnclosedStartTags",
                ),
            )
        ]
        + [
            FTL.Message(
                id=FTL.Identifier(new_id),
                value=REPLACE(
                    source,
                    old_id,
                    {
                        "%1$S": VARIABLE_REFERENCE("name"),
                        "%2$S": VARIABLE_REFERENCE("otherName"),
                    },
                ),
            )
            for new_id, old_id in (
                ("html-parser-error-stray-start-tag", "errStrayStartTag2"),
                ("html-parser-error-stray-end-tag", "errStrayEndTag"),
                ("html-parser-error-unclosed-elements", "errUnclosedElements"),
                (
                    "html-parser-error-unclosed-elements-implied",
                    "errUnclosedElementsImplied",
                ),
                (
                    "html-parser-error-foo-between-head-and-body",
                    "errFooBetweenHeadAndBody",
                ),
                (
                    "html-parser-error-start-tag-with-select-open",
                    "errStartTagWithSelectOpen",
                ),
                (
                    "html-parser-error-bad-start-tag-in-noscript-in-head",
                    "errBadStartTagInNoscriptInHead",
                ),
                ("html-parser-error-foo-seen-when-foo-open", "errFooSeenWhenFooOpen2"),
                ("html-parser-error-start-tag-in-table", "errStartTagInTable"),
                ("html-parser-error-start-tag-in-table-body", "errStartTagInTableBody"),
                (
                    "html-parser-error-end-tag-seen-with-select-open",
                    "errEndTagSeenWithSelectOpen",
                ),
                (
                    "html-parser-error-no-element-to-close-but-end-tag-seen",
                    "errNoElementToCloseButEndTagSeen",
                ),
                (
                    "html-parser-error-html-start-tag-in-foreign-context",
                    "errHtmlStartTagInForeignContext",
                ),
                (
                    "html-parser-error-start-tag-seen-without-ruby",
                    "errStartTagSeenWithoutRuby",
                ),
                (
                    "html-parser-error-end-tag-did-not-match-current-open-element",
                    "errEndTagDidNotMatchCurrentOpenElement",
                ),
                (
                    "html-parser-error-end-tag-violates-nesting-rules",
                    "errEndTagViolatesNestingRules",
                ),
                (
                    "html-parser-error-end-with-unclosed-elements",
                    "errEndWithUnclosedElements",
                ),
            )
        ],
    )
