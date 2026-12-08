# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate import REPLACE
from fluent.migrate.helpers import TERM_REFERENCE, VARIABLE_REFERENCE, transforms_from


def migrate(ctx):
    """Bug 1790187 - Migrate network error descriptions from appstrings.properties to Fluent, part {index}."""

    source = "dom/chrome/appstrings.properties"
    browser_source = "browser/chrome/overrides/appstrings.properties"
    target = "toolkit/toolkit/neterror/netError.ftl"
    browser_target = "browser/browser/aboutNetError.ftl"

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
neterror-short-desc-malformed-uri = {COPY(from_path, "malformedURI2")}
neterror-short-desc-client-socket-misconfiguration = {COPY(from_path, "clientSocketMisconfiguration")}
neterror-short-desc-net-reset = {COPY(from_path, "netReset")}
neterror-short-desc-not-cached = {COPY(from_path, "notCached")}
neterror-short-desc-net-offline = {COPY(from_path, "netOffline")}
neterror-short-desc-is-printing = {COPY(from_path, "isprinting")}
neterror-short-desc-proxy-resolve-failure = {COPY(from_path, "proxyResolveFailure")}
neterror-short-desc-proxy-connect-failure = {COPY(from_path, "proxyConnectFailure")}
neterror-short-desc-unsafe-content-type = {COPY(from_path, "unsafeContentType")}
neterror-short-desc-addon-blocked = {COPY(from_path, "addonBlocked")}
neterror-short-desc-csp-blocked = {COPY(from_path, "cspBlocked")}
neterror-short-desc-xfo-blocked = {COPY(from_path, "xfoBlocked")}
neterror-short-desc-inadequate-security = {COPY(from_path, "inadequateSecurityError")}
neterror-short-desc-http-auth-scheme-disabled = {COPY(from_path, "httpAuthSchemeDisabled")}
neterror-short-desc-basic-http-auth-disabled = {COPY(from_path, "basicHttpAuthDisabled")}
neterror-short-desc-denied-port-access = {COPY(from_path, "deniedPortAccess")}
neterror-short-desc-coop-coep = {COPY(from_path, "blockedByCORP")}
""",
            from_path=source,
        ),
    )

    def replace(new_id, old_id, variable=None, source=source):
        replacements = {"Firefox": TERM_REFERENCE("brand-short-name")}
        if variable:
            replacements["%1$S"] = VARIABLE_REFERENCE(variable)
        return FTL.Message(
            id=FTL.Identifier(new_id),
            value=REPLACE(source, old_id, replacements),
        )

    ctx.add_transforms(
        target,
        target,
        [
            replace(
                "neterror-short-desc-network-protocol-error", "networkProtocolError"
            ),
            replace("neterror-short-desc-file-not-found", "fileNotFound", "url"),
            replace(
                "neterror-short-desc-file-access-denied", "fileAccessDenied", "url"
            ),
            replace("neterror-short-desc-http-error-page", "httpErrorPage", "url"),
            replace("neterror-short-desc-server-error", "serverError", "url"),
            replace(
                "neterror-short-desc-corrupted-content",
                "corruptedContentErrorv2",
                "url",
            ),
            replace(
                "neterror-short-desc-invalid-header-value", "invalidHeaderValue", "url"
            ),
            replace("neterror-short-desc-dns-not-found", "dnsNotFound2", "hostname"),
            replace("neterror-short-desc-net-timeout", "netTimeout", "hostname"),
            replace(
                "neterror-short-desc-malware-blocked", "malwareBlocked", "hostname"
            ),
            replace(
                "neterror-short-desc-harmful-blocked", "harmfulBlocked", "hostname"
            ),
            replace(
                "neterror-short-desc-unwanted-blocked", "unwantedBlocked", "hostname"
            ),
            replace(
                "neterror-short-desc-deceptive-blocked", "deceptiveBlocked", "hostname"
            ),
            replace(
                "neterror-short-desc-connection-failure",
                "connectionFailure",
                "hostAndPort",
            ),
            replace("neterror-short-desc-net-interrupt", "netInterrupt", "hostAndPort"),
            replace(
                "neterror-short-desc-unknown-protocol-found",
                "unknownProtocolFound",
                "protocols",
            ),
        ],
    )

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("neterror-short-desc-redirect-loop"),
                value=REPLACE(
                    source,
                    "redirectLoop",
                    {".  ": FTL.TextElement(". ")},
                ),
            ),
        ],
    )

    ctx.add_transforms(
        browser_target,
        browser_target,
        [
            replace(
                "browser-neterror-short-desc-redirect-loop",
                "redirectLoop",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-client-socket-misconfiguration",
                "clientSocketMisconfiguration",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-net-reset",
                "netReset",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-net-offline",
                "netOffline",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-proxy-resolve-failure",
                "proxyResolveFailure",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-proxy-connect-failure",
                "proxyConnectFailure",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-file-not-found",
                "fileNotFound",
                "url",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-dns-not-found",
                "dnsNotFound2",
                "hostname",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-net-timeout",
                "netTimeout",
                "hostname",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-connection-failure",
                "connectionFailure",
                "hostAndPort",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-net-interrupt",
                "netInterrupt",
                "hostAndPort",
                source=browser_source,
            ),
            replace(
                "browser-neterror-short-desc-unknown-protocol-found",
                "unknownProtocolFound",
                "protocols",
                source=browser_source,
            ),
        ],
    )
