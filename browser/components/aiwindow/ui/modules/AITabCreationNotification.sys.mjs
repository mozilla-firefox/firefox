/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  URILoadingHelper: "resource:///modules/URILoadingHelper.sys.mjs",
});

/**
 * The infobar a window shows, whichever tab is selected, while a Smart Page
 * requested from a tab menu is created, then once it is ready to open or could
 * not be created. One instance follows one page.
 */
export class AITabCreationNotification {
  /** @type {ChromeWindow} */
  #win;

  /** @type {?Element} */
  #creating = null;

  /**
   * @param {ChromeWindow} win - The window the user asked for the page in.
   */
  constructor(win) {
    this.#win = win;
  }

  /**
   * Shows that the page is being created, in place of any bar the window still
   * shows for an earlier page that could not be created. Dismissing the bar
   * leaves creation running, so the ready bar still appears.
   *
   * @param {object} options
   * @param {() => void} options.onStop - Called when the user stops creation.
   * @param {string} [options.title] - What to call the page until it has its
   *   own title. The bar's string doesn't use it yet.
   */
  async showCreating({ onStop, title }) {
    const box = this.#win.gNotificationBox;
    for (const notification of box.allNotifications) {
      if (notification.getAttribute("value") == "aitab-failed") {
        notification.close();
      }
    }
    this.#creating = await box.appendNotification(
      "aitab-creating",
      {
        label: {
          "l10n-id": "smartwindow-aitab-creating-notification",
          "l10n-args": { title },
        },
        priority: box.PRIORITY_INFO_MEDIUM,
      },
      [
        {
          "l10n-id": "smartwindow-aitab-creating-notification-stop",
          callback: () => onStop(),
        },
      ]
    );
  }

  /**
   * Replaces the creating bar with one that opens the page.
   *
   * @param {object} page
   * @param {string} page.title
   * @param {string} page.viewerURL
   */
  async showReady({ title, viewerURL }) {
    this.#closeCreating();
    const box = this.#win.gNotificationBox;
    const notification = await box.appendNotification(
      "aitab-ready",
      {
        label: {
          "l10n-id": "smartwindow-aitab-ready-notification",
          "l10n-args": { title },
        },
        priority: box.PRIORITY_INFO_MEDIUM,
      },
      [
        {
          "l10n-id": "smartwindow-aitab-ready-notification-open-current",
          callback: () => this.#open(viewerURL, "current"),
        },
        {
          "l10n-id": "smartwindow-aitab-ready-notification-open-new",
          callback: () => this.#open(viewerURL, "new"),
        },
      ]
    );
    notification.setAttribute("type", "success");
  }

  /**
   * Replaces the creating bar with one saying the page could not be created.
   */
  async showFailed() {
    await this.#showFailure("smartwindow-aitab-failed-notification");
  }

  /**
   * Replaces the creating bar with one saying the model declined to make a
   * page from these sources, as opposed to creation going wrong.
   *
   * @param {number} sourceCount - How many pages it was asked to use.
   */
  async showDeclined(sourceCount) {
    await this.#showFailure("smartwindow-aitab-declined-notification", {
      sourceCount,
    });
  }

  /**
   * @param {string} l10nId - Has a heading and a message.
   * @param {object} [l10nArgs]
   */
  async #showFailure(l10nId, l10nArgs) {
    this.#closeCreating();
    const box = this.#win.gNotificationBox;
    const notification = await box.appendNotification(
      "aitab-failed",
      { priority: box.PRIORITY_WARNING_MEDIUM },
      [
        {
          "l10n-id": "smartwindow-aitab-failed-notification-dismiss",
          callback() {},
        },
      ]
    );
    // appendNotification takes no heading, so the bar is localized here.
    const { l10n } = notification.ownerDocument;
    l10n.setAttributes(notification, l10nId, l10nArgs);
    await l10n.translateElements([notification]);
    notification.setAlertRole();
  }

  #closeCreating() {
    this.#creating?.close();
    this.#creating = null;
  }

  /**
   * @param {string} viewerURL
   * @param {"current"|"new"} openTarget - Relative to the tab selected now.
   */
  #open(viewerURL, openTarget) {
    const browser = this.#win.gBrowser.selectedBrowser;
    const { userContextId } = browser.browsingContext.originAttributes;
    lazy.URILoadingHelper.openTrustedLinkIn(
      this.#win,
      viewerURL,
      openTarget == "current" ? "current" : "tab",
      {
        targetBrowser: browser,
        userContextId,
        forceForeground: true,
        relatedToCurrent: true,
      }
    );
    Glean.smartWindow.aitabOpen.record({
      open_target: openTarget,
      card_state: "notification",
    });
  }
}
