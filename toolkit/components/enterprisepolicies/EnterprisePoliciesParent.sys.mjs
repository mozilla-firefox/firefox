/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AddonManager: "resource://gre/modules/AddonManager.sys.mjs",
  Policies: "resource:///modules/policies/Policies.sys.mjs",
  PolicyFailures: "resource://gre/modules/PoliciesHelpers.sys.mjs",
  PolicySchemaValidator:
    "resource://gre/modules/policies/PolicySchemaValidator.sys.mjs",
  WindowsGPOParser: "resource://gre/modules/policies/WindowsGPOParser.sys.mjs",
  macOSPoliciesParser:
    "resource://gre/modules/policies/macOSPoliciesParser.sys.mjs",
  SitePolicyUtils: "resource://gre/modules/SitePolicyUtils.sys.mjs",
});

// This is the file that will be searched for in the
// ${InstallDir}/distribution folder.
const POLICIES_FILENAME = "policies.json";

// Load browser policy per-user from /run/user/$UID/appname for
// testing only.
const PREF_PER_USER_DIR = "toolkit.policies.perUserDir";
// For easy testing, modify the helpers/sample.json file,
// and set PREF_ALTERNATE_PATH in firefox.js as:
// /your/repo/browser/components/enterprisepolicies/helpers/sample.json
const PREF_ALTERNATE_PATH = "browser.policies.alternatePath";
// For testing GPO, you can set an alternate location in testing
const PREF_ALTERNATE_GPO = "browser.policies.alternateGPO";

// For testing, we may want to set PREF_ALTERNATE_PATH to point to a file
// relative to the test root directory. In order to enable this, the string
// below may be placed at the beginning of that preference value and it will
// be replaced with the path to the test root directory.
const MAGIC_TEST_ROOT_PREFIX = "<test-root>";
const PREF_TEST_ROOT = "mochitest.testRoot";

const PREF_LOGLEVEL = "browser.policies.loglevel";

// To allow for cleaning up old policies
const PREF_POLICIES_APPLIED = "browser.policies.applied";

ChromeUtils.defineLazyGetter(lazy, "log", () => {
  let { ConsoleAPI } = ChromeUtils.importESModule(
    "resource://gre/modules/Console.sys.mjs"
  );
  return new ConsoleAPI({
    prefix: "Enterprise Policies",
    // tip: set maxLogLevel to "debug" and use log.debug() to create detailed
    // messages during development. See LOG_LEVELS in Console.sys.mjs for details.
    maxLogLevel: "error",
    maxLogLevelPref: PREF_LOGLEVEL,
  });
});

// Testing escapes in this file must key on Cu.isInAutomation.

// On Nightly in automation, ignore real system/user policies so a developer's
// local policies.json or registry entries don't leak into tests.
function ignoreLocalPoliciesInAutomation() {
  return AppConstants.NIGHTLY_BUILD && Cu.isInAutomation;
}

// We're only testing for empty objects, not
// empty strings or empty arrays.
function isEmptyObject(obj) {
  // typeof null == "object", so null has to be rejected before Object.keys().
  if (obj === null || typeof obj != "object" || Array.isArray(obj)) {
    return false;
  }
  for (let key of Object.keys(obj)) {
    if (!isEmptyObject(obj[key])) {
      return false;
    }
  }
  return true;
}

const EXTENSION_SETTINGS_ID_PATTERN = "^(?!\\*$).*$";

const EXTENSION_LIST_POLICIES = [
  "ExtensionInstallAllowlist",
  "ExtensionInstallBlocklist",
  "ExtensionInstallForcelist",
];

