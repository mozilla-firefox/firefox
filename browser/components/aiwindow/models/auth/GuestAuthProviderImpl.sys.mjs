/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthProviderImpl } from "moz-src:///browser/components/aiwindow/models/auth/AuthProviderImpl.sys.mjs";
import {
  GuestRefusals,
  MLPAErrors,
} from "moz-src:///browser/components/aiwindow/models/MLPAErrors.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const PREF_TOKEN = "browser.smartwindow.auth.guest.token";
const PREF_MODE = "browser.smartwindow.auth.guest.mode";
const PREF_REFUSAL = "browser.smartwindow.auth.guest.refusal";
const PREF_FORCE_CHALLENGE = "browser.smartwindow.auth.guest.forceChallenge";
const FORCE_CHALLENGE_TYPES = ["dynamic", "interactive", "non-interactive"];
const PREF_FORCE_CHALLENGE_COUNT =
  "browser.smartwindow.auth.guest.forceChallengeCount";
const VERIFY_PATH = "/verify/v1/guest";
const SUCCESS_PATH = "/verify/v1/guest/success";
const REFRESH_PATH = "/verify/v1/guest/refresh";

const REFRESH_REFRESHED = "refreshed";
const REFRESH_REJECTED = "rejected";
const REFRESH_TRANSIENT = "transient";

const REFUSAL_CODES = new Map([
  [MLPAErrors.GUESTS_DISABLED, GuestRefusals.GUESTS_DISABLED],
  [MLPAErrors.GUEST_CAP_REACHED, GuestRefusals.MAX_GUESTS],
]);

const lazy = XPCOMUtils.declareLazy({
  AccessService:
    "moz-src:///browser/components/aiwindow/models/AccessService.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  openAIEngine:
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs",
  AccessSpotlight:
    "moz-src:///browser/components/aiwindow/ui/modules/AccessSpotlight.sys.mjs",
  token: {
    pref: PREF_TOKEN,
    onUpdate: () => lazy.AccessService.recomputeState(),
  },
  mode: {
    pref: PREF_MODE,
  },
  forceChallenge: {
    pref: PREF_FORCE_CHALLENGE,
  },
  forceChallengeCount: {
    pref: PREF_FORCE_CHALLENGE_COUNT,
  },
});

/**
 * The mock guest routes answer with JSON only, so tab sign-in, which waits for
 * a redirect, never uses them.
 *
 * @param {"refresh"|"issue"} target The kind of MLPA request
 * @returns {string} The path prefix of the MLPA mock routes when the mock
 *   error pref sets a code for target, otherwise an empty string
 */
function mockPathPrefix(target) {
  return lazy.openAIEngine.mlpaMockError[target] ? "/mock" : "";
}

/**
 * AuthProviderImpl that obtains a guest token from MLPA, without an account.
 */
export class GuestAuthProviderImpl extends AuthProviderImpl {
  /** @type {Promise<boolean>|null} */
  #refreshPromise = null;

  static cleanup() {
    Services.prefs.clearUserPref(PREF_TOKEN);
  }

  static clearRefusal() {
    Services.prefs.clearUserPref(PREF_REFUSAL);
  }

