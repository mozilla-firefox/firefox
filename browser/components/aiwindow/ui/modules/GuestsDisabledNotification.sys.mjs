/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AccessService:
    "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs",
  AccessStates:
    "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs",
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  GuestRefusals:
    "moz-src:///browser/components/aiwindow/models/MLPAErrors.sys.mjs",
});

const NOTIFICATION_VALUE = "smartwindow-guests-disabled";

// Windows whose infobar is being added, so it isn't added twice.
const pendingWindows = new WeakSet();

// Set when the user closes the infobar, so it stays closed in every window
// until the user can use Smart Window again.
let dismissed = false;

function hasAccess() {
  return lazy.AccessService.state === lazy.AccessStates.READY;
}

/**
 * Shows an infobar in every Smart Window window when access without an
 * account is turned off for everyone while a guest is using Smart Window,
 * offering to sign in with a Mozilla account. The infobar goes away once the
 * user can use Smart Window again.
 */
export const GuestsDisabledNotification = {
  init() {
    lazy.AuthProvider.addEventListener("AuthProvider:ImplSwitched", this);
    lazy.AccessService.addEventListener("AccessService:StateChanged", this);
  },

  uninit() {
    lazy.AuthProvider.removeEventListener("AuthProvider:ImplSwitched", this);
    lazy.AccessService.removeEventListener("AccessService:StateChanged", this);
    this.removeAll();
    dismissed = false;
  },

  handleEvent(event) {
    switch (event.type) {
      case "AuthProvider:ImplSwitched":
        if (
          event.detail.from === "guest" &&
          lazy.AuthProvider.guestRefusal ===
            lazy.GuestRefusals.GUESTS_DISABLED &&
          // A user already signed in to a Mozilla account keeps access.
          !hasAccess()
        ) {
          this.showAll();
        }
        break;
      case "AccessService:StateChanged":
        if (event.detail.state === lazy.AccessStates.READY) {
          dismissed = false;
          this.removeAll();
        }
        break;
    }
  },

  *aiWindows() {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      if (!win.closed && lazy.AIWindow.isAIWindowActive(win)) {
        yield win;
      }
    }
  },

  showAll() {
    for (const win of this.aiWindows()) {
      this.show(win).catch(console.error);
    }
  },

  /**
   * Shows the infobar in a window that became a Smart Window while guest
   * access is turned off and the user has no access, such as one restored at
   * startup without going through sign-in.
   *
   * @param {Window} win
   */
  maybeShow(win) {
    if (
      lazy.AuthProvider.guestRefusal === lazy.GuestRefusals.GUESTS_DISABLED &&
      !hasAccess()
    ) {
      this.show(win).catch(console.error);
    }
  },

  /**
   * @param {Window} win
   */
  remove(win) {
    win.gNotificationBox?.getNotificationWithValue(NOTIFICATION_VALUE)?.close();
  },

  removeAll() {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      this.remove(win);
    }
  },

  /**
   * @param {Window} win A browser window in Smart Window mode
   */
  async show(win) {
    const box = win.gNotificationBox;
    if (
      dismissed ||
      pendingWindows.has(win) ||
      box.getNotificationWithValue(NOTIFICATION_VALUE)
    ) {
      return;
    }
    pendingWindows.add(win);
    let notification;
    try {
      notification = await box.appendNotification(
        NOTIFICATION_VALUE,
        {
          priority: box.PRIORITY_INFO_MEDIUM,
          eventCallback: event => {
            if (event === "dismissed") {
              dismissed = true;
              this.removeAll();
            }
          },
        },
        [
          {
            "l10n-id": "smartwindow-guests-disabled-notification-sign-in",
            primary: true,
            callback: () => {
              lazy.AuthProvider.promptMozillaAccountSignIn(
                win.gBrowser.selectedBrowser
              ).catch(console.error);
              // Stays until the user can use Smart Window again.
              return true;
            },
          },
        ]
      );
    } finally {
      pendingWindows.delete(win);
    }
    // Access may have come back, or the window may have switched to Classic,
    // while the infobar was being added.
    if (hasAccess() || !lazy.AIWindow.isAIWindowActive(win)) {
      notification.close();
      return;
    }
    // appendNotification takes no heading, so the bar is localized here.
    const { l10n } = notification.ownerDocument;
    l10n.setAttributes(
      notification,
      "smartwindow-guests-disabled-notification"
    );
    await l10n.translateElements([notification]);
  },
};