// Chrome's extension list policies are all subsets of ExtensionSettings, so we
// turn them into ExtensionSettings rather than implement them separately.
// Chrome parses them in this order and parses ExtensionSettings last, so a
// configured ExtensionSettings wins per property.
//
// Everything here has already been validated, and the result is applied
// without being validated again, so entries synthesized from the forcelist
// are put through the ExtensionSettings subschema to pick up its checks and
// hydration.
function mergeExtensionListPolicies(
  parsedPolicies,
  extensionSettingsSchema,
  reportError
) {
  // The subschema a configured per-extension entry is held to, keyed in
  // policies-schema.json by the pattern matching every id but "*", which
  // has its own narrower schema. Nothing here writes to "*".
  let perIdSchema =
    extensionSettingsSchema.patternProperties?.[EXTENSION_SETTINGS_ID_PATTERN];
  let settings = {};
  let update = (id, values) => {
    settings[id] = { ...settings[id], ...values };
  };
  let entries = policyName => parsedPolicies[policyName] ?? [];

  for (let id of entries("ExtensionInstallAllowlist")) {
    if (id != "*") {
      update(id, { installation_mode: "allowed" });
    }
  }
  for (let id of entries("ExtensionInstallBlocklist")) {
    update(id, { installation_mode: "blocked" });
  }
  for (let entry of entries("ExtensionInstallForcelist")) {
    // Chrome's format is "<id>;<update_url>". Firefox can install from either
    // an XPI (install_url) or an update manifest (update_url), so route the URL
    // based on what it points at. Without a URL, the extension comes from AMO.
    let separator = entry.indexOf(";");
    let id = (separator == -1 ? entry : entry.slice(0, separator)).trim();
    let url = (separator == -1 ? "" : entry.slice(separator + 1)).trim();
    if (!id || id == "*") {
      continue;
    }
    let values = { installation_mode: "force_installed" };
    if (url) {
      if (isXPI(url) && !URL.canParse(url)) {
        // Reported here rather than left to the schema, which would name
        // update_url and send the admin looking at the wrong field.
        reportError(
          "ExtensionInstallForcelist",
          `Ignoring "${entry}": "${url}" is not a valid URL.`
        );
        continue;
      }
      // install_url is an unvalidated string, so a URL only goes there
      // once it parses. Everything else goes to update_url, which the
      // schema checks.
      values[isXPI(url) ? "install_url" : "update_url"] = url;
    }
    // Held to the same subschema as a configured entry, so update_url gets
    // the schema's checks and hydration instead of a looser second copy of
    // them here. A bad entry is dropped rather than falling back to AMO,
    // which would install whatever is published under this ID.
    let { valid, parsedValue, error } = lazy.PolicySchemaValidator.validate(
      values,
      perIdSchema,
      {
        allowAdditionalProperties: true,
        policyName: "ExtensionInstallForcelist",
      }
    );
    if (!valid) {
      reportError(
        "ExtensionInstallForcelist",
        `Ignoring "${entry}": ${error.message}`
      );
      continue;
    }
    update(id, parsedValue);
  }

  for (let [id, values] of Object.entries(
    parsedPolicies.ExtensionSettings ?? {}
  )) {
    // install_url and update_url both name where the extension comes
    // from, and install_url is consulted first, so a configured entry
    // naming either one replaces both.
    if (settings[id] && (values.install_url || values.update_url)) {
      delete settings[id].install_url;
      delete settings[id].update_url;
    }
    update(id, values);
  }
  return settings;
}

function isXPI(url) {
  return (URL.parse(url)?.pathname ?? url).toLowerCase().endsWith(".xpi");
}

export function EnterprisePoliciesManager() {
  // Promises of the async policy callbacks run so far.
  this._pendingCallbacks = [];
  Services.obs.addObserver(this, "profile-after-change", true);
  Services.obs.addObserver(this, "final-ui-startup", true);
  Services.obs.addObserver(this, "sessionstore-windows-restored", true);
  Services.obs.addObserver(this, "EnterprisePolicies:Restart", true);
  Services.obs.addObserver(this, "distribution-customization-complete", true);
}

