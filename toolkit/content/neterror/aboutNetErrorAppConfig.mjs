/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Application-specific configuration for about:neterror. Applications can
 * replace this module with a chrome manifest override, e.g.
 *
 *   % override chrome://global/content/neterror/aboutNetErrorAppConfig.mjs chrome://myapp/content/aboutNetErrorAppConfig.mjs
 *
 * l10nResource: optional Fluent resource defining the application's messages.
 * shortDescriptionL10nIds: maps error codes to the Fluent ID used for the
 *   short description instead of the default one. The messages receive the
 *   same arguments as the default ones ($hostname, $hostAndPort, $url and
 *   $protocols).
 */
export const l10nResource = null;
export const shortDescriptionL10nIds = {};
