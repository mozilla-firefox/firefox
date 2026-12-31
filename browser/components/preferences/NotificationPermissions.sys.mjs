/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  isTrailingDotPolicyDuplicate:
    "resource://gre/modules/PoliciesHelpers.sys.mjs",
  SitePermissions: "resource:///modules/SitePermissions.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "idnService", function () {
  return Cc["@mozilla.org/network/idn-service;1"].getService(Ci.nsIIDNService);
});

ChromeUtils.defineLazyGetter(lazy, "collator", function () {
  return new Services.intl.Collator(undefined, { usage: "sort" });
});

export const NOTIFICATION_PERMISSION = "desktop-notification";
const CLOSED_DELIVERY_PERMISSION = "desktop-notification-closed";

// Nimbus owns this pref, and it is only declared on Windows.
export const CLOSED_DELIVERY_AVAILABLE_PREF =
  "app.backgroundNotifications.helper.available";

// The user's switch.
export const CLOSED_DELIVERY_ENABLED_PREF =
  "app.backgroundNotifications.helper.enabled";

export const DEFAULT_PERMISSION_PREF =
  "permissions.default.desktop-notification";

export const WHEN_OPEN_PREF =
  "browser.preferences.notifications-section.when-open.enabled";

/**
 * @typedef {object} NotificationSite
 * @property {string} origin The origin the decision is stored against.
 * @property {string} displayHost The host as shown to the user.
 * @property {NotificationState} state
 * @property {boolean} locked Whether an enterprise policy controls this site's
 *   setting, so the user can't change or remove it.
 */

/**
 * @typedef {"always" | "when_open" | "never"} NotificationState
 */

/**
 * Mirrors the filtering the notification permissions dialog applies in
 * `_addPermissionToList`, so both surfaces list the same origins.
 *
 * @param {nsIPermission} perm
 * @returns {boolean}
 */
function isDisplayable(perm) {
  return (
    // A row states either the allowed or the blocked label, so a capability
    // that is neither would be shown as a decision the user never made.
    (perm.capability === Services.perms.ALLOW_ACTION ||
      perm.capability === Services.perms.DENY_ACTION) &&
    // Checking expireType first keeps profiles without policy permissions from
    // loading PoliciesHelpers at all.
    !(
      perm.expireType === Services.perms.EXPIRE_POLICY &&
      lazy.isTrailingDotPolicyDuplicate(perm)
    ) &&
    lazy.SitePermissions.isSupportedPrincipal(perm.principal) &&
    // Skip private browsing session permissions.
    !(
      perm.principal.privateBrowsingId !==
        Services.scriptSecurityManager.DEFAULT_PRIVATE_BROWSING_ID &&
      perm.expireType === Services.perms.EXPIRE_SESSION
    )
  );
}

/**
 * The host to show for a permission, with a leading `www.` removed. Falls back
 * to the origin for the principals `isSupportedPrincipal` admits that have no
 * host, such as `file:`, where nsIPrincipal.host is empty or throws.
 *
 * @param {nsIPrincipal} principal
 * @returns {string}
 */
function displayHostFor(principal) {
  let host;
  try {
    host = principal.host;
  } catch (ex) {
    host = "";
  }
  if (!host) {
    return principal.origin;
  }
  return lazy.idnService.domainToDisplay(host).replace(/^www\./, "");
}

/**
 * @returns {nsIPermission[]} Every origin with a stored notification decision.
 */
export function getNotificationPermissions() {
  return Services.perms
    .getAllByTypes([NOTIFICATION_PERMISSION])
    .filter(isDisplayable);
}

/**
 * @returns {Set<string>} Origins stored as "When Firefox is open", empty while
 *   that state isn't offered.
 */
function getWhenOpenOrigins() {
  let whenOpenOrigins = new Set();
  if (isWhenOpenOffered()) {
    let perms = Services.perms.getAllByTypes([CLOSED_DELIVERY_PERMISSION]);
    for (let perm of perms) {
      if (perm.capability === Services.perms.DENY_ACTION) {
        whenOpenOrigins.add(perm.principal.origin);
      }
    }
  }
  return whenOpenOrigins;
}

/**
 * @param {nsIPermission} perm
 * @param {Set<string>} whenOpenOrigins
 * @returns {NotificationState}
 */