EnterprisePoliciesManager.prototype = {
  QueryInterface: ChromeUtils.generateQI([
    "nsIObserver",
    "nsISupportsWeakReference",
    "nsIEnterprisePolicies",
  ]),

  _initialize() {
    let previouslyApplied = Services.prefs.getBoolPref(
      PREF_POLICIES_APPLIED,
      false
    );

    if (previouslyApplied) {
      if ("_cleanup" in lazy.Policies) {
        let policyImpl = lazy.Policies._cleanup;

        for (let timing of Object.keys(this._callbacks)) {
          let policyCallback = policyImpl[timing];
          if (policyCallback) {
            this._schedulePolicyCallback(
              timing,
              null,
              policyCallback.bind(
                policyImpl,
                this /* the EnterprisePoliciesManager */
              )
            );
          }
        }
      }
      Services.prefs.clearUserPref(PREF_POLICIES_APPLIED);
    }

    let provider = this._buildProvider();

    if (provider.failed) {
      if (previouslyApplied) {
        this._runMissingPolicyCallbacks();
      }
      this.status = Ci.nsIEnterprisePolicies.FAILED;
      return;
    }

    if (!provider.hasPolicies) {
      if (previouslyApplied) {
        this._runMissingPolicyCallbacks();
      }
      this.status = Ci.nsIEnterprisePolicies.INACTIVE;
      return;
    }

    // Because security.enterprise_roots.enabled is true by default, we can
    // ignore attempts by Antivirus to try to set it via policy.
    // We have to explicitly check for true or 1 because this happens before
    // policy is parsed against the schema, so the value could be coming
    // from the registry.
    if (
      Object.keys(provider.policies).length === 1 &&
      provider.policies.Certificates &&
      Object.keys(provider.policies.Certificates).length === 1 &&
      (provider.policies.Certificates.ImportEnterpriseRoots === true ||
        provider.policies.Certificates.ImportEnterpriseRoots === 1)
    ) {
      this.status = Ci.nsIEnterprisePolicies.INACTIVE;
      return;
    }

    this.status = Ci.nsIEnterprisePolicies.ACTIVE;

    // Make Web Serial support be opt-in for enterprise policies.
    Services.prefs
      .getDefaultBranch("")
      .setBoolPref("dom.webserial.enabled", false);

    this._parsedPolicies = {};
    this._activatePolicies(provider.policies, previouslyApplied);

    Services.prefs.setBoolPref(PREF_POLICIES_APPLIED, true);
  },

  _reportEnterpriseTelemetry() {
    Glean.policies.count.set(Object.keys(this._parsedPolicies || {}).length);
    Glean.policies.isEnterprise.set(this.isEnterprise);
  },

  /**
   * Build the policies provider. Every available source (JSON, platform)
   * is added to a single CombinedProvider, in increasing order of precedence.
   *
   * @returns {CombinedProvider} the combined policies provider
   */
  _buildProvider() {
    const provider = new CombinedProvider();

    // Providers are added from lowest to highest precedence; each one takes
    // precedence over those added before it when top-level policies conflict.
    lazy.log.debug("Adding JSON provider.");
    provider.push(new JSONPoliciesProvider());

    if (AppConstants.MOZ_SYSTEM_POLICIES) {
      if (AppConstants.platform == "win") {
        lazy.log.debug("Adding Windows GPO platform provider.");
        provider.push(new WindowsGPOPoliciesProvider());
      } else if (AppConstants.platform == "macosx") {
        lazy.log.debug("Adding macOS platform provider.");
        provider.push(new macOSPoliciesProvider());
      }
    }

    provider.mergePolicies();
    return provider;
  },

  _activatePolicies(unparsedPolicies, previouslyApplied) {
    let { schema } = ChromeUtils.importESModule(
      "resource:///modules/policies/schema.sys.mjs"
    );

    // ExtensionSettings is what actually applies the extension list policies,
    // so hold its callbacks back until the merged value is ready.
    let mergeExtensionLists = EXTENSION_LIST_POLICIES.some(
      policyName => policyName in unparsedPolicies
    );

    for (let policyName of Object.keys(unparsedPolicies)) {
      let policySchema = schema.properties[policyName];
      let policyParameters = unparsedPolicies[policyName];

      if (!policySchema) {
        this._reportPolicyError(policyName, `Unknown policy: ${policyName}`);
        continue;
      }

      let policyImpl = lazy.Policies[policyName];

      // A few policies still accept an old syntax that the schema can't
      // describe. Convert it before we validate.
      if (policyImpl?.migrateLegacySyntax) {
        policyParameters = policyImpl.migrateLegacySyntax(policyParameters);
      }

      let {
        valid: parametersAreValid,
        parsedValue: parsedParameters,
        error: validationError,
      } = lazy.PolicySchemaValidator.validate(policyParameters, policySchema, {
        allowAdditionalProperties: true,
        policyName,
      });

      if (!parametersAreValid) {
        this._reportPolicyError(
          policyName,
          `Invalid parameters specified for ${policyName}: ${validationError.message}`
        );
        continue;
      }

      if (!policyImpl) {
        // This means there is an entry in the schema, but no implementaton.
        // We only do this when we deprecate policies.
        lazy.log.info(`${policyName} has been deprecated.`);
        continue;
      }

      if (policyImpl.validate && !policyImpl.validate(parsedParameters)) {
        this._reportPolicyError(
          policyName,
          `Parameters for ${policyName} did not validate successfully.`
        );
        continue;
      }

      this._parsedPolicies[policyName] = parsedParameters;
      lazy.PolicyFailures.clear(policyName);

      if (mergeExtensionLists && policyName == "ExtensionSettings") {
        continue;
      }

      this._schedulePolicy(policyName, policyImpl, parsedParameters);
    }

    // Applied but deliberately not recorded in _parsedPolicies, so
    // about:policies keeps showing only what was configured.
    let extensionSettingsImpl = lazy.Policies.ExtensionSettings;
    if (mergeExtensionLists && extensionSettingsImpl) {
      let settings = mergeExtensionListPolicies(
        this._parsedPolicies,
        schema.properties.ExtensionSettings,
        (name, message) => this._reportPolicyError(name, message)
      );
      // Nothing survived validation, so leave ExtensionSettings unapplied.
      if (Object.keys(settings).length) {
        this._schedulePolicy(
          "ExtensionSettings",
          extensionSettingsImpl,
          settings
        );
      }
    }

    if (previouslyApplied) {
      this._runMissingPolicyCallbacks(unparsedPolicies);
    }
  },

  _runMissingPolicyCallbacks(presentPolicies = {}) {
    for (let policyName of Object.keys(lazy.Policies)) {
      let policyImpl = lazy.Policies[policyName];
      if (!policyImpl.onMissing || policyName in presentPolicies) {
        continue;
      }
      let params = policyImpl.onMissing();
      for (let timing of Object.keys(this._callbacks)) {
        let policyCallback = policyImpl[timing];
        if (policyCallback) {
          this._schedulePolicyCallback(
            timing,
            policyName,
            policyCallback.bind(policyImpl, this, params)
          );
        }
      }
    }
  },

  _callbacks: {
    // The earliest that a policy callback can run. This will
    // happen right after the Policy Engine itself has started,
    // and before the Add-ons Manager has started.
    onBeforeAddons: [],

    // This happens after all the initialization related to
    // the profile has finished (prefs, places database, etc.).
    onProfileAfterChange: [],

    // Just before the first browser window gets created.
    onBeforeUIStartup: [],

    // Called after all windows from the last session have been
    // restored (or the default window and homepage tab, if the
    // session is not being restored).
    // The content of the tabs themselves have not necessarily
    // finished loading.
    onAllWindowsRestored: [],
  },

  // Schedules every timing callback a policy implements.
  _schedulePolicy(policyName, policyImpl, parameters) {
    for (let timing of Object.keys(this._callbacks)) {
      let policyCallback = policyImpl[timing];
      if (policyCallback) {
        this._schedulePolicyCallback(
          timing,
          policyName,
          policyCallback.bind(
            policyImpl,
            this /* the EnterprisePoliciesManager */,
            parameters
          )
        );
      }
    }
  },

  _schedulePolicyCallback(timing, policyName, callback) {
    this._callbacks[timing].push({ policyName, callback });
  },

  _runPoliciesCallbacks(timing) {
    let callbacks = this._callbacks[timing];
    while (callbacks.length) {
      let { policyName, callback } = callbacks.shift();
      try {
        const result = callback();
        // An async callback rejects long after it returned, so its failure
        // can only be recorded when it happens.
        if (typeof result?.then == "function") {
          this._pendingCallbacks.push(
            result.then(null, ex =>
              this._reportCallbackFailure(policyName, timing, ex)
            )
          );
        }
      } catch (ex) {
        this._reportCallbackFailure(policyName, timing, ex);
      }
    }
  },

  _reportPolicyError(policyName, message) {
    lazy.log.error(message);
    lazy.PolicyFailures.report(policyName, message);
  },

  _reportCallbackFailure(policyName, timing, ex) {
    const message = policyName
      ? `Error running ${timing} callback for policy ${policyName}: ${ex}`
      : `Error running ${timing} callback: ${ex}`;
    lazy.log.error(message, ex);
    if (policyName) {
      lazy.PolicyFailures.report(policyName, message);
    }
  },

  async _restart() {
    DisallowedFeatures = {};
    SitePolicies = [];

    Services.ppmm.sharedData.delete("EnterprisePolicies:Status");
    Services.ppmm.sharedData.delete("EnterprisePolicies:DisallowedFeatures");
    Services.ppmm.sharedData.delete("EnterprisePolicies:SitePolicies");

    this._status = Ci.nsIEnterprisePolicies.UNINITIALIZED;
    this._parsedPolicies = undefined;
    lazy.PolicyFailures.clearAll();
    for (let timing of Object.keys(this._callbacks)) {
      this._callbacks[timing] = [];
    }
    this._pendingCallbacks = [];

    // Simulate the startup process. This step-by-step is a bit ugly but it
    // tries to emulate the same behavior as of a normal startup.
    let notifyTopicOnIdle = topic =>
      new Promise(resolve => {
        ChromeUtils.idleDispatch(() => {
          this.observe(null, topic, "");
          resolve();
        });
      });
    await notifyTopicOnIdle("policies-startup");
    await notifyTopicOnIdle("profile-after-change");
    await notifyTopicOnIdle("final-ui-startup");
    await notifyTopicOnIdle("sessionstore-windows-restored");
    await Promise.all(this._pendingCallbacks);
    await notifyTopicOnIdle("distribution-customization-complete");
  },

  // nsIObserver implementation
  observe: function BG_observe(subject, topic) {
    switch (topic) {
      case "policies-startup":
        // Before the first set of policy callbacks runs, we must
        // initialize the service.
        this._initialize();

        this._runPoliciesCallbacks("onBeforeAddons");
        break;

      case "profile-after-change":
        this._runPoliciesCallbacks("onProfileAfterChange");
        break;

      case "final-ui-startup":
        this._runPoliciesCallbacks("onBeforeUIStartup");
        break;

      case "sessionstore-windows-restored":
        this._runPoliciesCallbacks("onAllWindowsRestored");
        break;

      case "EnterprisePolicies:Restart":
        this._restart().then(null, console.error);
        break;

      case "distribution-customization-complete":
        this._reportEnterpriseTelemetry();

        // Notify the test observer when the last message
        // is received.
        Services.obs.notifyObservers(
          null,
          "EnterprisePolicies:AllPoliciesApplied"
        );

        break;
    }
  },

  disallowFeature(feature, neededOnContentProcess = false) {
    DisallowedFeatures[feature] = neededOnContentProcess;

    // NOTE: For optimization purposes, only features marked as needed
    // on content process will be passed onto the child processes.
    if (neededOnContentProcess) {
      Services.ppmm.sharedData.set(
        "EnterprisePolicies:DisallowedFeatures",
        new Set(
          Object.keys(DisallowedFeatures).filter(key => DisallowedFeatures[key])
        )
      );
    }
  },

  updateSitePolicies(policies) {
    SitePolicies = policies;

    let clonable = policies.map(policy => ({
      match: policy.match.patterns.map(p => p.pattern),
      exceptions: policy.exceptions.patterns.map(p => p.pattern),
      features: policy.features,
    }));

    Services.ppmm.sharedData.set("EnterprisePolicies:SitePolicies", clonable);
  },

  // ------------------------------
  // public nsIEnterprisePolicies members
  // ------------------------------

  _status: Ci.nsIEnterprisePolicies.UNINITIALIZED,

  set status(val) {
    this._status = val;
    if (val != Ci.nsIEnterprisePolicies.INACTIVE) {
      Services.ppmm.sharedData.set("EnterprisePolicies:Status", val);
    }
  },

  get status() {
    return this._status;
  },

  isAllowed(feature) {
    return !(feature in DisallowedFeatures);
  },

  isAllowedForURI(feature, uri) {
    return lazy.SitePolicyUtils.isAllowedForURI(
      this,
      SitePolicies,
      feature,
      uri
    );
  },

  getContainerForURI(uri) {
    let normalized = lazy.SitePolicyUtils.normalizeURI(uri);

    for (let policies of SitePolicies) {
      if (
        lazy.SitePolicyUtils.matchesURI(policies.exceptions, normalized) ||
        !lazy.SitePolicyUtils.matchesURI(policies.match, normalized)
      ) {
        continue;
      }

      if ("container" in policies.features) {
        return policies.features.container;
      }
    }
    return 0;
  },

  getActivePolicies() {
    return this._parsedPolicies;
  },

  setSupportMenu(supportMenu) {
    SupportMenu = supportMenu;
  },

  getSupportMenu() {
    return SupportMenu;
  },

  setExtensionPolicies(extensionPolicies) {
    ExtensionPolicies = extensionPolicies;
  },

  getExtensionPolicy(extensionID) {
    if (ExtensionPolicies && extensionID in ExtensionPolicies) {
      return ExtensionPolicies[extensionID];
    }
    return null;
  },

  setExtensionSettings(extensionSettings) {
    // Filter blocked_permissions entries to the same shape Chrome's policy
    // schema enforces:
    //   "items": { "pattern": "^[a-z][a-zA-Z0-9._]*$", "type": "string" }
    // This excludes:
    //   - "internal:"-prefixed permissions (reserved, must not be controlled
    //     via enterprise policy)
    //   - match patterns and "<all_urls>" (host permissions are out of scope
    //     for blocked_permissions; in Firefox, "<all_urls>" is stored under
    //     the ExtensionPermissions "permissions" key so an unfiltered entry
    //     would erroneously affect host permission semantics)
    // Copies the input rather than mutating the caller's object.
    // toolkit/components/extensions/test/xpcshell/test_ext_permissions.js
    // asserts every API permission name matches this regex.
    // allowed_permissions needs no filtering: it only ever subtracts from the
    // already-filtered blocked_permissions, so an out-of-shape entry can never
    // match and has no effect.
    const VALID_PERM = /^[a-z][a-zA-Z0-9._]*$/;
    const sanitized = {};
    for (const [key, entry] of Object.entries(extensionSettings)) {
      if (Array.isArray(entry?.blocked_permissions)) {
        sanitized[key] = {
          ...entry,
          blocked_permissions: entry.blocked_permissions.filter(perm =>
            VALID_PERM.test(perm)
          ),
        };
      } else {
        sanitized[key] = entry;
      }
    }
    ExtensionSettings = sanitized;
    if (
      "*" in extensionSettings &&
      "install_sources" in extensionSettings["*"]
    ) {
      InstallSources = new MatchPatternSet(
        extensionSettings["*"].install_sources
      );
    }
  },

  getExtensionSettings(extensionID) {
    if (!ExtensionSettings) {
      return null;
    }
    const perIdEntry =
      extensionID in ExtensionSettings ? ExtensionSettings[extensionID] : null;
    let settings = perIdEntry ?? ExtensionSettings["*"];
    if (!settings) {
      return null;
    }
    if (
      perIdEntry &&
      settings.installation_mode === "force_installed" &&
      !("updates_disabled" in settings)
    ) {
      settings = { ...settings, updates_disabled: false };
    }
    // Resolve the effective blocked_permissions. Per-id replaces "*";
    // per-id allowed_permissions unblocks its own; "*"-level is inert.
    let blocked = settings.blocked_permissions ?? [];
    if (perIdEntry && Array.isArray(perIdEntry.allowed_permissions)) {
      const allowedSet = new Set(perIdEntry.allowed_permissions);
      blocked = blocked.filter(perm => !allowedSet.has(perm));
    }
    return { ...settings, blocked_permissions: blocked };
  },

  isAddonRequiredByPolicy(addonID) {
    const policySettings = this.getExtensionSettings(addonID);
    const legacyLockedSettings =
      this.getActivePolicies()?.Extensions?.Locked ?? [];
    return (
      ["force_installed", "normal_installed"].includes(
        policySettings?.installation_mode
      ) || legacyLockedSettings.includes(addonID)
    );
  },

  /**
   * @param {object} addon
   * @param {string} addon.id
   * @param {string} addon.type
   * @param {string[]} [addon.permissions]
   *   Required permissions; omit when unavailable (treated as none).
   * @param {number} [addon.signedState]
   *   A system-signed add-on can only be prevented from installing by its own
   *   per-id entry, not the "*" defaults.
   * @returns {boolean} Whether policy permits installing the add-on.
   */
  mayInstallAddon({ id, type, permissions = [], signedState }) {
    // See https://dev.chromium.org/administrators/policy-list-3/extension-settings-full
    if (!ExtensionSettings) {
      return true;
    }
    if (
      signedState === lazy.AddonManager.SIGNEDSTATE_SYSTEM &&
      !(id in ExtensionSettings)
    ) {
      return true;
    }
    // blocked_permissions takes precedence over installation_mode; the
    // effective list (which accounts for allowed_permissions) is resolved by
    // getExtensionSettings. Optional permissions are gated at
    // permissions.request time instead.
    let blockedPerms = this.getExtensionSettings(id)?.blocked_permissions ?? [];
    if (blockedPerms.some(perm => permissions.includes(perm))) {
      return false;
    }
    // Match Chrome: any per-id ExtensionSettings entry (even empty) shadows
    // the "*" defaults entirely.
    if (id in ExtensionSettings) {
      if (ExtensionSettings[id].installation_mode === "blocked") {
        return false;
      }
      return true;
    }
    if ("*" in ExtensionSettings) {
      if (
        ExtensionSettings["*"].installation_mode &&
        ExtensionSettings["*"].installation_mode == "blocked"
      ) {
        return false;
      }
      if ("allowed_types" in ExtensionSettings["*"]) {
        return ExtensionSettings["*"].allowed_types.includes(type);
      }
    }
    return true;
  },

  allowedInstallSource(uri) {
    return InstallSources ? InstallSources.matches(uri) : true;
  },

  isExemptExecutableExtension(url, extension) {
    let urlObject = URL.parse(url);
    if (!urlObject) {
      return false;
    }
    let { hostname } = urlObject;
    let exemptArray =
      this.getActivePolicies()
        ?.ExemptDomainFileTypePairsFromFileTypeDownloadWarnings;
    if (!hostname || !extension || !exemptArray) {
      return false;
    }
    extension = extension.toLowerCase();
    let domains = exemptArray
      .filter(item => item.file_extension.toLowerCase() == extension)
      .map(item => item.domains)
      .flat();
    for (let domain of domains) {
      if (Services.eTLD.hasRootDomain(hostname, domain)) {
        return true;
      }
    }
    return false;
  },

  get isEnterprise() {
    let excludedDistributionIDs = [
      "mozilla-mac-eol-esr115",
      "mozilla-win-eol-esr115",
    ];
    let distroId = Services.prefs
      .getDefaultBranch(null)
      .getCharPref("distribution.id", "");

    let policiesLength = Object.keys(this._parsedPolicies || {}).length;

    let isEnterprise =
      // As we migrate folks to ESR for other reasons (deprecating an OS),
      // we need to add checks here for distribution IDs.
      (AppConstants.IS_ESR && !excludedDistributionIDs.includes(distroId)) ||
      // If there are policies then its enterprise.
      policiesLength > 0;

    return isEnterprise;
  },
};

