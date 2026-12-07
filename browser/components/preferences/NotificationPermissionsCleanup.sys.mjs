/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

const NOTIFICATION_PERMISSION = "desktop-notification";

// Whether an allowed site may also notify while Firefox is closed. Only stored
// as DENY_ACTION, for sites set to "When Firefox is open"; an allowed site
// without it is "Always".
const CLOSED_DELIVERY_PERMISSION = "desktop-notification-closed";

/**
 * Removes a site's closed-delivery permission once its notification permission
 * is removed, whichever surface removed it, so a site allowed again starts as
 * "Always".
 */
export const NotificationPermissionsCleanup = {
  init() {
    Services.obs.addObserver(this, "perm-changed");
  },

  observe(subject, topic, data) {
    if (data != "deleted") {
      return;
    }
    let perm = subject.QueryInterface(Ci.nsIPermission);
    if (perm.type != NOTIFICATION_PERMISSION) {
      return;
    }
    let principal = perm.principal;
    // The permissions dialog applies an edit by removing and re-adding the
    // permission, so only clean up if it is still gone afterwards.
    Services.tm.dispatchToMainThread(() => {
      let current = Services.perms.testExactPermissionFromPrincipal(
        principal,
        NOTIFICATION_PERMISSION
      );
      if (current != Services.perms.UNKNOWN_ACTION) {
        return;
      }
      Services.perms.removeFromPrincipal(principal, CLOSED_DELIVERY_PERMISSION);
    });
  },
};
