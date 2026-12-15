# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 2105240 - Migrate caps.properties and csp.properties to Fluent, part {index}."""

    source = "dom/chrome/security/caps.properties"
    target = "dom/dom/security.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("security-check-load-uri-error"),
                value=REPLACE(
                    source,
                    "CheckLoadURIError",
                    {
                        "%1$S": VARIABLE_REFERENCE("source"),
                        "%2$S": VARIABLE_REFERENCE("target"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("security-check-same-origin-error"),
                value=REPLACE(
                    source,
                    "CheckSameOriginError",
                    {
                        "%1$S": VARIABLE_REFERENCE("source"),
                        "%2$S": VARIABLE_REFERENCE("target"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("security-external-data-error"),
                value=REPLACE(
                    source,
                    "ExternalDataError",
                    {
                        "%1$S": VARIABLE_REFERENCE("source"),
                        "%2$S": VARIABLE_REFERENCE("target"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("security-create-wrapper-denied"),
                value=REPLACE(
                    source,
                    "CreateWrapperDenied",
                    {
                        "%1$S": VARIABLE_REFERENCE("className"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("security-create-wrapper-denied-for-origin"),
                value=REPLACE(
                    source,
                    "CreateWrapperDeniedForOrigin",
                    {
                        "%1$S": VARIABLE_REFERENCE("className"),
                        "%2$S": VARIABLE_REFERENCE("origin"),
                    },
                ),
            ),
        ],
    )

    source = "dom/chrome/security/csp.properties"
    target = "dom/dom/csp.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("csp-inline-style-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPInlineStyleViolation2",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                                "%3$S": VARIABLE_REFERENCE("hash"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-inline-style-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROInlineStyleViolation2",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                                "%3$S": VARIABLE_REFERENCE("hash"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-inline-script-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPInlineScriptViolation2",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                                "%3$S": VARIABLE_REFERENCE("hash"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-inline-script-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROInlineScriptViolation2",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                                "%3$S": VARIABLE_REFERENCE("hash"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-event-handler-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPEventHandlerScriptViolation2",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                                "%3$S": VARIABLE_REFERENCE("hash"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-event-handler-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROEventHandlerScriptViolation2",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                                "%3$S": VARIABLE_REFERENCE("hash"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-eval-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPEvalScriptViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-eval-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROEvalScriptViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-wasm-eval-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPWasmEvalScriptViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-wasm-eval-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROWasmEvalScriptViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-trusted-types-policy-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPTrustedTypesPolicyViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-trusted-types-policy-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROTrustedTypesPolicyViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-trusted-types-sink-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": COPY(source, "CSPTrustedTypesSinkViolation"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-trusted-types-sink-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": COPY(source, "CSPROTrustedTypesSinkViolation"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-style-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPStyleViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-style-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROStyleViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-script-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPScriptViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-script-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROScriptViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-worker-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPWorkerViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-worker-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROWorkerViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-generic-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPGenericViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-generic-violation"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPROGenericViolation",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("source"),
                                "%3$S": VARIABLE_REFERENCE("effectiveDirective"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-invalid-uri"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "triedToSendReport",
                            {
                                "%1$S": VARIABLE_REFERENCE("uri"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-too-many-reports"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": COPY(source, "tooManyReports"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-uri-parse-error"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "couldNotParseReportURI",
                            {
                                "%1$S": VARIABLE_REFERENCE("uri"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-unknown-directive"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "couldNotProcessUnknownDirective",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-unknown-option"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringUnknownOption",
                            {
                                "%1$S": VARIABLE_REFERENCE("option"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-duplicate-source"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringDuplicateSrc",
                            {
                                "%1$S": VARIABLE_REFERENCE("source"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-invalid-token"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringInvalidToken",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                                "%2$S": VARIABLE_REFERENCE("token"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-directive-from-meta"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringSrcFromMetaCSP",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-source-with-nonce-or-hash"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringSrcWithinNonceOrHashDirective",
                            {
                                "%1$S": VARIABLE_REFERENCE("source"),
                                "%2$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-source-with-strict-dynamic"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringScriptSrcForStrictDynamic",
                            {
                                "%1$S": VARIABLE_REFERENCE("source"),
                                "%2$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-strict-dynamic"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringStrictDynamic",
                            {
                                "%1$S": VARIABLE_REFERENCE("source"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-unsafe-eval"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringUnsafeEval",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-strict-dynamic-without-hash-or-nonce"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "strictDynamicButNoHashOrNonce",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-uri-not-http"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "reportURInotHttpsOrHttp2",
                            {
                                "%1$S": VARIABLE_REFERENCE("uri"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-without-reporting"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "reportURINorReportToNotInReportOnlyHeader",
                            {
                                "%1$S": VARIABLE_REFERENCE("origin"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-unrecognized-source"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "failedToParseUnrecognizedSource",
                            {
                                "%1$S": VARIABLE_REFERENCE("source"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-upgrade-insecure-request"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "upgradeInsecureRequest",
                            {
                                "%1$S": VARIABLE_REFERENCE("url"),
                                "%2$S": VARIABLE_REFERENCE("scheme"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-sources-for-directive"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoreSrcForDirective",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-hostname-might-be-keyword"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "hostNameMightBeKeyword",
                            {
                                "%1$S": VARIABLE_REFERENCE("hostname"),
                                "%2$S": VARIABLE_REFERENCE("keyword"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-unsupported-directive"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "notSupportingDirective",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-block-all-mixed-content"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "blockAllMixedContent",
                            {
                                "%1$S": VARIABLE_REFERENCE("url"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-directive-without-values"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringDirectiveWithNoValues",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-invalid-report-group"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringInvalidGroupSyntax",
                            {
                                "%1$S": VARIABLE_REFERENCE("group"),
                                "%2$S": VARIABLE_REFERENCE("character"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignoring-sandbox-in-report-only"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "ignoringReportOnlyDirective",
                            {
                                "%1$S": VARIABLE_REFERENCE("policy"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-ignored-because-of-directive"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "IgnoringSrcBecauseOfDirective",
                            {
                                "%1$S": VARIABLE_REFERENCE("ignored"),
                                "%2$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-obsolete-block-all-mixed-content"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "obsoleteBlockAllMixedContent",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-invalid-source"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "couldntParseInvalidSource",
                            {
                                "%1$S": VARIABLE_REFERENCE("source"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-invalid-host"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "couldntParseInvalidHost",
                            {
                                "%1$S": VARIABLE_REFERENCE("host"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-invalid-port"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "couldntParsePort",
                            {
                                "%1$S": VARIABLE_REFERENCE("source"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-duplicate-directive"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "duplicateDirective",
                            {
                                "%1$S": VARIABLE_REFERENCE("directive"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-invalid-sandbox-flag"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "couldntParseInvalidSandboxFlag",
                            {
                                "%1$S": VARIABLE_REFERENCE("flag"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-invalid-require-trusted-types-for-count"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "invalidNumberOfTrustedTypesForDirectiveValues",
                            {
                                "%1$S": VARIABLE_REFERENCE("count"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-invalid-require-trusted-types-for-value"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "invalidRequireTrustedTypesForDirectiveValue",
                            {
                                "%1$S": VARIABLE_REFERENCE("token"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-invalid-trusted-types-expression"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "invalidTrustedTypesExpression",
                            {
                                "%1$S": VARIABLE_REFERENCE("token"),
                            },
                        ),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("csp-report-only-meta-ignored"),
                value=REPLACE(
                    source,
                    "CSPMessagePrefix",
                    {
                        "%1$S": REPLACE(
                            source,
                            "CSPReportOnlyMetaIgnored",
                            {
                                "%1$S": VARIABLE_REFERENCE("policy"),
                            },
                        ),
                    },
                ),
            ),
        ],
    )