let DisallowedFeatures = {};
let SitePolicies = [];
let SupportMenu = null;
let ExtensionPolicies = null;
let ExtensionSettings = null;
let InstallSources = null;

/**
 * Basic policies provider
 */
class PoliciesProvider {
  constructor() {
    this._policies = null;
    this._failed = false;
  }

  get policies() {
    return this._policies;
  }

  get hasPolicies() {
    return this._policies !== null && !isEmptyObject(this._policies);
  }

  get failed() {
    return this._failed;
  }

  /**
   * Policies from sources a standard user can write. They rank below the
   * policies of every provider.
   */
  get userPolicies() {
    return null;
  }
}

/*
 * JSON PROVIDER OF POLICIES
 *
 * This is a platform-agnostic provider which looks for
 * policies specified through a policies.json file stored
 * in the installation's distribution folder.
 */

class JSONPoliciesProvider extends PoliciesProvider {
  constructor() {
    super();
    this._readData();
  }

  _getLocalConfigurationFile() {
    if (ignoreLocalPoliciesInAutomation()) {
      return null;
    }

    if (AppConstants.platform == "linux" && AppConstants.MOZ_SYSTEM_POLICIES) {
      let systemConfigFile = Services.dirsvc.get("SysConfD", Ci.nsIFile);
      systemConfigFile.append("policies");
      systemConfigFile.append(POLICIES_FILENAME);
      if (systemConfigFile.exists()) {
        return systemConfigFile;
      }
    }

    try {
      let configFile;
      let perUserPath =
        Cu.isInAutomation &&
        Services.prefs.getBoolPref(PREF_PER_USER_DIR, false);
      if (perUserPath) {
        configFile = Services.dirsvc.get("XREUserRunTimeDir", Ci.nsIFile);
      } else {
        configFile = Services.dirsvc.get("XREAppDist", Ci.nsIFile);
      }
      configFile.append(POLICIES_FILENAME);
      return configFile;
    } catch (ex) {
      // Getting the correct directory will fail in xpcshell tests. This should
      // be handled the same way as if the configFile simply does not exist.
      return null;
    }
  }

