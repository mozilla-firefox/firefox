/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);
const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);

// This module touches the preferences window directly (window timers,
// location.hash, document.visibilityState), so it must be imported by
// modules loaded in the preferences window's global, such as the setting
// configs, which share this single instance and its polling timer.

const lazy = {};

if (Cc["@mozilla.org/gio-service;1"]) {
  XPCOMUtils.defineLazyServiceGetter(
    lazy,
    "gGIOService",
    "@mozilla.org/gio-service;1",
    Ci.nsIGIOService
  );
} else {
  lazy.gGIOService = null;
}

function canPoll() {
  return (
    (location.hash == "" ||
      location.hash == "#home" ||
      location.hash == "#sync" ||
      location.hash == "#browserIcon" ||
      location.hash == "#privacy") &&
    document.visibilityState == "visible"
  );
}

/**
 * A helper object containing all logic related to detecting and setting the
 * browser as the user's default, including polling for changes in Preferences.
 */
export const DefaultBrowserHelper = {
  /**
   * @type {number}
   */
  _backoffIndex: 0,

  /**
   * The current setting's refresh function, cleared on teardown.
   *
   * @type {(() => Promise<void>) | null}
   */
  _refresh: null,

  /** Take a fresh sample if the default-browser setting is active. */
  refreshDefaultBrowser() {
    return this._refresh?.();
  },

  /**
   * @type {typeof import('../shell/ShellService.sys.mjs').ShellService | undefined}
   */
  get shellSvc() {
    return (
      AppConstants.HAVE_SHELL_SERVICE &&
      // getShellService() is a utilityOverlay.js global on the preferences
      // window; using it (rather than importing ShellService directly) keeps
      // the mock seam that browser_defaultbrowser_alwayscheck.js relies on.
      // @ts-ignore from utilityOverlay.js
      window.getShellService()
    );
  },

  /**
   * Poll while the shared default-browser setting is active. Only that setting
   * calls this; other code depends on the setting, so a window has one session
   * and one result.
   *
   * @param {(isDefault: boolean) => void} onChange Called with the new state
   *   when it changes, starting with the first check.
   * @param {AbortSignal} signal Aborted when the setting is torn down.
   * @returns {Promise<void>} Resolves after the initial check and timer setup.
   */
  async pollForDefaultChanges(onChange, signal) {
    if (signal.aborted) {
      return;
    }
    /** @type {boolean | null} */
    let lastIsDefault = null;
    const read = async () => {
      try {
        const isDefault = this.canCheck
          ? !!(await this.shellSvc?.isDefaultBrowserAsync(false, true))
          : false;
        if (!signal.aborted && isDefault !== lastIsDefault) {
          lastIsDefault = isDefault;
          onChange(isDefault);
        }
      } catch (error) {
        // If the OS check failed, keep the last result and retry on the next poll.
        console.error(error);
      }
    };

    /** @type {Promise<void> | null} */
    let pending = null;
    const refresh = async () => {
      // An older read may have sampled the OS before a set-default action.
      // Callers waiting for the same read can share the next sample.
      if (pending) {
        await pending;
      }
      if (!signal.aborted) {
        pending ??= read().finally(() => {
          pending = null;
        });
        await pending;
      }
    };
    this._refresh = refresh;

    const backoffTimes = [
      1000, 1000, 1000, 1000, 2000, 2000, 2000, 5000, 5000, 10000,
    ];
    /** @type {number | undefined} */
    let timer;
    /** @param {number} delay */
    const schedule = delay => {
      timer = window.setTimeout(() => {
        window.requestIdleCallback(pollForDefaultBrowser);
      }, delay);
    };
    const pollForDefaultBrowser = async () => {
      // The timeout may already have queued this idle callback before teardown.
      if (signal.aborted) {
        return;
      }
      if (canPoll()) {
        await refresh();
      }

      // Notifying the setting may have stopped this poll.
      if (!signal.aborted) {
        schedule(backoffTimes[this._backoffIndex]);
        this._backoffIndex = Math.min(
          this._backoffIndex + 1,
          backoffTimes.length - 1
        );
      }
    };
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        // Leave the helper alone if a newer session has replaced this one.
        if (this._refresh === refresh) {
          this._refresh = null;
        }
      },
      { once: true }
    );

    // Refresh once when returning to a relevant pane or revealing its tab.
    let activePane = canPoll() ? location.hash : null;
    const onPaneOrVisibilityChange = () => {
      const pane = canPoll() ? location.hash : null;
      const enteredPane = pane !== null && pane !== activePane;
      activePane = pane;
      if (enteredPane) {
        refresh();
      }
    };
    for (const type of ["paneshown", "visibilitychange"]) {
      document.addEventListener(type, onPaneOrVisibilityChange, { signal });
    }
    await refresh();
    if (!signal.aborted) {
      schedule(backoffTimes[this._backoffIndex]);
    }
  },

  /**
   * Attempts to set the browser as the user's
   * default through the shell service.
   *
   * @returns {Promise<void>}
   */
  async setDefaultBrowser() {
    // Reset exponential backoff delay time in order to do visual update in pollForDefaultBrowser.
    this._backoffIndex = 0;

    try {
      await this.shellSvc?.setDefaultBrowser(false);
    } catch (e) {
      console.error(e);
    }
    // The OS may have opened a chooser without changing the default.
    await this.refreshDefaultBrowser();
  },

  /**
   * Checks whether the browser is capable of being made default.
   *
   * @type {boolean}
   */
  get canCheck() {
    return (
      this.shellSvc &&
      /**
       * Flatpak does not support setting nor detection of default browser
       */
      !lazy.gGIOService?.isRunningUnderFlatpak
    );
  },
};