  /**
   * Records the refusal an MLPA error code reports, if it is one.
   *
   * @param {number|string|undefined} errorCode
   */
  #recordRefusal(errorCode) {
    const refusal = REFUSAL_CODES.get(errorCode);
    if (refusal) {
      Services.prefs.setStringPref(PREF_REFUSAL, refusal);
    }
  }

  /**
   * Reports an error response from MLPA's guest endpoints to AccessService,
   * and records the refusal of guest access it reports, if any.
   *
   * @param {Response} response
   * @returns {Promise<number|string|undefined>} The MLPA error code
   */
  async #reportErrorResponse(response) {
    const errorCode = await GuestAuthProviderImpl.#parseErrorCode(response);
    lazy.AccessService.reportError({
      status: response.status,
      error: errorCode,
    });
    this.#recordRefusal(errorCode);
    return errorCode;
  }

  /**
   * Stores a new guest token, which means guest access works again.
   *
   * @param {string} token
   */
  #setToken(token) {
    GuestAuthProviderImpl.clearRefusal();
    Services.prefs.setStringPref(PREF_TOKEN, token);
  }

  get providerName() {
    return "guest";
  }

  async getToken() {
    return lazy.token || null;
  }

  async handleTokenRejection(token, { isRetry, status, error }) {
    // Stale token, already refreshed by a concurrent request: just retry once.
    if (token !== lazy.token) {
      return !isRetry;
    }

    if (
      ((status === 401 || status === 404) &&
        error === MLPAErrors.GUESTS_DISABLED) ||
      (status === 403 && error === MLPAErrors.GUEST_CAP_REACHED)
    ) {
      this.#recordRefusal(error);
      this.#fallBack("token_rejected");
      return false;
    }

    if (status !== 401) {
      return false;
    }

    if (!isRetry) {
      this.#refreshPromise ??= this.#refreshToken(token).finally(() => {
        this.#refreshPromise = null;
      });
      const result = await this.#refreshPromise;
      if (result === REFRESH_REFRESHED) {
        return true;
      }
      if (result === REFRESH_TRANSIENT) {
        return false;
      }
    }

    if (token === lazy.token) {
      this.#fallBack("token_rejected");
    }
    return false;
  }

  /**
   * Drops the token and asks AuthProvider to switch to another backend.
   *
   * @param {string} reason See AuthProviderImpl:FallbackNeeded
   */
  #fallBack(reason) {
    Services.prefs.clearUserPref(PREF_TOKEN);
    this.dispatchEvent(
      new CustomEvent("AuthProviderImpl:FallbackNeeded", {
        detail: { reason },
      })
    );
  }

  /**
   * Exchanges a rejected token for a new one.
   *
   * @param {string} token
   * @returns {Promise<string>} REFRESH_REFRESHED if a new token was stored,
   *   REFRESH_REJECTED if MLPA refused the refresh, REFRESH_TRANSIENT if it
   *   failed for a reason that may not happen again
   */
  async #refreshToken(token) {
    let response;
    try {
      const origin = new URL(lazy.openAIEngine.endpoint).origin;
      response = await fetch(
        `${origin}${mockPathPrefix("refresh")}${REFRESH_PATH}`,
        {
          method: "POST",
          credentials: "omit",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
            ...lazy.openAIEngine.mockErrorHeaders("refresh"),
          },
        }
      );
    } catch (error) {
      console.error("Error refreshing the guest token:", error);
      return REFRESH_TRANSIENT;
    }

    if (!response.ok) {
      console.error(`Guest token refresh failed: ${response.status}`);
      const errorCode = await this.#reportErrorResponse(response);
      if (
        response.status === 401 ||
        (response.status === 403 &&
          errorCode === MLPAErrors.GUEST_CAP_REACHED) ||
        (response.status === 404 && errorCode === MLPAErrors.GUESTS_DISABLED)
      ) {
        return REFRESH_REJECTED;
      }
      return REFRESH_TRANSIENT;
    }

    let newToken;
    try {
      newToken = GuestAuthProviderImpl.#parseTokenResponse(
        await response.json()
      );
    } catch (error) {
      console.error("Invalid guest token refresh response:", error);
      return REFRESH_TRANSIENT;
    }

    if (token !== lazy.token) {
      return REFRESH_TRANSIENT;
    }
    this.#setToken(newToken);
    return REFRESH_REFRESHED;
  }

  /**
   * @param {Response} response
   * @returns {Promise<number|string|undefined>} The MLPA error code of an
   *   error response, either top-level or nested in detail
   */
  static async #parseErrorCode(response) {
    try {
      const body = await response.json();
      return body?.error ?? body?.detail?.error;
    } catch {
      return undefined;
    }
  }

  static #parseTokenResponse({ access_token: token, token_type: tokenType }) {
    if (typeof token !== "string" || !token || tokenType !== "Bearer") {
      throw new Error("Invalid guest token response");
    }
    return token;
  }

  async isSignedIn() {
    return this.signedIn;
  }

  get signedIn() {
    return !!lazy.token;
  }

  async canSignIn() {
    return true;
  }

  async signIn(browser) {
    if (
      !(
        lazy.AuthProvider.hasToUConsent &&
        lazy.AuthProvider.hasFirefoxToUConsent
      ) &&
      !(await lazy.AccessSpotlight.showTermsOfUse(browser))
    ) {
      return false;
    }

    const origin = new URL(lazy.openAIEngine.endpoint).origin;
    const state = crypto.randomUUID();
    const query = `?state=${encodeURIComponent(state)}`;

    const pageURL = `${origin}${VERIFY_PATH}${query}`;
    const fetchURL = `${origin}${mockPathPrefix("issue")}${VERIFY_PATH}${query}`;

    const stopForcingChallenge = this.#forceChallenge(origin);
    try {
      if (lazy.mode === "tab") {
        return await this.#signInWithTab(browser, pageURL, origin, state);
      }
      try {
        if (lazy.mode === "modal") {
          return await this.#signInWithModal(
            browser,
            fetchURL,
            pageURL,
            origin,
            state
          );
        }
        return await this.#signInWithFetch(fetchURL);
      } catch (error) {
        await lazy.AccessSpotlight.showAccessError(
          browser,
          error.refusal ?? null
        ).catch(e => console.error("Error showing access error modal:", e));
        throw error;
      }
    } finally {
      stopForcingChallenge();
    }
  }

  /**
   * Adds the x-force-challenge-<type> header to requests for VERIFY_PATH on
   * origin, if PREF_FORCE_CHALLENGE is set. Only page loads count towards
   * PREF_FORCE_CHALLENGE_COUNT, so the direct fetch doesn't use one up.
   * Page loads after that aren't forced, so solving the last forced
   * challenge lets the user through.
   *
   * @param {string} origin
   * @returns {Function} Stops watching for requests.
   */
  #forceChallenge(origin) {
    const type = lazy.forceChallenge;
    if (!FORCE_CHALLENGE_TYPES.includes(type)) {
      return () => {};
    }
    let remaining = lazy.forceChallengeCount;
    const forceAll = remaining <= 0;

    const topic = "http-on-modify-request";
    let watching = true;
    const stop = () => {
      if (watching) {
        watching = false;
        Services.obs.removeObserver(observer, topic);
      }
    };
    const observer = subject => {
      const channel = subject.QueryInterface(Ci.nsIHttpChannel);
      const { URI } = channel;
      if (URI.prePath !== origin || URI.filePath !== VERIFY_PATH) {
        return;
      }
      channel.setRequestHeader(`x-force-challenge-${type}`, "1", false);
      const isPageLoad =
        channel.loadInfo.externalContentPolicyType ===
        Ci.nsIContentPolicy.TYPE_DOCUMENT;
      if (isPageLoad && !forceAll && --remaining <= 0) {
        stop();
      }
    };
    Services.obs.addObserver(observer, topic);
    return stop;
  }

  async #signInWithFetch(url) {
    this.#setToken(await this.#requestToken(url));
    return true;
  }

  /**
   * Requests a guest token directly, without showing any UI.
   *
   * @param {string} url
   * @param {object} [options]
   * @param {boolean} [options.allowChallenge] Resolve to null instead of
   *   throwing when Fastly answers with an HTML challenge page
   * @returns {Promise<?string>} The token, or null for a challenge
   */
  async #requestToken(url, { allowChallenge = false } = {}) {
    const response = await fetch(url, {
      credentials: "omit",
      headers: {
        Accept: "application/json",
        ...lazy.openAIEngine.mockErrorHeaders("issue"),
      },
    });
    if (
      allowChallenge &&
      response.ok &&
      response.headers.get("content-type")?.startsWith("text/html")
    ) {
      return null;
    }
    if (!response.ok) {
      const errorCode = await this.#reportErrorResponse(response);
      if (response.status === 404 && errorCode === MLPAErrors.GUESTS_DISABLED) {
        this.#fallBack("other");
      }
      throw Object.assign(
        new Error(`Guest token request failed: ${response.status}`),
        { refusal: REFUSAL_CODES.get(errorCode) ?? null }
      );
    }

    return GuestAuthProviderImpl.#parseTokenResponse(await response.json());
  }

  /**
   * Requests a token directly, and if Fastly answers with a challenge, shows
   * the verification page in a modal until the user passes it.
   *
   * @param {Browser} browser
   * @param {string} fetchURL The verify URL to request directly
   * @param {string} pageURL The verify URL to show in the modal
   * @param {string} origin
   * @param {string} state
   * @returns {Promise<boolean>} Whether the user got a token
   */
  async #signInWithModal(browser, fetchURL, pageURL, origin, state) {
    const directToken = await this.#requestToken(fetchURL, {
      allowChallenge: true,
    });
    if (directToken) {
      this.#setToken(directToken);
      return true;
    }

    let token = null;
    let reachedSuccess = false;
    // Held strongly here because the browser only keeps a weak reference.
    let progressListener = null;

    const shown = await lazy.AccessSpotlight.showGuestVerification(
      browser,
      pageURL,
      (embeddedBrowser, dialog) => {
        progressListener = {
          QueryInterface: ChromeUtils.generateQI([
            Ci.nsIWebProgressListener,
            Ci.nsISupportsWeakReference,
          ]),

          onLocationChange(webProgress, _request, location) {
            if (
              !webProgress.isTopLevel ||
              location.prePath !== origin ||
              location.filePath !== SUCCESS_PATH
            ) {
              return;
            }
            const params = new URLSearchParams(location.ref);
            if (params.get("state") !== state) {
              return;
            }
            reachedSuccess = true;
            token = params.get("access_token");
            embeddedBrowser.removeProgressListener(progressListener);
            dialog.frameContentWindow?.close();
          },
        };
        embeddedBrowser.addProgressListener(
          progressListener,
          Ci.nsIWebProgress.NOTIFY_LOCATION
        );
      }
    );

    if (!shown) {
      throw new Error("Could not show guest verification modal");
    }
    if (!reachedSuccess) {
      // Closing the modal skips verification, so drop any token left over.
      GuestAuthProviderImpl.cleanup();
      return false;
    }
    if (!token) {
      throw new Error("Guest verification succeeded without a token");
    }
    this.#setToken(token);
    return true;
  }

  async #signInWithTab(browser, url, origin, state) {
    const guestBrowser = await new Promise(resolve => {
      browser.documentGlobal.openLinkIn(url, "tab", {
        private: false,
        triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal(
          {}
        ),
        resolveOnContentBrowserCreated: resolve,
        forceForeground: true,
      });
    });

    const gBrowser = guestBrowser.getTabBrowser();
    const guestTab = gBrowser.getTabForBrowser(guestBrowser);

    const token = await new Promise(resolve => {
      const controller = new AbortController();
      const { signal } = controller;
      const finish = value => {
        controller.abort();
        resolve(value);
      };

      const progressListener = {
        QueryInterface: ChromeUtils.generateQI([
          Ci.nsIWebProgressListener,
          Ci.nsISupportsWeakReference,
        ]),

        onLocationChange(webProgress, _request, location) {
          if (
            !webProgress.isTopLevel ||
            location.prePath !== origin ||
            location.filePath !== SUCCESS_PATH
          ) {
            return;
          }
          const params = new URLSearchParams(location.ref);
          if (params.get("state") !== state) {
            return;
          }
          finish(params.get("access_token"));
        },
      };

      guestTab.addEventListener("TabClose", () => finish(null), {
        once: true,
        signal,
      });
      guestTab.documentGlobal.addEventListener("unload", () => finish(null), {
        once: true,
        signal,
      });

      guestBrowser.addProgressListener(
        progressListener,
        Ci.nsIWebProgress.NOTIFY_LOCATION
      );
      signal.addEventListener(
        "abort",
        () => guestBrowser.removeProgressListener(progressListener),
        { once: true }
      );
    });

    if (!token) {
      return false;
    }

    this.#setToken(token);

    if (
      Services.prefs.getBoolPref(
        "browser.smartwindow.firstrun.hasCompleted",
        false
      )
    ) {
      gBrowser.removeTab(guestTab);
    }

    return true;
  }
}