  _getConfigurationFile() {
    let configFile = this._getLocalConfigurationFile();

    let alternatePath = Services.prefs.getStringPref(PREF_ALTERNATE_PATH, "");

    // Check if we are in automation *before* we use the synchronous
    // nsIFile.exists() function or allow the config file to be overriden
    // An alternate policy path can also be used in Nightly builds (for
    // testing purposes), but the Background Update Agent will be unable to
    // detect the alternate policy file so the DisableAppUpdate policy may not
    // work as expected.
    if (
      alternatePath &&
      (Cu.isInAutomation || AppConstants.NIGHTLY_BUILD) &&
      (!configFile || !configFile.exists())
    ) {
      if (alternatePath.startsWith(MAGIC_TEST_ROOT_PREFIX)) {
        // Intentionally not using a default value on this pref lookup. If no
        // test root is set, we are not currently testing and this function
        // should throw rather than returning something.
        let testRoot = Services.prefs.getStringPref(PREF_TEST_ROOT);
        let relativePath = alternatePath.substring(
          MAGIC_TEST_ROOT_PREFIX.length
        );
        if (AppConstants.platform == "win") {
          relativePath = relativePath.replace(/\//g, "\\");
        }
        alternatePath = testRoot + relativePath;
      }

      configFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      configFile.initWithPath(alternatePath);
    }

    return configFile;
  }

  _readData() {
    let configFile = this._getConfigurationFile();
    if (!configFile) {
      // Do nothing, _policies will remain null
      return;
    }
    try {
      let data = Cu.readUTF8File(configFile);
      if (data) {
        lazy.log.debug(`policies.json path = ${configFile.path}`);
        lazy.log.debug(`policies.json content = ${data}`);
        this._policies = JSON.parse(data).policies;

        if (!this._policies) {
          lazy.log.error("Policies file doesn't contain a 'policies' object");
          this._policies = null;
          this._failed = true;
        }
      }
    } catch (ex) {
      if (
        ex instanceof Components.Exception &&
        ex.result == Cr.NS_ERROR_FILE_NOT_FOUND
      ) {
        // Do nothing, _policies will remain null
      } else if (ex instanceof SyntaxError) {
        lazy.log.error(`Error parsing JSON file: ${ex}`);
        this._failed = true;
      } else {
        lazy.log.error(`Error reading JSON file: ${ex}`);
        this._failed = true;
      }
    }
  }
}

class WindowsGPOPoliciesProvider extends PoliciesProvider {
  constructor() {
    super();

    let wrk = Cc["@mozilla.org/windows-registry-key;1"].createInstance(
      Ci.nsIWindowsRegKey
    );

    // Machine policies override user policies, so we read
    // user policies first and then replace them if necessary.
    this._readData(wrk, wrk.ROOT_KEY_CURRENT_USER);
    // We don't access machine policies in testing
    if (!Cu.isInAutomation) {
      this._readData(wrk, wrk.ROOT_KEY_LOCAL_MACHINE);
    }
  }

