/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { AUTH_ERRORS } from "moz-src:///toolkit/components/ipprotection/IPPAuthProvider.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  IPPAutoActivation:
    "moz-src:///toolkit/components/ipprotection/IPPAutoActivation.sys.mjs",
  IPPChannelFilter:
    "moz-src:///toolkit/components/ipprotection/IPPChannelFilter.sys.mjs",
  IPPMode:
    "moz-src:///toolkit/components/ipprotection/IPPChannelFilter.sys.mjs",
  IPPLifecycleHelper:
    "moz-src:///toolkit/components/ipprotection/IPPLifecycleHelper.sys.mjs",
  IPPNetworkUtils:
    "moz-src:///toolkit/components/ipprotection/IPPNetworkUtils.sys.mjs",
  IPPNetworkErrorObserver:
    "moz-src:///toolkit/components/ipprotection/IPPNetworkErrorObserver.sys.mjs",
  IPProtectionServerlist:
    "moz-src:///toolkit/components/ipprotection/IPProtectionServerlist.sys.mjs",
  IPProtectionService:
    "moz-src:///toolkit/components/ipprotection/IPProtectionService.sys.mjs",
  IPProtectionStates:
    "moz-src:///toolkit/components/ipprotection/IPProtectionService.sys.mjs",
  IPPStartupCache:
    "moz-src:///toolkit/components/ipprotection/IPPStartupCache.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

ChromeUtils.defineLazyGetter(
  lazy,
  "setTimeout",
  () =>
    ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs")
      .setTimeout
);
ChromeUtils.defineLazyGetter(
  lazy,
  "clearTimeout",
  () =>
    ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs")
      .clearTimeout
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "timeout",
  "browser.ipProtection.guardian.timeout",
  Temporal.Duration.from({ seconds: 30 }).total("milliseconds")
);

// How long an activation stays in ACTIVATING waiting for the service to
// become ready.
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "serviceWaitTimeout",
  "browser.ipProtection.serviceWaitTimeout",
  Temporal.Duration.from({ seconds: 90 }).total("milliseconds")
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "retryAfter",
  "browser.ipProtection.guardian.retryAfter",
  500
);

// Ceiling for the exponential rotation backoff, so wake recovery keeps probing
// often enough to catch connectivity returning.
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "maxRetryAfter",
  "browser.ipProtection.guardian.maxRetryAfter",
  Temporal.Duration.from({ seconds: 30 }).total("milliseconds")
);

// Overall budget for a wake-recovery rotation: longer than the in-session
// `timeout` since the network is often absent for a while after wake, but bounded
// so we surface a recoverable error instead of hanging forever.
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "wakeTimeout",
  "browser.ipProtection.guardian.wakeTimeout",
  Temporal.Duration.from({ minutes: 2 }).total("milliseconds")
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "attemptTimeout",
  "browser.ipProtection.guardian.attemptTimeout",
  Temporal.Duration.from({ seconds: 10 }).total("milliseconds")
);

// Floor for scheduled rotations. A freshly fetched pass that is already due for
// rotation would otherwise schedule with a zero delay, and since a successful
// rotation reschedules the next one, that spins into a tight rotation loop.
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "minRotationInterval",
  "browser.ipProtection.guardian.minRotationInterval",
  Temporal.Duration.from({ seconds: 1 }).total("milliseconds")
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "autoStartFeaturePref",
  "browser.ipProtection.features.autoStart",
  false
);

const AUTOSTART_PREF = "browser.ipProtection.autoStartEnabled";

export const ERRORS = Object.freeze({
  GENERIC: "generic-error",
  NETWORK: "network-error",
  CATASTROPHIC: "catastrophic-error",
  TIMEOUT: "timeout-error", // Activation took too long and was aborted
  MISSING_PROMISE: "missing-activation-promise", // Expected promise was not returned
  MISSING_ABORT: "missing-abort-controller", // Expected abort controller was not returned
  MISSING_PASS: "missing-pass", // A rotation completed without a pass or an error
  PASS_UNAVAILABLE: "pass-unavailable", // No pass was returned from the server
  SERVER_NOT_FOUND: "server-not-found", // No server was found for the location
  SERVERLIST_UNAVAILABLE: "serverlist-unavailable", // The server list could not be fetched
  CANCELED: "activation-canceled", // Activation was canceled
  VPN_UNAVAILABLE: "vpn-unavailable", // VPN unavailable in local region
  NOT_READY: "not-ready-error", // Activation was requested outside of the ready state
  QUOTA_EXHAUSTED: "quota-exhausted", // The bandwidth limit has been reached
  CONNECTION_FAILED: "connection-failed", // The proxy connection never came up

  /**
   * Maps an auth provider error onto this vocabulary. Causes without a name of
   * our own pass through unchanged.
   *
   * @param {import("./IPPAuthProvider.sys.mjs").AuthError} error
   * @returns {string}
   */
  from(error) {
    switch (error) {
      case AUTH_ERRORS.NETWORK_ERROR:
        return ERRORS.NETWORK;
      case AUTH_ERRORS.SERVER_ERROR:
        return ERRORS.CATASTROPHIC;
      case AUTH_ERRORS.REGION_UNAVAILABLE:
        return ERRORS.VPN_UNAVAILABLE;
      case AUTH_ERRORS.QUOTA_EXCEEDED:
        return ERRORS.QUOTA_EXHAUSTED;
      default:
        return error;
    }
  },
});