function stateFor(perm, whenOpenOrigins) {
  if (perm.capability === Services.perms.DENY_ACTION) {
    return "never";
  }
  if (whenOpenOrigins.has(perm.principal.origin)) {
    return "when_open";
  }
  return "always";
}

/**
 * @returns {Record<NotificationState, number>} How many sites are in each state.
 */
export function countNotificationSites() {
  let counts = { always: 0, when_open: 0, never: 0 };
  let whenOpenOrigins = getWhenOpenOrigins();
  for (let perm of getNotificationPermissions()) {
    let state = stateFor(perm, whenOpenOrigins);
    counts[state]++;
  }
  return counts;
}

/**
 * @returns {NotificationSite[]} Sorted by display host, locale-aware.
 */
export function getNotificationSites() {
  let whenOpenOrigins = getWhenOpenOrigins();
  let sites = [];
  for (let perm of getNotificationPermissions()) {
    let siteOrigin = perm.principal.origin;
    sites.push({
      origin: siteOrigin,
      displayHost: displayHostFor(perm.principal),
      state: stateFor(perm, whenOpenOrigins),
      locked: perm.expireType === Services.perms.EXPIRE_POLICY,
    });
  }

  sites.sort(
    (a, b) =>
      lazy.collator.compare(a.displayHost, b.displayHost) ||
      // Origins differing only in scheme or port share a display host, so
      // without this their order would vary between refreshes.
      lazy.collator.compare(a.origin, b.origin)
  );
  return sites;
}

/**
 * Stores a site's decision. Writes through nsIPermissionManager because
 * SitePermissions.setForPrincipal removes a permission that matches the
 * default for new requests, so Never would not be saved while new requests
 * are blocked by default.
 *
 * @param {string} siteOrigin
 * @param {NotificationState} state
 */
export function setNotificationState(siteOrigin, state) {
  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(siteOrigin);
  if (state === "when_open") {
    Services.perms.addFromPrincipal(
      principal,
      CLOSED_DELIVERY_PERMISSION,
      Services.perms.DENY_ACTION
    );
  } else if (state === "always" && isWhenOpenOffered()) {
    Services.perms.removeFromPrincipal(principal, CLOSED_DELIVERY_PERMISSION);
  }

  let capability = Services.perms.ALLOW_ACTION;
  if (state === "never") {
    capability = Services.perms.DENY_ACTION;
  }
  Services.perms.addFromPrincipal(
    principal,
    NOTIFICATION_PERMISSION,
    capability
  );
}

/**
 * Clears the site's decision, so it asks again on its next request.
 *
 * @param {string} siteOrigin
 */
export function removeNotificationSite(siteOrigin) {
  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(siteOrigin);
  lazy.SitePermissions.removeFromPrincipal(principal, NOTIFICATION_PERMISSION);
  // NotificationPermissionsCleanup would do this too, but only once it has
  // started at idle startup.
  Services.perms.removeFromPrincipal(principal, CLOSED_DELIVERY_PERMISSION);
}

/**
 * Whether notifications can be delivered while Firefox is closed. Governs
 * which label the allowed state carries.
 *
 * @returns {boolean}
 */
export function isClosedDeliveryAvailable() {
  return (
    AppConstants.MOZ_PUSH_NOTIFICATION_HELPER &&
    Services.prefs.getBoolPref(CLOSED_DELIVERY_AVAILABLE_PREF, false)
  );
}

/**
 * Whether "When Firefox is open" is offered. Hidden until closed-browser
 * delivery supports it.
 *
 * @returns {boolean}
 */
export function isWhenOpenOffered() {
  return (
    isClosedDeliveryAvailable() &&
    Services.prefs.getBoolPref(WHEN_OPEN_PREF, false)
  );
}

/**
 * Whether a perm-changed subject is one this section displays. perm-changed
 * fires for every permission type, so observers need this guard.
 *
 * @param {nsISupports | null} subject Null when every permission was cleared.
 * @returns {boolean}
 */
export function isNotificationChange(subject) {
  if (!subject) {
    return true;
  }
  let perm = subject.QueryInterface(Ci.nsIPermission);
  return (
    perm.type === NOTIFICATION_PERMISSION ||
    perm.type === CLOSED_DELIVERY_PERMISSION
  );
}