  _readData(wrk, root) {
    try {
      let regLocation = "SOFTWARE\\Policies";
      if (Cu.isInAutomation) {
        let altLocation = Services.prefs.getStringPref(PREF_ALTERNATE_GPO, "");
        if (altLocation) {
          regLocation = altLocation;
        } else if (ignoreLocalPoliciesInAutomation()) {
          return;
        }
      }
      let hive =
        root == wrk.ROOT_KEY_CURRENT_USER
          ? "HKEY_CURRENT_USER"
          : "HKEY_LOCAL_MACHINE";
      let read = () => {
        wrk.open(root, regLocation, wrk.ACCESS_READ);
        if (wrk.hasChild("Mozilla\\" + Services.appinfo.name)) {
          lazy.log.debug(`root = ${hive}`);
          this._policies = lazy.WindowsGPOParser.readPolicies(
            wrk,
            this._policies
          );
        }
        wrk.close();
      };
      // Domain Group Policy can rewrite these keys at any time. Hold its lock
      // while reading so we don't see a partially applied set of policies. A
      // test location isn't managed by Group Policy.
      if (
        regLocation == "SOFTWARE\\Policies" &&
        ChromeUtils.isWindowsDomainMember()
      ) {
        if (!ChromeUtils.runInCriticalPolicySection(root, read)) {
          lazy.log.error(
            `Reading ${hive} Group Policy without its critical section`
          );
          read();
        }
      } else {
        read();
      }
    } catch (e) {
      lazy.log.error("Unable to access registry - ", e);
    }
  }
}

class macOSPoliciesProvider extends PoliciesProvider {
  /**
   * @param {object} [options]
   * @param {boolean} [options.allowUserPolicies] whether policies from the
   *        user's preferences and user-scope profiles may be used.
   */
  constructor({ allowUserPolicies = true } = {}) {
    super();
    this._userPolicies = null;
    if (ignoreLocalPoliciesInAutomation()) {
      return;
    }
    let prefReader = Cc["@mozilla.org/mac-preferences-reader;1"].createInstance(
      Ci.nsIMacPreferencesReader
    );
    if (!prefReader.policiesEnabled()) {
      return;
    }
    let result = lazy.macOSPoliciesParser.readPolicies(prefReader, {
      allowUserPolicies,
    });
    this._policies = result?.policies ?? null;
    this._userPolicies = result?.userPolicies ?? null;
  }

