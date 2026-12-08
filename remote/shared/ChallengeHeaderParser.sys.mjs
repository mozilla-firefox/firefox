/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};

ChromeUtils.defineLazyGetter(lazy, "challengeParser", () =>
  Cc["@mozilla.org/network/http-challenge-parser;1"].getService(
    Ci.nsIHttpChallengeParser
  )
);

/**
 * Parse an authenticate (WWW-Authenticate or Proxy-Authenticate) header value
 * into individual challenges with their scheme and parameters.
 *
 * Uses Necko's challenge parser (via nsIHttpChallengeParser), which is shared
 * with the HTTP authentication code.
 *
 * Schemes and parameter names are returned as sent by the server. They are
 * case-insensitive (RFC 9110, section 11), so callers must compare them
 * case-insensitively.
 *
 * @param {string} headerValue
 *     The value of an authenticate header.
 *
 * @returns {Array<object>}
 *     Array of challenge objects containing two properties:
 *     - {string} scheme: The scheme for the challenge
 *     - {Array<object>} params: Array of { name, value } objects representing
 *       all the parameters of the challenge.
 */
export function parseChallengeHeader(headerValue) {
  return lazy.challengeParser
    .parseChallengeHeader(headerValue)
    .map(challenge => ({
      scheme: challenge.scheme,
      params: challenge.params.map(({ name, value }) => ({ name, value })),
    }));
}