const MAX_STACK_FRAMES = 8;
const MAX_SOURCE_LENGTH = 500; // Glean's event extra limit.

/**
 * The privileged frames of a stack as "function@filename:line:column",
 * innermost first. Dropping the directories keeps any URL out of telemetry.
 *
 * @param {string} stack - a newline separated SpiderMonkey stack.
 * @returns {string} up to eight frames, newline separated.
 */
function stackSource(stack) {
  return stack
    .split("\n")
    .filter(frame => /(?:moz-src|resource|chrome):\/\//.test(frame))
    .slice(0, MAX_STACK_FRAMES)
    .map(frame => frame.replace(/@.*\//, "@"))
    .join("\n")
    .slice(0, MAX_SOURCE_LENGTH);
}

const LOG_PREF = "browser.ipProtection.log";

ChromeUtils.defineLazyGetter(lazy, "logConsole", function () {
  return console.createInstance({
    logModule: "IPP_ProxyManager",
    maxLogLevel: Services.prefs.getBoolPref(LOG_PREF, false) ? "Debug" : "Warn",
  });
});

/**
 * A Type containing the states of the IPPProxyManager.
 *
 * @typedef {"not-ready" | "ready" | "activating" | "active" | "error" | "paused"} IPPProxyState
 * An Object containing instances of the IPPProxyState
 * @typedef {object} IPPProxyStates
 *
 * @property {string} NOT_READY
 *  The proxy is not ready because the main state machine is not in the READY state.
 * @property {string} READY
 *  The proxy is ready to be activated.
 * @property {string} ACTIVE
 *  The proxy is active.
 * @property {string} ERROR
 *  An error occurred while the proxy was active.
 * @property {string} PAUSED
 *  The VPN is paused i.e when the bandwidth limit is reached.
 *
 * Note: If you update this list of states, make sure to update the
 * corresponding documentation in the `docs` folder as well.
 */
export const IPPProxyStates = Object.freeze({
  NOT_READY: "not-ready",
  READY: "ready",
  ACTIVATING: "activating",
  ACTIVE: "active",
  ERROR: "error",
  PAUSED: "paused",
});

/**
 * Schedules a callback to be triggered at a specific timepoint.
 *
 * Allows to schedule callbacks further in the future than setTimeout.
 *
 * @param {Function} callback  - the callback to trigger when the timepoint is reached
 * @param {Temporal.Instant} timepoint - the time to trigger the callback
 * @param {AbortSignal} abortSignal - signal to cancel the scheduled callback
 * @param {object} imports - dependencies for this function, mainly for testing
 */
export async function scheduleCallback(
  callback,
  timepoint,
  abortSignal,
  imports = lazy
) {
  const getNow = imports.getNow || (() => Temporal.Now.instant());
  while (getNow().until(timepoint).total("milliseconds") > 0) {
    if (abortSignal.aborted) {
      return;
    }
    const msUntilTrigger = getNow().until(timepoint).total("milliseconds");
    // clamp the timeout to the max allowed by setTimeout
    const clampedMs = Math.min(msUntilTrigger, 2147483647);
    await new Promise(resolve => {
      const timeoutId = imports.setTimeout(resolve, clampedMs);
      abortSignal.addEventListener(
        "abort",
        () => {
          imports.clearTimeout(timeoutId);
          resolve();
        },
        { once: true }
      );
    });
  }
  if (abortSignal.aborted) {
    return;
  }
  callback();
}

/**
 * Manages the proxy connection for the IPProtectionService.
 */
class IPPProxyManagerSingleton extends EventTarget {
  /** @type {IPPProxyState}  */
  #state = IPPProxyStates.NOT_READY;

  #activatingPromise = null;
  #waitingForService = false;
  #activationAbortController = null;

  #pass = null;
  /**@type {import("./GuardianTypes.sys.mjs").ProxyUsage | null} */
  #usage = null;
  /**@type {import("./IPPChannelFilter.sys.mjs").IPPChannelFilter | null} */
  #connection = null;
  /** @type {{country: object, city: object} | null} */
  #location = null;
  #networkErrorObserver = null;
  // If this is set, we're awaiting a proxy pass rotation.
  /** @type {{ promise: Promise<void>, controller: AbortController } | null} */
  #rotation = null;
  #activatedAt = 0;
  #startConfirmationHandled = false;

  #rotationTimer = 0;
  #usageRefreshAbortController = null;
  /** @type {string | null} */
  #errorType = null;
  #refreshUsageAbortController = null;
  #observingOfflineStatus = false;

  constructor() {
    super();

    this.setErrorState = this.#setErrorState.bind(this);
    this.handleProxyErrorEvent = this.#handleProxyErrorEvent.bind(this);
    this.handleEvent = this.#handleEvent.bind(this);
    this.observeOfflineStatus = this.#observeOfflineStatus.bind(this);

    // This prevents a specific bug: If auto-on is turned on and then
    // VPN is manually activated for first time since browser launch,
    // we would mistakenly show a message.
    XPCOMUtils.defineLazyPreferenceGetter(
      this,
      "autoStartPref",
      AUTOSTART_PREF,
      false,
      () => {
        // Changed mid-session, so any activation from now on isn't a startup one.
        this.#startConfirmationHandled = true;
      }
    );
    // It doesn't update unless it's been called once, so call it once (and do nothing with it).
    this.autoStartPref;
  }

  init() {
    lazy.IPProtectionService.addEventListener(
      "IPProtectionService:StateChanged",
      this.handleEvent
    );
    if (!this.#observingOfflineStatus) {
      Services.obs.addObserver(
        this.observeOfflineStatus,
        "network:offline-status-changed"
      );
      this.#observingOfflineStatus = true;
    }

    if (!this.#usage) {
      this.#usage = lazy.IPPStartupCache.usageInfo;
    }

    // If we loaded a cached usage metric that was reset in the past
    // (e.g. Firefox launched on/after the quota's monthly rollover),
    // try to refresh immediately so we don't display last month's value.
    if (this.#usage && !this.#usage.unlimited) {
      this.#scheduleUsageCheck(this.#usage);
    }
  }

  initOnStartupCompleted() {}

  uninit() {
    lazy.IPProtectionService.removeEventListener(
      "IPProtectionService:StateChanged",
      this.handleEvent
    );
    if (this.#observingOfflineStatus) {
      Services.obs.removeObserver(
        this.observeOfflineStatus,
        "network:offline-status-changed"
      );
      this.#observingOfflineStatus = false;
    }

    if (
      this.#activatingPromise ||
      this.#state === IPPProxyStates.ACTIVE ||
      this.#state === IPPProxyStates.ACTIVATING ||
      this.#state === IPPProxyStates.ERROR
    ) {
      this.stop(false);
    }
    if (this.#usageRefreshAbortController) {
      this.#usageRefreshAbortController.abort();
      this.#usageRefreshAbortController = null;
    }

    this.#pass = null;
    this.#usage = null;
    this.#cancelChannelFilter();
  }

  /**
   * The location the active connection routes through, or null.
   */
  get location() {
    return this.#location;
  }

  /**
   * Checks if the proxy is active and was activated.
   *
   * @returns {Date}
   */
  get activatedAt() {
    return this.#state === IPPProxyStates.ACTIVE && this.#activatedAt;
  }

  get networkErrorObserver() {
    if (!this.#networkErrorObserver) {
      this.#networkErrorObserver = new lazy.IPPNetworkErrorObserver();
      this.#networkErrorObserver.addEventListener(
        "proxy-http-error",
        this.handleProxyErrorEvent
      );
    }
    return this.#networkErrorObserver;
  }

  get active() {
    return this.#connection?.active;
  }

  get isolationKey() {
    return this.#connection?.isolationKey;
  }

  get mode() {
    return this.#connection?.mode ?? null;
  }

  get showConfirmationForBrowserStartup() {
    if (this.#startConfirmationHandled) {
      return false;
    }

    if (!this.isDefaultModeActive) {
      return false;
    }

    // This function is called a couple times while starting up, but VPN is not yet active.
    // Do not change startConfirmationHandled until after the VPN is activated, otherwise we
    // prematurely set startConfirmationHandled, and never show the message.
    this.#startConfirmationHandled = true;

    return this.autoStartPref && lazy.autoStartFeaturePref;
  }

  /**
   * Whether the proxy is up in the mode a user-started connection gets. A
   * narrower connection, such as one kept up only for the sites that always
   * use the VPN, does not count.
   *
   * @returns {boolean}
   */
  get isDefaultModeActive() {
    return (
      this.state === IPPProxyStates.ACTIVE &&
      this.mode === lazy.IPPMode.getDefault()
    );
  }

  /**
   * Resolves once an activation can do its work, so one requested too early
   * waits instead of being thrown away. A cached READY does not count: it is
   * carried over from the previous session.
   *
   * @param {AbortSignal} abortSignal
   * @returns {?Promise<void>}
   *  Null when the service is ready now.
   * @throws {string}
   *  ERRORS.NOT_READY when the service has settled on needing the user.
   */
  #waitForService(abortSignal) {
    const canActivateNow = () =>
      lazy.IPPStartupCache.isStartupCompleted &&
      lazy.IPProtectionService.state === lazy.IPProtectionStates.READY;
    let mayBecomeReady = () =>
      !lazy.IPPStartupCache.isStartupCompleted ||
      (lazy.IPProtectionService.state ===
        lazy.IPProtectionStates.UNINITIALIZED &&
        lazy.IPProtectionService.featureEnabled);
    if (AppConstants.platform === "android") {
      // TODO: Change the expected behavior in GeckoView's
      // IPProtectionControllerTest.
      mayBecomeReady = () => !lazy.IPPStartupCache.isStartupCompleted;
    }

    if (canActivateNow()) {
      return null;
    }
    if (!mayBecomeReady()) {
      throw ERRORS.NOT_READY;
    }

    const { promise, resolve, reject } = Promise.withResolvers();

    const recheck = () => {
      if (canActivateNow()) {
        resolve();
      } else if (!mayBecomeReady()) {
        reject(ERRORS.NOT_READY);
      }
    };

    // Startup completing can make an activation possible, or rule it out, with
    // no state change of its own to report.
    const aborted = () => reject(abortSignal.reason);

    lazy.IPProtectionService.addEventListener(
      "IPProtectionService:StateChanged",
      recheck
    );
    lazy.IPProtectionService.addEventListener(
      "IPProtectionService:StartupCompleted",
      recheck
    );
    abortSignal.addEventListener("abort", aborted, { once: true });

    lazy.logConsole.info("Holding traffic until the service is ready");
    this.#waitingForService = true;
    return promise.finally(() => {
      this.#waitingForService = false;
      lazy.IPProtectionService.removeEventListener(
        "IPProtectionService:StateChanged",
        recheck
      );
      lazy.IPProtectionService.removeEventListener(
        "IPProtectionService:StartupCompleted",
        recheck
      );
      abortSignal.removeEventListener("abort", aborted);
    });
  }

  get hasValidProxyPass() {
    return !!this.#pass?.isValid();
  }

  /**
   * Gets the current usage info.
   * This will be updated on every new ProxyPass fetch,
   * changes to the usage will be notified via the "IPPProxyManager:UsageChanged" event.
   *
   * @returns {import("./GuardianTypes.sys.mjs").ProxyUsage | null}
   */
  get usageInfo() {
    return this.#usage;
  }

  channelFilter() {
    return this.#connection;
  }

  /**
   * @param {import("./IPPChannelFilter.sys.mjs").IPPProxyMode} [mode]
   */
  #createChannelFilter(mode) {
    this.#connection ??= lazy.IPPChannelFilter.create();
    this.#connection.mode =
      mode === undefined ? lazy.IPPMode.getDefault() : lazy.IPPMode.from(mode);
    if (!this.#connection.active) {
      this.#connection.start();
    }
  }

  #cancelChannelFilter() {
    if (this.#connection) {
      this.#connection.stop();
      this.#connection = null;
    }
  }

  get state() {
    return this.#state;
  }

  get errorType() {
    return this.#errorType;
  }

  /**
   * Start the proxy if the user is eligible.
   *
   * @param {boolean} userAction
   * True if started by user action, false if system action
   * @param {boolean} inPrivateBrowsing
   * True if started from a private browsing window
   * @param {string|Promise<string|undefined>} [country]
   * Optional ISO 3166-1 alpha-2 country code to route through, or a promise
   * for one. When omitted, the recommended (anycast) location is used.
   * @param {import("./IPPChannelFilter.sys.mjs").IPPProxyMode} [mode]
   * Mode for this connection. When omitted, browser.ipProtection.mode decides.
   * @returns {Promise<{started: boolean, error?: string}>}
   * Started is true if successfully connected, error contains the error message if it fails.
   */
  start(userAction = true, inPrivateBrowsing = false, country, mode) {
    // Only the user can retry a failed connection from here, so userAction
    // also decides canRetry. The system retries itself through #start().
    return this.#start(
      userAction,
      inPrivateBrowsing,
      country,
      mode,
      userAction
    );
  }

  /**
   * See start().
   *
   * @param {boolean} userAction
   * @param {boolean} inPrivateBrowsing
   * @param {string|Promise<string|undefined>} [country]
   * @param {import("./IPPChannelFilter.sys.mjs").IPPProxyMode} [mode]
   * @param {boolean} canRetry
   * Whether a failed connection in the ERROR state may be started again.
   * @returns {Promise<{started: boolean, error?: string}>}
   */
  async #start(userAction, inPrivateBrowsing, country, mode, canRetry) {
    if (this.#activatingPromise) {
      return this.#activatingPromise;
    }

    if (this.#state === IPPProxyStates.PAUSED) {
      return { started: false, error: ERRORS.QUOTA_EXHAUSTED };
    }

    const retrying = this.#state === IPPProxyStates.ERROR;
    if (retrying) {
      if (!canRetry) {
        return { started: false, error: this.#errorType ?? ERRORS.GENERIC };
      }
      // A retry tears the failed connection down; the next state
      // announced is ACTIVATING, not an idle READY in between.
      this.#stopInternal();
    }

    const abortController = new AbortController();
    const abortSignal = abortController.signal;
    let serviceReady;
    try {
      serviceReady = this.#waitForService(abortSignal);
    } catch (error) {
      // Settles a retry out of ERROR, which would stay in ERROR.
      this.updateState();
      return { started: false, error };
    }
    this.#activationAbortController = abortController;

    // Abort the activation if it exceeds the guardian timeout, or if the user
    // cancels it.
    const timeoutId = lazy.setTimeout(
      () => {
        abortController.abort(ERRORS.TIMEOUT);
      },
      serviceReady ? lazy.serviceWaitTimeout : lazy.timeout
    );

    // Before the first await, so it holds traffic for the whole activation.
    this.#createChannelFilter(mode);

    const { promise: abortPromise, reject } = Promise.withResolvers();
    abortSignal.addEventListener(
      "abort",
      () => {
        reject(abortSignal.reason);
      },
      { once: true }
    );

    const clearActivation = () => {
      this.#activatingPromise = null;
      this.#activationAbortController = null;
    };

    const activating = Promise.race([
      this.#startInternal(abortSignal, country, serviceReady),
      abortPromise,
    ])
      .then(
        started => {
          clearActivation();
          if (this.#state === IPPProxyStates.PAUSED) {
            this.updateState();
            return { started: false, error: ERRORS.QUOTA_EXHAUSTED };
          }
          if (this.#state === IPPProxyStates.ERROR) {
            return { started: false, error: this.#errorType ?? ERRORS.GENERIC };
          }
          // Proxy failed to start but no error was given.
          if (!started) {
            this.#cancelChannelFilter();
            this.updateState();
            return { started: false, error: ERRORS.GENERIC };
          }
          this.#setState(IPPProxyStates.ACTIVE);
          Glean.ipprotection.started.record({
            userAction,
            inPrivateBrowsing,
          });
          return { started: true };
        },
        error => {
          clearActivation();
          if (error === ERRORS.NOT_READY) {
            this.#cancelChannelFilter();
            this.updateState();
          } else if (error === ERRORS.CANCELED) {
            this.#cancelChannelFilter();
            this.#setErrorState(error);
          } else if (userAction && !retrying) {
            this.#connection?.fail();
            this.#cancelChannelFilter();
            this.#setErrorState(error);
          } else {
            // Nobody checks a system activation's result, and a failed retry
            // must not release the traffic ERROR held, so keep holding it in
            // ERROR until stop() rather than retrying from READY.
            this.#setErrorState(error);
          }
          return { started: false, error };
        }
      )
      .finally(() => lazy.clearTimeout(timeoutId));

    this.#activatingPromise = activating;
    // A StateChanged listener can drain microtasks, so the activation may
    // already be settled and cleared by the time dispatching returns.
    this.#setState(IPPProxyStates.ACTIVATING);
    return activating;
  }

  async #startInternal(abortSignal, country, serviceReady) {
    await serviceReady;

    // Check network status before attempting connection
    if (lazy.IPPNetworkUtils.isOffline) {
      throw ERRORS.NETWORK;
    }

    try {
      await lazy.IPProtectionServerlist.maybeFetchList();
    } catch (e) {
      lazy.logConsole.error("Serverlist fetch failed:", e);
      throw ERRORS.SERVERLIST_UNAVAILABLE;
    }

    const notReady = await lazy.IPProtectionService.authProvider.aboutToStart();
    if (notReady) {
      throw ERRORS.from(notReady.error) || ERRORS.GENERIC;
    }

    if (abortSignal?.aborted) {
      throw abortSignal.reason ?? ERRORS.CANCELED;
    }

    // If the current proxy pass is valid, no need to re-authenticate.
    // Throws an error if the proxy pass is not available.
    if (this.#pass == null || this.#pass.shouldRotate()) {
      const { pass, usage, error } = await this.#getPassAndUsage(abortSignal);
      if (usage) {
        this.#setUsage(usage);
        if (usage.quotaExhausted) {
          this.#setPausedState();
          return false;
        }
      }

      if (error || !pass) {
        throw typeof error === "string"
          ? ERRORS.from(error)
          : ERRORS.PASS_UNAVAILABLE;
      }
      this.#pass = pass;
    }
    this.#schedulePassRotation(this.#pass);

    country = await country;
    const location = country
      ? lazy.IPProtectionServerlist.getLocation(country)
      : lazy.IPProtectionServerlist.getRecommendedLocation();
    const server = lazy.IPProtectionServerlist.selectServer(location?.city);
    if (!server) {
      throw ERRORS.SERVER_NOT_FOUND;
    }

    lazy.logConsole.debug("Server:", server?.hostname);

    this.#connection.initialize(this.#pass, server);
    this.#location = location;

    this.networkErrorObserver.start();
    this.networkErrorObserver.addIsolationKey(this.#connection.isolationKey);

    lazy.logConsole.info("Started");

    if (!!this.#connection?.active && !!this.#connection?.proxyInfo) {
      this.#activatedAt = ChromeUtils.now();
      return true;
    }

    throw ERRORS.CONNECTION_FAILED;
  }

  /**
   * Stops the proxy.
   *
   * @param {boolean} userAction
   * True if started by user action, false if system action
   */
  async stop(userAction = true) {
    if (this.#activatingPromise) {
      if (!this.#activationAbortController) {
        throw new Error(ERRORS.MISSING_ABORT);
      }
      const activating = this.#activatingPromise;
      this.#activationAbortController.abort(ERRORS.CANCELED);
      await activating.then(() => this.stop(userAction));
      return;
    }

    if (
      this.#state !== IPPProxyStates.PAUSED &&
      this.#state !== IPPProxyStates.ACTIVE &&
      this.#state !== IPPProxyStates.ERROR
    ) {
      return;
    }

    this.#stopInternal();

    lazy.logConsole.info("Stopped");

    const sessionLength = this.#activatedAt
      ? ChromeUtils.now() - this.#activatedAt
      : 0;

    Glean.ipprotection.stopped.record({
      userAction,
      duration: String(sessionLength),
    });

    this.updateState();
    if (
      userAction &&
      this.#state !== IPPProxyStates.PAUSED &&
      !this.#usage?.unlimited
    ) {
      this.refreshUsage();
    }
  }

  /**
   * Tears the connection down without announcing a state, for callers that
   * move to the next state themselves.
   */
  #stopInternal() {
    if (this.#connection) {
      this.#cancelChannelFilter();

      lazy.clearTimeout(this.#rotationTimer);
      this.#rotationTimer = 0;

      this.#rotation?.controller.abort();

      this.networkErrorObserver.stop();
    }
    this.#location = null;
    this.#errorType = null;
  }

  /**
   * Change the mode of the active connection. Only channels opened from now on
   * are affected.
   *
   * @param {import("./IPPChannelFilter.sys.mjs").IPPProxyMode} mode
   * @returns {{changed: boolean, error?: string}}
   */
  setMode(mode) {
    if (this.#state !== IPPProxyStates.ACTIVE) {
      return { changed: false, error: ERRORS.NOT_READY };
    }

    this.#connection.mode = lazy.IPPMode.from(mode);
    lazy.logConsole.debug("Switched to mode:", this.#connection.mode);

    this.dispatchEvent(
      new CustomEvent("IPPProxyManager:ModeChanged", {
        bubbles: true,
        composed: true,
        detail: {
          mode: this.#connection.mode,
        },
      })
    );

    return { changed: true };
  }

  /**
   * Switch the active proxy connection to a server in a different country.
   *
   * @param {string} country - country code
   * @returns {{switched: boolean, error?: string}}
   */
  switch(country) {
    if (this.#state !== IPPProxyStates.ACTIVE) {
      return { switched: false, error: ERRORS.NOT_READY };
    }

    const location = country
      ? lazy.IPProtectionServerlist.getLocation(country)
      : lazy.IPProtectionServerlist.getRecommendedLocation();
    const server = lazy.IPProtectionServerlist.selectServer(location?.city);

    if (!server) {
      this.#setErrorState(ERRORS.SERVER_NOT_FOUND);
      return { switched: false, error: ERRORS.SERVER_NOT_FOUND };
    }

    lazy.logConsole.debug("Switching to server:", server?.hostname);

    this.#connection.suspend();
    this.#connection.initialize(this.#pass, server);
    this.#location = location;

    this.networkErrorObserver.addIsolationKey(this.#connection.isolationKey);

    return { switched: true };
  }

  /**
   * Stop any connections and reset the pass and usage if the user has changed.
   */
  async reset() {
    this.#refreshUsageAbortController?.abort();
    this.#rotation?.controller.abort();

    this.#pass = null;
    this.#usage = null;
    if (this.#usageRefreshAbortController) {
      this.#usageRefreshAbortController.abort();
      this.#usageRefreshAbortController = null;
    }
    lazy.IPPStartupCache.storeUsageInfo(null);
    // An activation waiting for the service refuses on its own once the
    // service settles; stopping it here would record a cancellation instead.
    if (
      this.#state === IPPProxyStates.ACTIVE ||
      (this.#state === IPPProxyStates.ACTIVATING && !this.#waitingForService) ||
      this.#state === IPPProxyStates.PAUSED ||
      this.#state === IPPProxyStates.ERROR
    ) {
      await this.stop();
    }
  }

  /**
   * Move to the PAUSED state and close the connection,
   * but leave the channel filter in place if state was ACTIVE.
   *
   * Usage refresh will still be attempted at the reset time.
   */
  #setPausedState() {
    this.#rotation?.controller.abort();

    const wasActive = this.#state === IPPProxyStates.ACTIVE;
    this.#pass = null;
    lazy.clearTimeout(this.#rotationTimer);
    this.#rotationTimer = 0;

    if (wasActive) {
      this.#connection?.suspend();
    } else {
      this.#cancelChannelFilter();
    }

    Glean.ipprotection.paused.record({
      wasActive,
    });

    this.#setState(IPPProxyStates.PAUSED);
  }

  async #handleEvent(event) {
    const { state, prevState } = event.detail;
    if (state !== lazy.IPProtectionStates.READY) {
      await this.reset();
    } else if (prevState !== lazy.IPProtectionStates.READY) {
      this.refreshUsage();
    }
    this.updateState();
  }

  /**
   * Fetches a new ProxyPass.
   * Throws an error on failures.
   *
   * @param {AbortSignal} [abortSignal=null] - a signal to indicate the fetch should be aborted, will then throw an AbortError
   * @returns {Promise<{pass?: ProxyPass | null, usage?: ProxyUsage | null, error?: import("./IPPAuthProvider.sys.mjs").AuthError, status?: number}>}
   */
  async #getPassAndUsage(abortSignal = null) {
    let { status, error, pass, usage } =
      await lazy.IPProtectionService.authProvider.fetchProxyPass(abortSignal);
    lazy.logConsole.debug("ProxyPass:", {
      status,
      valid: pass?.isValid(),
      error,
    });

    // Handle quota exceeded as a special case - return null pass with usage
    if (error === AUTH_ERRORS.QUOTA_EXCEEDED) {
      lazy.logConsole.info("Quota exceeded", {
        usage: usage ? `${usage.remaining} / ${usage.max}` : "unknown",
      });
      return { pass: null, usage, error, status };
    }

    if (error) {
      return { error, status };
    }

    return { pass, usage, status };
  }

  /**
   * Attempts getting a new ProxyPass and usage info, retrying on transient errors
   * until the abort signal is triggered.
   *
   * @param {AbortSignal} abortSignal
   * @param {boolean} abortOnNetworkError
   *   When true a NETWORK_ERROR result is returned; when false (wake recovery)
   *   it is retried within the overall budget.
   * @returns {Promise<object|null>}
   *   The last retried result, if any, once aborted.
   */
  async #attemptPassRotation(abortSignal, abortOnNetworkError) {
    let delay = lazy.retryAfter;
    let lastRetried = null;
    while (!abortSignal.aborted) {
      let result;
      const attemptController = new AbortController();
      const attemptTimer = lazy.setTimeout(
        () => attemptController.abort(ERRORS.TIMEOUT),
        lazy.attemptTimeout
      );
      const attemptSignal = AbortSignal.any([
        abortSignal,
        attemptController.signal,
      ]);
      try {
        result = await this.#getPassAndUsage(attemptSignal);
      } catch (e) {
        if (abortSignal.aborted) {
          return lastRetried;
        }
        // Providers report transport failures as a NETWORK_ERROR result, so a
        // thrown error is an auth failure. Only a per-attempt timeout is retried.
        if (!attemptSignal.aborted) {
          throw e;
        }
      } finally {
        lazy.clearTimeout(attemptTimer);
      }
      const retryable =
        (result?.status >= 500 && result?.status <= 599) ||
        (result?.error === AUTH_ERRORS.NETWORK_ERROR && !abortOnNetworkError);
      if (result && !retryable) {
        return result;
      }
      lastRetried = result ?? lastRetried;
      await scheduleCallback(
        () => {
          delay = Math.min(delay * 2, lazy.maxRetryAfter);
        },
        Temporal.Now.instant().add({ milliseconds: delay }),
        abortSignal
      );
    }
    return lastRetried;
  }

  /**
   * Given a ProxyPass, sets a timer and triggers a rotation when it's about to expire.
   *
   * @param {*} pass
   */
  #schedulePassRotation(pass) {
    if (this.#rotationTimer) {
      lazy.clearTimeout(this.#rotationTimer);
      this.#rotationTimer = 0;
    }

    const now = Temporal.Now.instant();
    const rotationTimePoint = pass.rotationTimePoint;
    // Floor the delay: an already-due pass would otherwise schedule immediately
    // and, since a successful rotation reschedules, spin into a tight loop.
    let msUntilRotation = Math.max(
      now.until(rotationTimePoint).total("milliseconds"),
      lazy.minRotationInterval
    );

    lazy.logConsole.debug(
      `ProxyPass will rotate in ${now.until(rotationTimePoint).total("minutes")} minutes`
    );
    this.#rotationTimer = lazy.setTimeout(async () => {
      this.#rotationTimer = 0;
      if (!this.#connection?.active) {
        return;
      }
      if (lazy.IPPLifecycleHelper.isSuspended) {
        // Asleep/backgrounded: the wake handler will rotate once network is back.
        return;
      }
      lazy.logConsole.debug(`Starting scheduled ProxyPass rotation`);
      await this.rotateProxyPass();
    }, msUntilRotation);
  }

  /**
   * Starts a flow to get a new ProxyPass and replace the current one.
   *
   * @param {object} [options]
   * @param {boolean} [options.abortOnNetworkError=true]
   *   In-session (true): bounded by the short `timeout`, a network error is a
   *   failure. Wake recovery (false): uses the longer `wakeTimeout` and retries
   *   through network errors, only failing on a Guardian error or the budget.
   * @returns {Promise<void|ProxyPass>} - Returns a promise that resolves when the rotation is complete or failed.
   * When it's called again while a rotation is in progress, it will return the existing promise.
   */
  async rotateProxyPass({ abortOnNetworkError = true } = {}) {
    if (this.#rotation) {
      return this.#rotation.promise;
    }
    const controller = new AbortController();
    const timeoutId = lazy.setTimeout(
      () => {
        controller.abort(ERRORS.TIMEOUT);
      },
      abortOnNetworkError ? lazy.timeout : lazy.wakeTimeout
    );
    let { promise, resolve } = Promise.withResolvers();
    this.#rotation = { promise, controller };
    let resumed = false;
    using scopeGuard = new DisposableStack();
    scopeGuard.defer(() => {
      lazy.clearTimeout(timeoutId);
      if (!resumed) {
        this.#connection?.abortPendingChannels();
      }
      resolve();
      this.#rotation = null;
    });

    if (this.#connection?.active) {
      this.#connection.suspend();
    }

    let result;
    try {
      result = await this.#attemptPassRotation(
        controller.signal,
        abortOnNetworkError
      );
    } catch (e) {
      this.#setErrorState(e);
      return null;
    }
    if (controller.signal.aborted || !result) {
      if (controller.signal.reason === ERRORS.TIMEOUT) {
        // Wake recovery that never reconnected surfaces the last error it was
        // retrying, or a recoverable network error if it never got an answer,
        // rather than a generic timeout.
        this.#setErrorState(
          abortOnNetworkError
            ? ERRORS.TIMEOUT
            : (result?.error ?? AUTH_ERRORS.NETWORK_ERROR)
        );
      }
      return null;
    }

    const { pass, usage, error } = result;
    if (usage) {
      this.#setUsage(usage);
      if (usage.quotaExhausted) {
        this.#setPausedState();
        return null;
      }
    }

    if (error) {
      this.#setErrorState(error);
      return null;
    }

    if (!pass) {
      lazy.logConsole.debug("Failed to rotate token!");
      this.#setErrorState(ERRORS.MISSING_PASS);
      return null;
    }
    // Inject the new token in the current connection
    if (this.#connection?.active) {
      this.#connection.replaceAuthTokenAndResume(pass);
      this.networkErrorObserver.addIsolationKey(this.#connection.isolationKey);
      resumed = true;
    }
    lazy.logConsole.debug("Successfully rotated token!");
    this.#pass = pass;
    // The freshly rotated token supersedes any pending scheduled rotation;
    // cancel it and schedule the next one for this pass.
    this.#schedulePassRotation(pass);
    resolve(pass);
    return promise;
  }

  /**
   * Refreshes the usage info from the server.
   * Can move the state:
   *  Active -> Paused if the usage is exhausted
   *  Not-Ready -> Ready if the service becomes ready and usage is available
   *
   * Will move the state to PAUSED if no usage is available.
   *
   * @return {Promise<void>}
   */
  async refreshUsage() {
    this.#refreshUsageAbortController?.abort();
    this.#refreshUsageAbortController = new AbortController();
    const { signal } = this.#refreshUsageAbortController;
    let newUsage;
    try {
      newUsage =
        await lazy.IPProtectionService.authProvider.fetchProxyUsage(signal);
    } catch (error) {
      lazy.logConsole.error("Error refreshing usage:", error);
    } finally {
      this.#refreshUsageAbortController = null;
    }
    if (!newUsage) {
      lazy.logConsole.debug("Failed to refresh usage info!");
      return;
    }
    this.#setUsage(newUsage);
    this.updateState();
  }

  #handleProxyErrorEvent(event) {
    if (!this.#connection?.active) {
      return null;
    }
    const { isolationKey, level, httpStatus } = event.detail;
    if (isolationKey != this.#connection?.isolationKey) {
      // This error does not concern our current connection.
      // This could be due to an old request after a token refresh.
      return null;
    }

    if (httpStatus === 401 || httpStatus === 407 || httpStatus == 403) {
      if (level == "error" || this.#pass?.shouldRotate()) {
        // If this is a visible top-level error force a rotation
        return this.rotateProxyPass();
      }
    }
    // Envoy returns a 401 if the token is rejected
    // So for now as we only care about rotating tokens we can exit here.
    return null;
  }

  /**
   * Fails an active connection when the user switches to offline mode, so it
   * doesn't keep appearing connected, and reconnects a connection that failed
   * on a network error once they switch back.
   */
  #observeOfflineStatus() {
    if (Services.io.offline) {
      if (this.#state === IPPProxyStates.ACTIVE) {
        this.#setErrorState(ERRORS.NETWORK);
      }
      return;
    }
    if (
      this.#state === IPPProxyStates.ERROR &&
      this.#errorType === ERRORS.NETWORK
    ) {
      this.#start(
        false,
        lazy.PrivateBrowsingUtils.permanentPrivateBrowsing,
        lazy.IPProtectionServerlist.resolveEgressCountry(
          lazy.IPPAutoActivation.isPremium
        ),
        this.mode,
        true
      );
    }
  }

  updateState() {
    // State must remain as error until the connection is stopped.
    if (this.#state === IPPProxyStates.ERROR && this.#connection?.active) {
      this.#setState(IPPProxyStates.ERROR);
      return;
    }

    this.#errorType = null;

    if (lazy.IPProtectionService.state !== lazy.IPProtectionStates.READY) {
      if (!this.#activatingPromise) {
        this.#setState(IPPProxyStates.NOT_READY);
      }
      return;
    }

    if (this.#usage?.quotaExhausted) {
      this.#setState(IPPProxyStates.PAUSED);
      return;
    }

    // An activation in flight reports its own outcome: neither the filter nor
    // a pass outliving an earlier connection says it succeeded.
    if (this.#activatingPromise) {
      return;
    }

    // A filter with no pass behind it holds traffic; it carries no connection.
    if (this.#connection?.active && this.#pass) {
      this.#setState(IPPProxyStates.ACTIVE);
      return;
    }

    this.#setState(IPPProxyStates.READY);
  }

  /**
   * Helper to update the state after an error.
   *
   * @param {string} error - the error message that occurred.
   */
  #setErrorState(error) {
    this.#rotation?.controller.abort();
    this.#connection?.fail();

    const isString = typeof error === "string";
    // Keep the kind in a local: updateState() below clears #errorType.
    const errorType = isString ? ERRORS.from(error) : ERRORS.GENERIC;
    this.#errorType = errorType;

    if (this.#state === IPPProxyStates.ACTIVE || this.#connection?.active) {
      // If the proxy is active or holding traffic, switch to the error state.
      // Stop will need to be called to move out of the error state.
      this.#setState(IPPProxyStates.ERROR);
    } else {
      // Otherwise, update to the previous state.
      this.updateState();
    }

    lazy.logConsole.error(error);
    // A provider can report an error it never threw, which carries no stack.
    const stack = isString
      ? ""
      : stackSource(error?.stack ?? new Error().stack);
    Glean.ipprotection.error.record({
      source: stack || "ProxyManager",
      reason: errorType,
    });
  }

  /**
   * @param {import("./GuardianTypes.sys.mjs").ProxyUsage } usage
   */
  #setUsage(usage) {
    if (usage.unlimited && this.#usage?.equals(usage)) {
      return;
    }
    this.#usage = usage;

    if (!usage.unlimited) {
      const now = Temporal.Now.instant();
      const daysUntilReset = now.until(usage.reset).total("days");
      lazy.logConsole.debug("ProxyUsage:", {
        usage: `${usage.remaining} / ${usage.max}`,
        resetsIn: `${daysUntilReset.toFixed(1)} days`,
      });
      this.#scheduleUsageCheck(usage);
    }

    this.dispatchEvent(
      new CustomEvent("IPPProxyManager:UsageChanged", {
        bubbles: true,
        composed: true,
        detail: {
          usage,
        },
      })
    );
  }

  #scheduleUsageCheck(usage) {
    if (this.#usageRefreshAbortController) {
      this.#usageRefreshAbortController.abort();
      this.#usageRefreshAbortController = null;
    }
    this.#usageRefreshAbortController = new AbortController();
    scheduleCallback(
      async () => {
        await this.refreshUsage();
      },
      usage.reset,
      this.#usageRefreshAbortController.signal
    );
  }

  /**
   * @param {IPPProxyState} state
   */
  #setState(state) {
    if (state === this.#state) {
      return;
    }

    const prevState = this.#state;
    this.#state = state;

    this.dispatchEvent(
      new CustomEvent("IPPProxyManager:StateChanged", {
        bubbles: true,
        composed: true,
        detail: {
          state,
          prevState,
        },
      })
    );
  }
}

const IPPProxyManager = new IPPProxyManagerSingleton();

export { IPPProxyManager };