  get userPolicies() {
    return this._userPolicies;
  }
}

export class CombinedProvider extends PoliciesProvider {
  constructor() {
    super();
    this._providers = [];
  }

  /**
   * Add a provider. It takes precedence over any previously added providers
   * when merging conflicting top-level policies.
   *
   * @param {PoliciesProvider} provider provider to add
   */
  push(provider) {
    this._providers.push(provider);
  }

  mergePolicies() {
    // Combine the top-level policies of every provider, with providers added
    // later taking precedence over those added earlier. User policies rank
    // below all of them and are dropped when DisableMacOSUserPolicies is set.
    let policies = Object.assign({}, ...this._providers.map(p => p.policies));
    const userPolicies = Object.assign(
      {},
      ...this._providers.map(p => p.userPolicies)
    );
    // Drop the user entries an admin also sets, so every admin policy comes
    // after the user-only ones and its callbacks run last.
    let userOnly = Object.fromEntries(
      Object.entries(userPolicies).filter(([name]) => !(name in policies))
    );
    if (this._disablesUserPolicies(policies)) {
      let ignored = Object.keys(userOnly);
      if (ignored.length) {
        lazy.log.warn(`Ignoring user policies: ${ignored.join(", ")}`);
      }
      userOnly = {};
    }
    this._policies = { ...userOnly, ...policies };
  }

  _disablesUserPolicies(policies) {
    if (!("DisableMacOSUserPolicies" in policies)) {
      return false;
    }
    let { schema } = ChromeUtils.importESModule(
      "resource:///modules/policies/schema.sys.mjs"
    );
    let { valid, parsedValue } = lazy.PolicySchemaValidator.validate(
      policies.DisableMacOSUserPolicies,
      schema.properties.DisableMacOSUserPolicies
    );
    return valid && parsedValue === true;
  }

  get failed() {
    // A failed provider only fails the engine if it left us without any
    // policies to apply. If any provider supplied policies we proceed
    // and ignore the failed source.
    return this._providers.some(p => p.failed) && !this.hasPolicies;
  }
}
