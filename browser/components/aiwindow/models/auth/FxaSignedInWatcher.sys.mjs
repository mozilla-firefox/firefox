/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AccessService:
    "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs",
  getFxAccountsSingleton: "resource://gre/modules/FxAccounts.sys.mjs",
  GuestAuthProviderImpl:
    "moz-src:///browser/components/aiwindow/models/auth/GuestAuthProviderImpl.sys.mjs",
  UIState: "resource://services-sync/UIState.sys.mjs",
  log: () =>
    console.createInstance({
      logModule: "FxaSignedInWatcher",
      maxLogLevelPref: "browser.smartwindow.auth.logLevel",
    }),
});

/**
 * Tracks whether a verified Mozilla account is signed in, so that the last
 * known state can be read synchronously.
 *
 * @fires FxaSignedInWatcherSingleton#"FxaSignedInWatcher:StateChanged"
 *  When the signed-in state changes.
 */
class FxaSignedInWatcherSingleton extends EventTarget {
  #signedIn = false;

  /** @type {Promise<void>|null} */
  #initPromise = null;

  #onUIStateUpdate = () =>
    this.#setSignedIn(
      lazy.UIState.get().status === lazy.UIState.STATUS_SIGNED_IN
    );

  /**
   * The last known state. Only meaningful once init has resolved.
   *
   * @returns {boolean}
   */
  get signedIn() {
    return this.#signedIn;
  }

  /**
   * Waits for init, then returns the signed-in state.
   *
   * @returns {Promise<boolean>} Whether a verified Mozilla account is signed in
   */
  async isFxaSignedIn() {
    await this.init();
    return this.signedIn;
  }

  /**
   * Reads the initial state and starts watching for changes.
   *
   * @returns {Promise<void>}
   */
  init() {
    this.#initPromise ??= (async () => {
      Services.obs.addObserver(this.#onUIStateUpdate, lazy.UIState.ON_UPDATE);
      try {
        const fxAccounts = lazy.getFxAccountsSingleton();
        const user = await fxAccounts.getSignedInUser();
        this.#setSignedIn(
          !!user?.verified && (await fxAccounts.hasLocalSession())
        );
      } catch (error) {
        lazy.log.error("Error checking the account state:", error);
      }
    })();
    return this.#initPromise;
  }

  #setSignedIn(signedIn) {
    if (signedIn === this.#signedIn) {
      return;
    }
    this.#signedIn = signedIn;
    if (signedIn) {
      // A Mozilla account gets past a refusal of guest access.
      lazy.GuestAuthProviderImpl.clearRefusal();
    }
    // After the event, so AuthImplSelector has switched backends if needed.
    this.dispatchEvent(new Event("FxaSignedInWatcher:StateChanged"));
    lazy.AccessService.recomputeState();
  }
}

export const FxaSignedInWatcher = new FxaSignedInWatcherSingleton();
