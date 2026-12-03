/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Localization object holding the fluent definitions of permission descriptions
 * of WebExtension APIs defined in toolkit.
 *
 * This is exported to allow builds (e.g. Thunderbird) to extend or modify the
 * object via its addResourceIds() method.
 */
export const PERMISSION_L10N = new Localization(
  [
    "toolkit/global/extensions.ftl",
    "toolkit/global/extensionPermissions.ftl",
    "branding/brand.ftl",
  ],
  true
);

/**
 * Map of permissions that are associated with a permission message, to the
 * l10n identifier of that message.
 *
 * Keep this map in sync with:
 * - The messages in `toolkit/locales/en-US/toolkit/global/extensionPermissions.ftl`
 * - `permissionToTranslation` at https://github.com/mozilla-mobile/firefox-android/blob/d9c08c387917e3e53963386ad53229e69d52da6e/android-components/components/feature/addons/src/main/java/mozilla/components/feature/addons/Addon.kt#L174-L206
 * - https://extensionworkshop.com/documentation/develop/request-the-right-permissions/#advised-permissions
 * - https://support.mozilla.org/en-US/kb/permission-request-messages-firefox-extensions
 *
 * This is exported to allow builds (e.g. Thunderbird) to add permissions or
 * override the l10n identifier of existing ones.
 */
export const PERMISSIONS_WITH_MESSAGE = new Map([
  ["bookmarks", "webext-perms-description-bookmarks"],
  ["browserSettings", "webext-perms-description-browserSettings"],
  ["browsingData", "webext-perms-description-browsingData"],
  ["clipboardRead", "webext-perms-description-clipboardRead"],
  ["clipboardWrite", "webext-perms-description-clipboardWrite"],
  ["declarativeNetRequest", "webext-perms-description-declarativeNetRequest"],
  [
    "declarativeNetRequestFeedback",
    "webext-perms-description-declarativeNetRequestFeedback",
  ],
  ["devtools", "webext-perms-description-devtools"],
  ["downloads", "webext-perms-description-downloads"],
  ["downloads.open", "webext-perms-description-downloads-open"],
  ["find", "webext-perms-description-find"],
  ["geolocation", "webext-perms-description-geolocation"],
  ["history", "webext-perms-description-history"],
  ["management", "webext-perms-description-management"],
  ["nativeMessaging", "webext-perms-description-nativeMessaging"],
  ["notifications", "webext-perms-description-notifications"],
  ["pkcs11", "webext-perms-description-pkcs11"],
  ["privacy", "webext-perms-description-privacy"],
  ["proxy", "webext-perms-description-proxy"],
  ["sessions", "webext-perms-description-sessions"],
  ["tabs", "webext-perms-description-tabs"],
  ["tabHide", "webext-perms-description-tabHide"],
  ["topSites", "webext-perms-description-topSites"],
  ["trialML", "webext-perms-description-trialML"],
  ["userScripts", "webext-perms-description-userScripts"],
  ["webNavigation", "webext-perms-description-webNavigation"],
]);

/**
 * Map of data collection permissions to the l10n identifiers of their
 * short-form and long-form descriptions.
 */
export const DATA_COLLECTION_PERMISSIONS = new Map([
  [
    "authenticationInfo",
    {
      short: "webext-perms-description-data-short-authenticationInfo",
      long: "webext-perms-description-data-long-authenticationInfo",
    },
  ],
  [
    "bookmarksInfo",
    {
      short: "webext-perms-description-data-short-bookmarksInfo",
      long: "webext-perms-description-data-long-bookmarksInfo",
    },
  ],
  [
    "browsingActivity",
    {
      short: "webext-perms-description-data-short-browsingActivity",
      long: "webext-perms-description-data-long-browsingActivity",
    },
  ],
  [
    "financialAndPaymentInfo",
    {
      short: "webext-perms-description-data-short-financialAndPaymentInfo",
      long: "webext-perms-description-data-long-financialAndPaymentInfo",
    },
  ],
  [
    "healthInfo",
    {
      short: "webext-perms-description-data-short-healthInfo",
      long: "webext-perms-description-data-long-healthInfo",
    },
  ],
  [
    "locationInfo",
    {
      short: "webext-perms-description-data-short-locationInfo",
      long: "webext-perms-description-data-long-locationInfo",
    },
  ],
  [
    "personalCommunications",
    {
      short: "webext-perms-description-data-short-personalCommunications",
      long: "webext-perms-description-data-long-personalCommunications",
    },
  ],
  [
    "personallyIdentifyingInfo",
    {
      short: "webext-perms-description-data-short-personallyIdentifyingInfo",
      long: "webext-perms-description-data-long-personallyIdentifyingInfo",
    },
  ],
  [
    "searchTerms",
    {
      short: "webext-perms-description-data-short-searchTerms",
      long: "webext-perms-description-data-long-searchTerms",
    },
  ],
  [
    "technicalAndInteraction",
    {
      short: "webext-perms-description-data-short-technicalAndInteraction",
      long: "webext-perms-description-data-long-technicalAndInteraction",
    },
  ],
  [
    "websiteActivity",
    {
      short: "webext-perms-description-data-short-websiteActivity",
      long: "webext-perms-description-data-long-websiteActivity",
    },
  ],
  [
    "websiteContent",
    {
      short: "webext-perms-description-data-short-websiteContent",
      long: "webext-perms-description-data-long-websiteContent",
    },
  ],
]);

/**
 * Maps a permission name to its l10n identifier.
 *
 * Returns `null` for permissions not in `PERMISSIONS_WITH_MESSAGE` or
 * `DATA_COLLECTION_PERMISSIONS`.
 *
 * @param {string} permission
 *                 A permission name.
 * @param {boolean} [short=false] short
 *                                An optional parameter to indicate whether to
 *                                get l10n IDs for short-form or long-form
 *                                strings of data collection permissions. The
 *                                default is to return long-form string IDs.
 * @returns {string | null}
 */
export function permissionToL10nId(permission, short = false) {
  const dataCollectionIds = DATA_COLLECTION_PERMISSIONS.get(permission);
  if (dataCollectionIds) {
    return short ? dataCollectionIds.short : dataCollectionIds.long;
  }

  return PERMISSIONS_WITH_MESSAGE.get(permission) ?? null;
}
