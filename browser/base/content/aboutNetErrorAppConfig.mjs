/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Overrides chrome://global/content/neterror/aboutNetErrorAppConfig.mjs.

export const l10nResource = "browser/aboutNetError.ftl";

export const shortDescriptionL10nIds = {
  fileNotFound: "browser-neterror-short-desc-file-not-found",
  dnsNotFound: "browser-neterror-short-desc-dns-not-found",
  unknownProtocolFound: "browser-neterror-short-desc-unknown-protocol-found",
  connectionFailure: "browser-neterror-short-desc-connection-failure",
  netInterrupt: "browser-neterror-short-desc-net-interrupt",
  netTimeout: "browser-neterror-short-desc-net-timeout",
  redirectLoop: "browser-neterror-short-desc-redirect-loop",
  clientSocketMisconfiguration:
    "browser-neterror-short-desc-client-socket-misconfiguration",
  netReset: "browser-neterror-short-desc-net-reset",
  netOffline: "browser-neterror-short-desc-net-offline",
  proxyResolveFailure: "browser-neterror-short-desc-proxy-resolve-failure",
  proxyConnectFailure: "browser-neterror-short-desc-proxy-connect-failure",
  basicHttpAuthDisabled: "fp-neterror-http-auth-disabled-intro",
  deniedPortAccess: "fp-neterror-denied-port-access",
  blockedByCOOP: "fp-neterror-coop-coep-intro",
  blockedByCOEP: "fp-neterror-coop-coep-intro",
  // TODO(Bug 2089542): Update strings
  blockedByConnectionAllowlist: "fp-neterror-coop-coep-intro",
};
