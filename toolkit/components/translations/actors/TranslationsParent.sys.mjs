/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The pivot language is used to pivot between two different language translations
 * when there is not a model available to translate directly between the two. In this
 * case "en" is common between the various supported models.
 *
 * For instance given the following two models:
 *   "fr" -> "en"
 *   "en" -> "it"
 *
 * You can accomplish:
 *   "fr" -> "it"
 *
 * By doing:
 *   "fr" -> "en" -> "it"
 */
const PIVOT_LANGUAGE = "en";

const RETIRED_COLLECTION_NAMES = {
  languageModels: [
    "translations-models", // V1, deprecated in Firefox 145
  ],
  bergamotWasm: [
    "translations-wasm", // V1, deprecated in Firefox 145
  ],
};

const TRANSLATIONS_PERMISSION = "translations";

const ACCEPT_LANGUAGES_PREF = "intl.accept_languages";
const ALWAYS_TRANSLATE_LANGS_PREF =
  "browser.translations.alwaysTranslateLanguages";
const NEVER_TRANSLATE_LANGS_PREF =
  "browser.translations.neverTranslateLanguages";
const MOST_RECENT_TARGET_LANGS_PREF =
  "browser.translations.mostRecentTargetLanguages";
const TOPIC_NS_PREF_CHANGED = "nsPref:changed";
const TOPIC_TRANSLATIONS_PREF_CHANGED = "translations:pref-changed";
const TOPIC_TRANSLATIONS_ENABLED_STATE_CHANGED =
  "translations:enabled-state-changed";
const TOPIC_MAYBE_UPDATE_USER_LANG_TAG =
  "translations:maybe-update-user-lang-tag";
const TOPIC_APP_LOCALES_CHANGED = "intl:app-locales-changed";
const USE_LEXICAL_SHORTLIST_PREF = "browser.translations.useLexicalShortlist";

/**
 * The companion's initial share of the Split View content width.
 *
 * @type {number}
 */
const ABOUT_TRANSLATIONS_SPLIT_VIEW_WIDTH_PERCENT = 33;

/**
 * The decision table for Translations offer behavior after resolving the HTML lang
 * attribute and the identified page language.
 *
 * The table below expands the resulting outcomes.
 * Keep this in sync with browser_translations_full_page_language_id_behavior.js.
 *
 * Status values:
 * - SUPPORTED:
 *     The candidate maps to a source language that Translations can use.
 *
 * - UNSUPPORTED:
 *     The candidate does not map to a supported source language.
 *
 * - USER:
 *     The candidate matches a user's web-content language. This may help us determine
 *     which language tag we want to use if there is a discrepancy between the HTML
 *     language tag and the language tag that was identified from the page's sample text.
 *
 * - NONE:
 *     There is no usable HTML language candidate.
 *
 * Actions:
 * - ALLOW:
 *     Either show the Translations panel, or auto-translate if the user's settings say to.
 *
 * - BUTTON:
 *     Show only the translations button in the URL bar.
 *     This is used when we have a signal that the page may be translatable, but not enough
 *     confidence in the chosen source language to justify taking an automatic action.
 *
 * - HIDE:
 *     Hide the translations button.
 *
 * Source values:
 *
 * - HTML:
 *     Use the HTML lang tag as the source language.
 *
 * - IDENTIFIED:
 *     Use the language identified from the sample text as the source language.
 *
 * - -:
 *     All values produce the same outcome.
 *
 * ID Agrees values:
 * - TRUE:
 *     The HTML and identified candidates match after language-tag normalization.
 *
 * - FALSE:
 *     The HTML and identified candidates do not match after language-tag normalization.
 *
 * - -:
 *     All values produce the same outcome.
 *
 * Confidence values:
 * - HIGH:
 *     The extracted text sample was long enough to trust the language identification.
 *
 * - LOW:
 *     The extracted text sample was too short to fully trust the language identification.
 *
 * - -:
 *     All values produce the same outcome.
 *
 * ┌─────┬─────────────┬─────────────┬───────────┬────────────┬────────┬────────────┐
 * │ #   │ HTML Status │ ID Status   │ ID Agrees │ Confidence │ Action │ Source     │
 * ├─────┼─────────────┼─────────────┼───────────┼────────────┼────────┼────────────┤
 * │ 01  │ SUPPORTED   │ SUPPORTED   │ TRUE      │ -          │ ALLOW  │ HTML       │
 * │ 02  │ USER        │ USER        │ TRUE      │ -          │ HIDE   │ -          │
 * │ 03  │ UNSUPPORTED │ UNSUPPORTED │ TRUE      │ -          │ HIDE   │ -          │
 * │ 04  │ SUPPORTED   │ SUPPORTED   │ FALSE     │ HIGH       │ ALLOW  │ IDENTIFIED │
 * │ 05  │ USER        │ SUPPORTED   │ FALSE     │ HIGH       │ ALLOW  │ IDENTIFIED │
 * │ 06  │ USER        │ UNSUPPORTED │ FALSE     │ HIGH       │ HIDE   │ IDENTIFIED │
 * │ 07  │ SUPPORTED   │ USER        │ FALSE     │ HIGH       │ ALLOW  │ HTML       │
 * │ 08  │ UNSUPPORTED │ USER        │ FALSE     │ HIGH       │ HIDE   │ IDENTIFIED │
 * │ 09  │ USER        │ USER        │ FALSE     │ HIGH       │ HIDE   │ IDENTIFIED │
 * │ 10  │ SUPPORTED   │ UNSUPPORTED │ FALSE     │ HIGH       │ BUTTON │ HTML       │
 * │ 11  │ UNSUPPORTED │ SUPPORTED   │ FALSE     │ HIGH       │ ALLOW  │ IDENTIFIED │
 * │ 12  │ UNSUPPORTED │ UNSUPPORTED │ FALSE     │ HIGH       │ HIDE   │ IDENTIFIED │
 * │ 13  │ SUPPORTED   │ -           │ FALSE     │ LOW        │ ALLOW  │ HTML       │
 * │ 14  │ USER        │ SUPPORTED   │ FALSE     │ LOW        │ BUTTON │ IDENTIFIED │
 * │ 15  │ USER        │ UNSUPPORTED │ FALSE     │ LOW        │ HIDE   │ HTML       │
 * │ 16  │ USER        │ USER        │ FALSE     │ LOW        │ HIDE   │ HTML       │
 * │ 17  │ UNSUPPORTED │ SUPPORTED   │ FALSE     │ LOW        │ BUTTON │ IDENTIFIED │
 * │ 18  │ UNSUPPORTED │ UNSUPPORTED │ FALSE     │ LOW        │ HIDE   │ HTML       │
 * │ 19  │ UNSUPPORTED │ USER        │ FALSE     │ LOW        │ HIDE   │ HTML       │
 * │ 20  │ NONE        │ SUPPORTED   │ -         │ HIGH       │ ALLOW  │ IDENTIFIED │
 * │ 21  │ NONE        │ USER        │ -         │ HIGH       │ HIDE   │ IDENTIFIED │
 * │ 22  │ NONE        │ UNSUPPORTED │ -         │ HIGH       │ HIDE   │ IDENTIFIED │
 * │ 23  │ NONE        │ SUPPORTED   │ -         │ LOW        │ BUTTON │ IDENTIFIED │
 * │ 24  │ NONE        │ USER        │ -         │ LOW        │ HIDE   │ IDENTIFIED │
 * │ 25  │ NONE        │ UNSUPPORTED │ -         │ LOW        │ HIDE   │ IDENTIFIED │
 * └─────┴─────────────┴─────────────┴───────────┴────────────┴────────┴────────────┘
 *
 * @type {readonly TranslationsOfferMatrixScenario[]}
 */
const TranslationsOfferMatrix = [
  {
    conditions: {
      htmlStatus: "supported",
      identificationStatus: "supported",
      identificationMatchesHtml: true,
    },
    outcome: { action: "allowOffer", sourceCandidate: "html" },
  },
  {
    conditions: {
      htmlStatus: "user-language",
      identificationStatus: "user-language",
      identificationMatchesHtml: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "unsupported",
      identificationStatus: "unsupported",
      identificationMatchesHtml: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "supported",
      identificationStatus: "supported",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "allowOffer", sourceCandidate: "identified" },
  },
  {
    conditions: {
      htmlStatus: "user-language",
      identificationStatus: "supported",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "allowOffer", sourceCandidate: "identified" },
  },
  {
    conditions: {
      htmlStatus: "user-language",
      identificationStatus: "unsupported",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "supported",
      identificationStatus: "user-language",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "allowOffer", sourceCandidate: "html" },
  },
  {
    conditions: {
      htmlStatus: "unsupported",
      identificationStatus: "user-language",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "user-language",
      identificationStatus: "user-language",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "supported",
      identificationStatus: "unsupported",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "showButton", sourceCandidate: "html" },
  },
  {
    conditions: {
      htmlStatus: "unsupported",
      identificationStatus: "supported",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "allowOffer", sourceCandidate: "identified" },
  },
  {
    conditions: {
      htmlStatus: "unsupported",
      identificationStatus: "unsupported",
      identificationMatchesHtml: false,
      identificationConfident: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "supported",
      identificationMatchesHtml: false,
      identificationConfident: false,
    },
    outcome: { action: "allowOffer", sourceCandidate: "html" },
  },
  {
    conditions: {
      htmlStatus: "user-language",
      identificationStatus: "supported",
      identificationMatchesHtml: false,
      identificationConfident: false,
    },
    outcome: { action: "showButton", sourceCandidate: "identified" },
  },
  {
    conditions: {
      htmlStatus: "user-language",
      identificationStatus: "unsupported",
      identificationMatchesHtml: false,
      identificationConfident: false,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "user-language",
      identificationStatus: "user-language",
      identificationMatchesHtml: false,
      identificationConfident: false,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "unsupported",
      identificationStatus: "supported",
      identificationMatchesHtml: false,
      identificationConfident: false,
    },
    outcome: { action: "showButton", sourceCandidate: "identified" },
  },
  {
    conditions: {
      htmlStatus: "unsupported",
      identificationStatus: "unsupported",
      identificationMatchesHtml: false,
      identificationConfident: false,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: "unsupported",
      identificationStatus: "user-language",
      identificationMatchesHtml: false,
      identificationConfident: false,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: null,
      identificationStatus: "supported",
      identificationConfident: true,
    },
    outcome: { action: "allowOffer", sourceCandidate: "identified" },
  },
  {
    conditions: {
      htmlStatus: null,
      identificationStatus: "user-language",
      identificationConfident: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: null,
      identificationStatus: "unsupported",
      identificationConfident: true,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: null,
      identificationStatus: "supported",
      identificationConfident: false,
    },
    outcome: { action: "showButton", sourceCandidate: "identified" },
  },
  {
    conditions: {
      htmlStatus: null,
      identificationStatus: "user-language",
      identificationConfident: false,
    },
    outcome: { action: "hideButton" },
  },
  {
    conditions: {
      htmlStatus: null,
      identificationStatus: "unsupported",
      identificationConfident: false,
    },
    outcome: { action: "hideButton" },
  },
];

/**
 * @typedef {object} Lazy
 * @property {typeof setTimeout} setTimeout
 * @property {typeof clearTimeout} clearTimeout
 * @property {typeof console} console
 * @property {boolean} automaticallyPopupPref
 * @property {any} BrowserHandler
 * @property {typeof import("resource://services-settings/remote-settings.sys.mjs").RemoteSettings} RemoteSettings
 * @property {typeof import("chrome://global/content/translations/TranslationsTelemetry.sys.mjs").TranslationsTelemetry} TranslationsTelemetry
 * @property {typeof import("chrome://global/content/ml/EngineProcess.sys.mjs").EngineProcess} EngineProcess
 */

/**
 * @import {TranslationsFeature} from "chrome://global/content/translations/TranslationsFeature.sys.mjs"
 * @import {
 *   AttachmentCachePolicy,
 *   AttachmentDownloadResult,
 *   AttachmentSyncState,
 *   CompatibleAttachmentVersions,
 *   DetectionResult,
 *   DocumentLanguageMetadata,
 *   LangTags,
 *   LanguagePair,
 *   LanguageTranslationModelFiles,
 *   NonPivotLanguagePair,
 *   RemoteSettingsClient,
 *   SupportedLanguages,
 *   TranslationErrors,
 *   TranslationModelPayload,
 *   TranslationModelRecord,
 *   TranslationsEnginePayload,
 *   TranslationsOfferAction,
 *   TranslationsOfferIdentifiedLanguageCandidate,
 *   TranslationsOfferInstruction,
 *   TranslationsOfferLanguageCandidate,
 *   TranslationsOfferMatrixConditions,
 *   TranslationsOfferMatrixLanguageStatus,
 *   TranslationsOfferMatrixOutcome,
 *   TranslationsOfferMatrixScenario,
 *   TranslationsRecord,
 *   WasmRecord,
 * } from "../translations"
 */

/** @type {Lazy} */
const lazy = {};

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";

if (AppConstants.ENABLE_WEBDRIVER) {
  XPCOMUtils.defineLazyServiceGetter(
    lazy,
    "Marionette",
    "@mozilla.org/remote/marionette;1",
    Ci.nsIMarionette
  );

  XPCOMUtils.defineLazyServiceGetter(
    lazy,
    "RemoteAgent",
    "@mozilla.org/remote/agent;1",
    Ci.nsIRemoteAgent
  );
} else {
  lazy.Marionette = { running: false };
  lazy.RemoteAgent = { running: false };
}

XPCOMUtils.defineLazyServiceGetters(lazy, {
  BrowserHandler: ["@mozilla.org/browser/clh;1", Ci.nsIBrowserHandler],
});

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "storePageLanguage",
  "places.pageLanguage.featureGate",
  false
);

ChromeUtils.defineESModuleGetters(lazy, {
  LanguageDetector:
    "moz-src:///toolkit/components/translations/LanguageDetector.sys.mjs",
  PlacesPageLanguage:
    "moz-src:///toolkit/components/places/PlacesPageLanguage.sys.mjs",
  RemoteSettings: "resource://services-settings/remote-settings.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  TranslationsFeature:
    "chrome://global/content/translations/TranslationsFeature.sys.mjs",
  TranslationsTelemetry:
    "chrome://global/content/translations/TranslationsTelemetry.sys.mjs",
  TranslationsUtils:
    "chrome://global/content/translations/TranslationsUtils.mjs",
  EngineProcess: "chrome://global/content/ml/EngineProcess.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "console", () => {
  return console.createInstance({
    maxLogLevelPref: "browser.translations.logLevel",
    logModule: "Translations",
  });
});

/**
 * Returns whether Translations should utilize lexical shortlisting.
 */
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "useLexicalShortlist",
  USE_LEXICAL_SHORTLIST_PREF,
  /* aDefaultValue */ false,
  /* aOnUpdate */ () => {
    Services.obs.notifyObservers(
      null,
      TOPIC_TRANSLATIONS_PREF_CHANGED,
      USE_LEXICAL_SHORTLIST_PREF
    );
  }
);

/**
 * Retrieves the most recent target languages that have been requested for translation by the user.
 * Inserting into this pref should be managed by the static TranslationsParent class.
 *
 * @see {TranslationsParent.storeMostRecentTargetLanguage}
 *
 * There is a linear chain of synchronously dependent observers related to this pref.
 *
 * When this pref's value is updated, it sends "translations:most-recent-target-language-changed"
 * which is observed by the static global TranslationsParent object to know when to clear its cache.
 *
 * Once the cache has been cleared, the static global TranslationsParent object then sends
 * "translations:maybe-update-user-lang-tag" which is observed by every instantiated TranslationsParent
 * actor object to consider updating their cached userLangTag.
 *
 * @see {TranslationsParent} for further descriptions and diagrams.
 */
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "mostRecentTargetLanguages",
  MOST_RECENT_TARGET_LANGS_PREF,
  /* aDefaultValue */ "",
  /* aOnUpdate */ () => {
    Services.obs.notifyObservers(
      null,
      TOPIC_TRANSLATIONS_PREF_CHANGED,
      MOST_RECENT_TARGET_LANGS_PREF
    );
  },
  /* aTransform */ rawLangTags =>
    rawLangTags ? new Set(rawLangTags.split(",")) : new Set()
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "chaosErrorsPref",
  "browser.translations.chaos.errors"
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "chaosTimeoutMSPref",
  "browser.translations.chaos.timeoutMS"
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "automaticallyPopupPref",
  "browser.translations.automaticallyPopup"
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "splitViewEnabledPref",
  "browser.tabs.splitView.enabled",
  /* aDefaultValue */ false
);

/**
 * Returns the always-translate language tags as an array.
 */
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "alwaysTranslateLangTags",
  ALWAYS_TRANSLATE_LANGS_PREF,
  /* aDefaultPrefValue */ "",
  /* onUpdate */ () =>
    Services.obs.notifyObservers(
      null,
      TOPIC_TRANSLATIONS_PREF_CHANGED,
      ALWAYS_TRANSLATE_LANGS_PREF
    ),
  /* aTransform */ rawLangTags =>
    rawLangTags ? new Set(rawLangTags.split(",")) : new Set()
);

/**
 * Returns the never-translate language tags as an array.
 */
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "neverTranslateLangTags",
  NEVER_TRANSLATE_LANGS_PREF,
  /* aDefaultPrefValue */ "",
  /* onUpdate */ () =>
    Services.obs.notifyObservers(
      null,
      TOPIC_TRANSLATIONS_PREF_CHANGED,
      NEVER_TRANSLATE_LANGS_PREF
    ),
  /* aTransform */ rawLangTags =>
    rawLangTags ? new Set(rawLangTags.split(",")) : new Set()
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "simulateUnsupportedEnginePref",
  "browser.translations.simulateUnsupportedEngine"
);

// At this time the signatures of the files are not being checked when they are being
// loaded from disk. This signature check involves hitting the network, and translations
// are explicitly an offline-capable feature. See Bug 1827265 for re-enabling this
// check.
const VERIFY_SIGNATURES_FROM_FS = false;

/**
 * Implementation exists at toolkit/content/widgets/findbar.js
 *
 * @typedef {any} MozFindbar
 */

/**
 * Identifies the current records and failed replacements for each collection.
 *
 * @type {WeakMap<RemoteSettingsClient, AttachmentSyncState>}
 */
const syncStateByClient = new WeakMap();

/**
 * Runs asynchronous operations in order for each key. Operations with
 * different keys may run concurrently. A failed operation rejects its own
 * promise without preventing subsequent operations from running.
 *
 * @template K
 */
class KeyedAsyncQueue {
  /**
   * The latest completion promise for each key. Each operation waits for
   * its predecessor, so this promise covers all earlier operations as well.
   *
   * @type {Map<K, Promise<void>>}
   */
  #pendingOperations = new Map();

  /**
   * Enqueues an operation to run after all previously enqueued operations
   * for this key have settled.
   *
   * @template T
   * @param {K} key
   * @param {() => Promise<T>} operation
   * @returns {Promise<T>}
   */
  enqueue(key, operation) {
    const previousCompletionPromise =
      this.#pendingOperations.get(key) ?? Promise.resolve();
    const operationResult = previousCompletionPromise.then(operation);

    const removeKeyIfIdle = () => {
      if (this.#pendingOperations.get(key) === completionPromise) {
        this.#pendingOperations.delete(key);
      }
    };

    // Use then() to resolve with the return value of removeKeyIfIdle regardless of
    // the operation's outcome. Using finally() would preserve a rejection
    // and prevent the next operation from running.
    const completionPromise = operationResult.then(
      removeKeyIfIdle,
      removeKeyIfIdle
    );

    this.#pendingOperations.set(key, completionPromise);

    return operationResult;
  }

  /**
   * Waits for all operations enqueued before this call to settle.
   *
   * @returns {Promise<void>}
   */
  async waitForAll() {
    await Promise.all(this.#pendingOperations.values());
  }
}

/**
 * Serializes operations on the same Remote Settings client and record ID.
 */
class TranslationsAttachment {
  /** @type {WeakMap<RemoteSettingsClient, KeyedAsyncQueue<string>>} */
  static #operationQueuesByClient = new WeakMap();

  /** @type {RemoteSettingsClient} */
  #client;

  /** @type {TranslationsRecord} */
  #record;

  /**
   * Returns the attachment operation queue for this client.
   *
   * @param {RemoteSettingsClient} client
   * @returns {KeyedAsyncQueue<string>}
   */
  static #getOperationQueue(client) {
    const queues = TranslationsAttachment.#operationQueuesByClient;
    let queue = queues.get(client);

    if (!queue) {
      queue = new KeyedAsyncQueue();
      queues.set(client, queue);
    }

    return queue;
  }

  /**
   * Enqueues an attachment operation for this client and record ID.
   *
   * @template T
   * @param {RemoteSettingsClient} client
   * @param {TranslationsRecord} record
   * @param {(attachment: TranslationsAttachment) => Promise<T>} operation
   * @returns {Promise<T>}
   */
  static #enqueue(client, record, operation) {
    const queue = TranslationsAttachment.#getOperationQueue(client);

    return queue.enqueue(record.id, () => {
      const attachment = new TranslationsAttachment();
      attachment.#client = client;
      attachment.#record = record;

      return operation(attachment);
    });
  }

  /**
   * Waits for all attachment operations already queued for this client.
   *
   * @param {RemoteSettingsClient} client
   * @returns {Promise<void>}
   */
  static waitForPendingOperations(client) {
    return TranslationsAttachment.#getOperationQueue(client).waitForAll();
  }

  /**
   * Returns a valid cached attachment or downloads it. A cache write failure
   * does not prevent the caller from using the download.
   *
   * @param {RemoteSettingsClient} client
   * @param {TranslationsRecord} record
   * @returns {Promise<AttachmentDownloadResult>}
   */
  static getOrDownload(client, record) {
    return TranslationsAttachment.#enqueue(client, record, attachment =>
      attachment.#getOrDownload()
    );
  }

  /**
   * Replaces a previously downloaded attachment. If the replacement fails,
   * pruning skips the previous download for this sync.
   *
   * @param {RemoteSettingsClient} client
   * @param {{old: TranslationsRecord, new: TranslationsRecord}} update
   * @returns {Promise<void>}
   */
  static async updateDownloaded(client, update) {
    const { old: previousRecord, new: updatedRecord } = update;

    if (previousRecord.id !== updatedRecord.id) {
      throw new Error("An attachment update must keep the same record ID.");
    }

    const syncState = syncStateByClient.get(client);

    syncState.currentRecords.add(updatedRecord);

    return TranslationsAttachment.#enqueue(
      client,
      updatedRecord,
      async attachment => {
        try {
          if (await client.attachments.isDownloaded(previousRecord)) {
            await attachment.#getOrDownload({ cachePolicy: "required" });
          }
        } catch (error) {
          syncState.recordIdsWithFailedReplacements.add(updatedRecord.id);
          throw error;
        }
      }
    );
  }

  /**
   * Deletes the cached file for a record ID.
   *
   * @param {RemoteSettingsClient} client
   * @param {TranslationsRecord} record
   * @returns {Promise<void>}
   */
  static deleteDownloaded(client, record) {
    return TranslationsAttachment.#enqueue(client, record, attachment =>
      attachment.#deleteDownloaded()
    );
  }

  /**
   * Deletes a download only if it still matches the removed record.
   *
   * @param {RemoteSettingsClient} client
   * @param {TranslationsRecord} record
   * @returns {Promise<void>}
   */
  static deleteIfMatching(client, record) {
    return TranslationsAttachment.#enqueue(client, record, async attachment => {
      if (await client.attachments.isDownloaded(record)) {
        await attachment.#deleteDownloaded();
      }
    });
  }

  /**
   * Removes a cached file superseded by a compatible release.
   *
   * @param {RemoteSettingsClient} client
   * @param {TranslationsRecord} record
   * @param {CompatibleAttachmentVersions} versions
   * @returns {Promise<number | null>} Deleted bytes, or null if deletion was not confirmed.
   */
  static async pruneIfOutdated(client, record, versions) {
    const recordKey = versions.getRecordKey(record);
    const latestVersion = versions.latestCompatibleVersionByKey.get(recordKey);

    if (!latestVersion) {
      return null;
    }

    const syncState = syncStateByClient.get(client);

    return TranslationsAttachment.#enqueue(client, record, async attachment => {
      const cached = await client.db.getAttachment(record.id);

      if (!cached || versions.getRecordKey(cached.record) !== recordKey) {
        return null;
      }

      if (Services.vc.compare(cached.record.version, latestVersion) >= 0) {
        return null;
      }

      if (
        syncState !== syncStateByClient.get(client) ||
        syncState?.recordIdsWithFailedReplacements.has(record.id)
      ) {
        return null;
      }

      return attachment.#deleteAndMeasure(cached.blob);
    });
  }

  /**
   * Removes a retired download, if present.
   *
   * @param {RemoteSettingsClient} client
   * @param {TranslationsRecord} record
   * @returns {Promise<number | null>} Deleted bytes, or null if deletion was not confirmed.
   */
  static pruneRetired(client, record) {
    return TranslationsAttachment.#enqueue(client, record, async attachment => {
      const cached = await client.db.getAttachment(record.id);

      if (!cached) {
        return null;
      }

      return attachment.#deleteAndMeasure(cached.blob);
    });
  }

  /**
   * Deletes the cached attachment and reports its size only after
   * confirming that the attachment is gone.
   *
   * @param {Blob} blob
   * @returns {Promise<number | null>}
   */
  async #deleteAndMeasure(blob) {
    await this.#deleteDownloaded();

    const remainingAttachment = await this.#client.db.getAttachment(
      this.#record.id
    );

    return remainingAttachment === null ? blob.size : null;
  }

  /** @returns {Promise<void>} */
  #deleteDownloaded() {
    return this.#client.attachments.deleteDownloaded(this.#record);
  }

  /**
   * Returns a valid cached attachment or downloads it and caches it if
   * the record is still current.
   *
   * @param {object} [options={}]
   * @param {AttachmentCachePolicy} [options.cachePolicy="preferred"]
   *   By default, a failed cache write still returns the download.
   *   Use "required" to reject the download if the write fails.
   * @returns {Promise<AttachmentDownloadResult>}
   */
  async #getOrDownload({ cachePolicy = "preferred" } = {}) {
    const client = this.#client;
    const record = this.#record;

    if (lazy.TranslationsFeature.isBlocked) {
      throw new Error(
        "Cannot download attachments while Translations is blocked."
      );
    }

    const cached = await this.#getVerifiedAttachment();

    if (cached) {
      return cached;
    }

    // Remote Settings normally writes to the cache in the background.
    const attachment = await client.attachments.download(record, {
      cacheResult: false,
    });

    const latestSyncState = syncStateByClient.get(client);

    if (latestSyncState && !latestSyncState.currentRecords.has(record)) {
      return attachment;
    }

    try {
      await client.db.saveAttachment(record.id, {
        record,
        blob: attachment.blob ?? new Blob([attachment.buffer]),
      });

      latestSyncState?.recordIdsWithFailedReplacements.delete(record.id);
    } catch (error) {
      if (cachePolicy === "required") {
        throw error;
      }

      lazy.console.error("Failed to cache translation attachment.", error);
    }

    return attachment;
  }

  /**
   * Returns the verified attachment for this record, or null on a cache
   * miss, a version mismatch, or corrupt contents.
   *
   * @returns {Promise<AttachmentDownloadResult | null>}
   */
  async #getVerifiedAttachment() {
    const client = this.#client;
    const record = this.#record;

    if (!(await client.attachments.isDownloaded(record))) {
      return null;
    }

    // get() checks the contents for corruption but can return a fallback record.
    const cached = await client.attachments.get(record).catch(() => null);

    if (
      cached &&
      cached.record.last_modified === record.last_modified &&
      cached.record.attachment.size === record.attachment.size &&
      cached.record.attachment.hash === record.attachment.hash
    ) {
      return cached;
    }

    return null;
  }
}

/**
 * The state that is stored per tab.
 *
 * See the TranslationsParent JSDoc for more information on the state management.
 */
class StatePerTab {
  /**
   * A mapping from the browser element to the state for this tab.
   *
   * @type {WeakMap<object, StatePerTab>}
   */
  static #states = new WeakMap();

  /**
   * When reloading the page, store the language pair that needs translating.
   *
   * @type {LanguagePair | null}
   */
  translateOnPageReload = null;

  /**
   * Remember the detected languages on a page reload. This will keep the translations
   * button from disappearing and reappearing, which causes the button to lose focus.
   *
   * @type {LangTags | null}
   */
  detectedLanguages = null;

  /**
   * The URL of the page where detectedLanguages was captured.
   *
   * This is used to ensure that the cached detectedLanguage are only considered
   * if we are on the same URL that they were captured from, otherwise they are
   * ignored and discarded.
   *
   * @type {string | null}
   */
  url = null;

  /**
   * The page may auto-translate due to user settings. On a page restore, always
   * skip the logic that would cause an immediate auto re-translation.
   *
   * @type {boolean}
   */
  skipAutoTranslate = false;

  /**
   * If a translation was active when the feature was disabled, the page content
   * is in a partially translated state and needs to be reloaded before allowing
   * a new translation.
   *
   * @type {boolean}
   */
  needsReloadBeforeTranslation = false;

  /**
   * @param {object} browser
   * @returns {StatePerTab}
   */
  static getOrCreate(browser) {
    let state = StatePerTab.#states.get(browser);
    if (state) {
      return state;
    }
    state = new StatePerTab();
    StatePerTab.#states.set(browser, state);
    return state;
  }
}

/**
 * The TranslationsParent is used to orchestrate translations in Firefox. It can
 * download the Wasm translation engine, and the language models. It manages the life
 * cycle for offering and performing translations.
 *
 * Care must be taken for the life cycle of the state management and data caching. The
 * following examples use a fictitious `myState` property to show how state can be stored.
 *
 * There is only one TranslationsParent static class in the parent process. At this
 * layer it is safe to store things like translation models and general browser
 * configuration as these don't change across browser windows. This is accessed like
 * `TranslationsParent.myState`
 *
 * The next layer down are the top ChromeWindows. These map to the UI and user's conception
 * of a browser window, such as what you would get by hitting cmd+n or ctrl+n to get a new
 * browser window. State such as whether a page is reloaded or general navigation events
 * must be unique per ChromeWindow. State here is stored in the `StatePerTopChromeWindow`
 * abstraction, like `this.getWindowState().myState`. This layer also consists of a
 * `FullPageTranslationsPanel` instance per top ChromeWindow (at least on Desktop).
 *
 * The final layer consists of the top-level TranslationsParent actor instances, which exist
 * per tab and are recreated on page reload. During full-page translation, additional
 * TranslationsParent actor instances are created lazily for eligible sub frames. Data for
 * this layer is safe to store on the TranslationsParent instance, like `this.myState`.
 * However, any data related to the top-level actor instance that needs to persist between
 * page loads or navigation should be stored in the StatePerTab map.
 *
 * Below is an ascii diagram of this relationship.
 *
 * ┌────────────────────────────────────────────────────────────────────────────────────┐
 * │                               static TranslationsParent                            │
 * └────────────────────────────────────────────────────────────────────────────────────┘
 *                    |                                            |
 *                    v                                            v
 * ┌──────────────────────────────────────┐      ┌──────────────────────────────────────┐
 * │         top ChromeWindow             │      │        top ChromeWindow              │
 * │ (FullPageTranslationsPanel instance) │      │ (FullPageTranslationsPanel instance) │
 * │ + (Translations URL Button instance) │      │ + (Translations URL Button instance) │
 * └──────────────────────────────────────┘      └──────────────────────────────────────┘
 *            |              |       |                      |              |       |
 *            v              v       v                      v              v       v
 * ┌────────────────────┐ ┌─────┐ ┌─────┐        ┌────────────────────┐ ┌─────┐ ┌─────┐
 * │ TranslationsParent │ │ ... │ │ ... │        │ TranslationsParent │ │ ... │ │ ... │
 * │ (top-level actor)  │ │     │ │     │        │  (top-level actor) │ │     │ │     │
 * │   + StatePerTab    │ │     │ │     │        │   + StatePerTab    │ │     │ │     │
 * └─────────┬──────────┘ └─────┘ └─────┘        └─────────┬──────────┘ └─────┘ └─────┘
 *           |                                             |
 *           ├──────────────────────┐                      ├──────────────────────┐
 *           v                      v                      v                      v
 * ┌────────────────────┐ ┌────────────────────┐ ┌────────────────────┐ ┌────────────────────┐
 * │ TranslationsParent │ │ TranslationsParent │ │ TranslationsParent │ │ TranslationsParent │
 * │ (sub-frame actor)  │ │ (sub-frame actor)  │ │ (sub-frame actor)  │ │ (sub-frame actor)  │
 * └────────────────────┘ └────────────────────┘ └────────────────────┘ └────────────────────┘
 */
export class TranslationsParent extends JSWindowActorParent {
  /**
   * The following constants control the major version for assets downloaded from
   * Remote Settings. When a breaking change is introduced, Nightly will have these
   * numbers incremented by one, but Beta and Release will still be on the previous
   * version. Remote Settings will ship both versions of the records, and the latest
   * asset released in that version will be used. For instance, with a major version
   * of "1", assets can be downloaded for "1.0", "1.2", "1.3beta", but assets marked
   * as "2.0", "2.1", etc will not be downloaded.
   *
   * Release docs:
   * https://source.firefox.dev/docs/toolkit/components/translations/resources/03_bergamot.html
   *
   * Release History:
   *
   * 1.x WASM Major Versions
   *
   *   - Compatible with all 1.x Translation models.
   *
   * 2.x WASM Major Versions
   *
   *   - Compatible with all 1.x Translation models.
   *
   *   - Compatible with all 2.x Translation models.
   *
   *     Notes: The 2.x WASM binary introduces segmentation changes that are necessary
   *            to translate CJK languages.
   *
   * 3.x WASM Major Versions
   *
   *   - This update introduces memory savings that required a new bergamot-translator.js
   *     file due to ASM offsets, but makes no other changes.
   *
   * 4.X WASM Major Versions
   *
   *   - This update changes the format of the WASM to be compressed with zstd.
   *     The WASM is decompressed only when loaded into the engine.
   */
  static BERGAMOT_MAJOR_VERSION = 4;

  /**
   * The BERGAMOT_MAJOR_VERSION defined above has only a single value, because there will
   * only ever be one instance of the WASM binary that is downloaded for all translations.
   *
   * However, the current Bergamot WASM binary may be backward compatible with existing models.
   * As such, the models use a range of major versions that are compatible with the current
   * WASM binary and/or source code changes.
   *
   * By incrementing only the maximum major version, this allows us to introduce new model types
   * that are compatible only with the latest source code or WASM binary while continuing to utilize
   * old model types that are backward compatible with the changes.
   *
   *   - Models with versions less than the new maximum major version:
   *       - Available to past versions of Firefox.
   *       - Available to the current version of Firefox.
   *
   *   - Models with versions equal to the new maximum major version:
   *       - Not available to past versions of Firefox.
   *       - Available to the current version of Firefox.
   *
   * By incrementing both the minimum and maximum major versions to the same value, this allows us to
   * introduce a hard cutoff point at which prior models are no longer compatible with the current version
   * of Firefox.
   *
   *   - Models with versions less than the new minimum and maximum major versions:
   *       - Available to past versions of Firefox.
   *       - Not available to current and future versions of Firefox.
   *
   *   - Models with versions equal to the new minimum and maximum major versions:
   *       - Not available to past versions of Firefox.
   *       - Available to the current version of Firefox.
   *
   * Release History:
   *
   * 1.x Model Major Versions
   *
   *   - Compatible with 1.x Bergamot WASM binaries.
   *   - Compatible with 2.x Bergamot WASM binaries.
   *   - Compatible with 3.x Bergamot WASM binaries.
   *
   *   Notes: 1.x models are referred to as "tiny" models, and are the models that were shipped with the original
   *          release of Translations in Firefox.
   *
   * 2.x Model Major Versions
   *
   *   - Compatible with 2.x Bergamot WASM binaries.
   *   - Compatible with 3.x Bergamot WASM binaries.
   *
   *   Notes: 2.x models are defined by any of two characteristics. The first characteristic is any CJK language model.
   *          Only the 2.x WASM binaries support the segmentation concerns needed to interop with CJK language models.
   *          The second characteristic is any "base" language model, which is larger than the "tiny" 1.x models.
   *          Compatibility for base models is dependent on the code changes in Bug 1926100.
   *
   * 3.X Model Major Versions
   *
   *   - Compatible with 4.x Bergamot WASM binaries.
   *
   *   Notes: 3.x models are compressed with zstd. They are decompressed only when they are loaded into the engine.
   */
  static LANGUAGE_MODEL_MAJOR_VERSION_MIN = 3;
  static LANGUAGE_MODEL_MAJOR_VERSION_MAX = 3;

  /**
   * Translations AIFeature implementation.
   *
   * @returns {typeof TranslationsFeature}
   */
  static get AIFeature() {
    return lazy.TranslationsFeature;
  }

  /**
   * The minimum text-sample length required to preserve the language detector's
   * reported confidence. Extraction retries samples shorter than this threshold,
   * and any identification from a shorter final sample is marked not confident.
   *
   * This threshold is informed by a kernel density estimation of the number of times the
   * source language had to be changed in the SelectTranslationsPanel vs. the code units in
   * the source text.
   *
   * 0013 code units or less - 49.5% of language changes
   * 0036 code units or less - 74.9% of language changes
   * 0153 code units or less - 90.0% of language changes
   * 0200 code units or less - 91.5% of language changes
   * 0427 code units or less - 95.0% of language changes
   * 1382 code units or less - 98.0% of language changes
   * 3506 code units or less - 99.0% of language changes
   *
   * @type {number}
   */
  static #TEXT_SAMPLE_MIN_CODE_UNITS = 1000;

  /**
   * The target text-sample length requested for language identification.
   *
   * @type {number}
   */
  static #TEXT_SAMPLE_TARGET_CODE_UNITS = 4096;

  /**
   * Tracks the next sub-frame scheduler id for each top-level document.
   *
   * Each number value represents a monotonically increasing id that will
   * be incremented for each translatable <iframe> within the page.
   *
   * These counts must be kept within the parent process, since cross-origin
   * iframes will be contained to their own content process due to fission.
   *
   * @type {WeakMap<WindowGlobalParent, number>}
   */
  static #nextSubFrameSchedulerIds = new WeakMap();

  /**
   * Contains the state that would affect UI. Anytime this state is changed, a dispatch
   * event is sent so that UI can react to it. The actor is inside of /toolkit and
   * needs a way of notifying /browser code (or other users) of when the state changes.
   *
   * @type {TranslationsLanguageState}
   */
  languageState;

  /**
   * Allows the TranslationsEngineParent to resolve an engine once it is ready.
   *
   * @type {null | () => TranslationsEngineParent}
   */
  resolveEngine = null;

  /**
   * The TranslationsEngineParent instance which requests from this
   * TranslationsParent are being handled by.
   *
   * Used to ensure translations are discarded when the actor dies.
   *
   * @type {null | TranslationsEngineParent}
   */
  engineActor = null;

  /**
   * Do not send queries or do work when the actor is already destroyed. This flag needs
   * to be checked after calls to `await`.
   */
  #isDestroyed = false;

  /**
   * Tracks an in-progress attempt to start document translation for this actor.
   *
   * @type {boolean}
   */
  #isTranslationStartupInProgress = false;

  /**
   * Tracks an in-progress language-tag resolution request for this actor.
   *
   * @type {Promise<LangTags | null> | null}
   */
  #langTagsPromise = null;

  /**
   * The web progress that owns the sub-frame translation progress listener.
   *
   * @type {nsIWebProgress | null}
   */
  #subFrameTranslationWebProgress = null;

  /**
   * The listener that watches for newly loaded sub frames during translation.
   *
   * @type {nsIWebProgressListener | null}
   */
  #subFrameTranslationProgressListener = null;

  /**
   * The findBar associated with this TranslationsParent actor instance.
   * This will be null until the findBar is initialized in the current tab.
   * If the find-in-page functionality is never used, this will never be initialized.
   *
   * @type {MozFindbar | null}
   */
  #findBar = null;

  /**
   * Returns the findBar associated with this TranslationsParent actor if one has been
   * initialized for the current tab, otherwise null.
   *
   * @returns {MozFindbar | null}
   */
  get findBar() {
    return this.#findBar;
  }

  /**
   * Returns true if this actor belongs to the top-level browsing context.
   *
   * If true, then this actor corresponds to the top-level document for the page.
   * If false, then this actor corresponds to a sub frame within the page.
   *
   * On a page that has no iframes, this will be the only actor that exists.
   *
   * @returns {boolean}
   */
  isTopLevelActor() {
    try {
      return this.browsingContext === this.browsingContext?.top;
    } catch {
      return false;
    }
  }

  /**
   * Retrieves the Translations actor associated with the top-level browsing context.
   *
   * @returns {TranslationsParent | null}
   */
  #getTopLevelTranslationsActor() {
    const browser = this.#getBrowserFromContext();
    if (!browser) {
      return null;
    }

    try {
      return browser.browsingContext.currentWindowGlobal.getActor(
        "Translations"
      );
    } catch (error) {
      lazy.console.warn(
        "Unable to access top-level Translations actor.",
        error
      );
      return null;
    }
  }

  /**
   * Returns the scheduler id for a sub-frame document, or null for the
   * top-level document.
   *
   * Every <iframe> that receives a TranslationsParent and TranslationsChild actor
   * pair will receive a new monotonically increasing numeric id to help distinguish
   * this frame in scheduler logs. Top-level documents must never receive one.
   *
   * @returns {number | null}
   */
  #getNextSubFrameSchedulerId() {
    if (this.isTopLevelActor()) {
      return null;
    }

    const browser = this.#getBrowserFromContext();
    const topWindowGlobal = browser?.browsingContext?.currentWindowGlobal;

    if (!topWindowGlobal) {
      return null;
    }

    const nextSubFrameSchedulerId =
      TranslationsParent.#nextSubFrameSchedulerIds.get(topWindowGlobal) ?? 1;

    TranslationsParent.#nextSubFrameSchedulerIds.set(
      topWindowGlobal,
      nextSubFrameSchedulerId + 1
    );

    return nextSubFrameSchedulerId;
  }

  /**
   * Starts translation for this sub frame if the top-level actor is already translating.
   *
   * @param {LanguagePair} [languagePair]
   * @returns {Promise<boolean>}
   */
  async #translateSubFrameFromTopLevelLanguagePair(languagePair) {
    if (this.isTopLevelActor()) {
      throw new Error(
        "Sub-frame translation cannot be started on a top-level actor."
      );
    }

    if (this.languageState?.requestedLanguagePair) {
      return false;
    }

    if (!languagePair) {
      const topLevelActor = this.#getTopLevelTranslationsActor();
      languagePair = topLevelActor?.languageState?.requestedLanguagePair;
    }

    if (!languagePair) {
      // There is no requested language pair, so there is no active translation.
      return false;
    }

    return this.#startDocumentTranslation(languagePair, this.#isFindBarOpen());
  }

  /**
   * Returns whether the FindBar is currently open for the top-level tab.
   *
   * @returns {boolean}
   */
  #isFindBarOpen() {
    if (this.#findBar) {
      return !this.#findBar.hidden;
    }

    if (AppConstants.platform === "android") {
      return false;
    }

    const browser = this.#getBrowserFromContext();
    if (!browser) {
      return false;
    }

    const tabBrowser = browser.getTabBrowser();
    const findBar = tabBrowser.getCachedFindBar();
    return findBar ? !findBar.hidden : false;
  }

  /**
   * Starts document translation for this actor if one is not already in progress.
   *
   * @param {LanguagePair} languagePair
   * @param {boolean} [isFindBarOpen=false]
   * @returns {Promise<boolean>} Returns true if translation startup was initiated,
   *                            otherwise false.
   */
  async #startDocumentTranslation(languagePair, isFindBarOpen = false) {
    if (this.languageState.requestedLanguagePair) {
      // This document already has a requested language pair, so do not start it again.
      return false;
    }

    if (this.#isTranslationStartupInProgress) {
      // Startup is already in progress, so do not start it again.
      return false;
    }

    this.#isTranslationStartupInProgress = true;

    try {
      if (!this.innerWindowId) {
        lazy.console.error(
          "The innerWindowId for the TranslationsParent was not available."
        );
        return false;
      }

      const port = await TranslationsParent.requestTranslationsPort(
        languagePair,
        this
      );

      if (this.#isDestroyed) {
        return false;
      }

      if (!port) {
        lazy.console.error(
          `Failed to create a translations port for language pair: (${lazy.TranslationsUtils.serializeLanguagePair(languagePair)})`
        );
        return false;
      }

      this.languageState.requestedLanguagePair = languagePair;

      this.sendAsyncMessage(
        "Translations:TranslatePage",
        {
          isFindBarOpen,
          languagePair,
          port,
          subFrameSchedulerId: this.#getNextSubFrameSchedulerId(),
        },
        [port]
      );

      return true;
    } finally {
      this.#isTranslationStartupInProgress = false;
    }
  }

  /**
   * Invokes the callback for each sub-frame actor beneath the given browsing context.
   * Existing actor lookup is used unless actor creation is explicitly requested.
   *
   * @param {(actor: TranslationsParent) => void} callback
   * @param {object} [options]
   * @param {BrowsingContext | null} [options.browsingContext=this.browsingContext]
   * @param {boolean} [options.createActors=false]
   */
  #forEachSubFrameActor(
    callback,
    { browsingContext = this.browsingContext, createActors = false } = {}
  ) {
    if (!browsingContext) {
      return;
    }

    for (const childBrowsingContext of browsingContext.children) {
      let actor = null;

      try {
        const windowGlobal = childBrowsingContext.currentWindowGlobal;
        actor = createActors
          ? windowGlobal?.getActor("Translations")
          : windowGlobal?.getExistingActor("Translations");
      } catch (error) {
        lazy.console.warn("Unable to access child Translations actor.", error);
      }

      if (actor) {
        callback(actor);
      }

      this.#forEachSubFrameActor(callback, {
        browsingContext: childBrowsingContext,
        createActors,
      });
    }
  }

  /**
   * Creates sub-frame actors under this top-level actor and starts translation
   * for each sub frame when full-page translation is active.
   *
   * @param {LanguagePair} languagePair
   * @returns {Promise<void>}
   */
  async #createSubFrameActorsForActiveTranslation(languagePair) {
    if (!this.isTopLevelActor()) {
      throw new Error(
        "Sub-frame actors can only be created by a top-level actor."
      );
    }

    /** @type {Array<Promise<boolean>>} */
    const translationPromises = [];

    this.#forEachSubFrameActor(
      actor => {
        translationPromises.push(
          actor.#translateSubFrameFromTopLevelLanguagePair(languagePair)
        );
      },
      { createActors: true }
    );

    await Promise.allSettled(translationPromises);
  }

  /**
   * Starts watching for newly loaded sub frames during translation.
   */
  #startSubFrameTranslationProgressListener() {
    if (!this.isTopLevelActor()) {
      throw new Error(
        "The sub-frame progress listener can only be started by a top-level actor."
      );
    }

    let webProgress = null;
    try {
      webProgress = this.browsingContext?.webProgress;
    } catch (error) {
      lazy.console.warn(
        "Unable to access web progress for Translations.",
        error
      );
      return;
    }

    if (!webProgress) {
      lazy.console.debug(
        "Unable to watch sub-frame loads without web progress."
      );
      return;
    }

    const listener = {
      onStateChange: (progress, _request, stateFlags) => {
        this.#onSubFrameWindowLoadStateChange(progress, stateFlags);
      },
      QueryInterface: ChromeUtils.generateQI([
        "nsIWebProgressListener",
        "nsISupportsWeakReference",
      ]),
    };

    try {
      webProgress.addProgressListener(
        listener,
        Ci.nsIWebProgress.NOTIFY_STATE_WINDOW
      );
    } catch (error) {
      lazy.console.warn(
        "Unable to watch sub-frame loads for Translations.",
        error
      );
      return;
    }

    this.#subFrameTranslationWebProgress = webProgress;
    this.#subFrameTranslationProgressListener = listener;
  }

  /**
   * Stops watching for newly loaded sub frames during translation.
   */
  #removeSubFrameTranslationProgressListener() {
    const webProgress = this.#subFrameTranslationWebProgress;
    const listener = this.#subFrameTranslationProgressListener;
    this.#subFrameTranslationWebProgress = null;
    this.#subFrameTranslationProgressListener = null;

    if (!webProgress || !listener) {
      return;
    }

    try {
      webProgress.removeProgressListener(listener);
    } catch (error) {
      lazy.console.warn(
        "Unable to stop watching sub-frame loads for Translations.",
        error
      );
    }
  }

  /**
   * Activates sub-frame translation for the current translated top-level document.
   *
   * @returns {Promise<void>}
   */
  async #activateSubFrameTranslationForCurrentDocument() {
    if (this.#isDestroyed) {
      return;
    }

    if (!this.isTopLevelActor()) {
      throw new Error(
        "Sub-frame translation can only be activated by a top-level actor."
      );
    }

    const languagePair = this.languageState?.requestedLanguagePair;
    if (
      !languagePair ||
      !this.manager?.isCurrentGlobal ||
      this.#subFrameTranslationProgressListener
    ) {
      return;
    }

    this.#startSubFrameTranslationProgressListener();
    await this.#createSubFrameActorsForActiveTranslation(languagePair);
  }

  /**
   * Starts translation after a sub-frame window finishes loading.
   *
   * @param {nsIWebProgress} webProgress
   * @param {number} stateFlags
   */
  #onSubFrameWindowLoadStateChange(webProgress, stateFlags) {
    const languagePair = this.languageState?.requestedLanguagePair;
    if (this.#isDestroyed || !languagePair) {
      return;
    }

    if (!this.manager?.isCurrentGlobal) {
      this.#removeSubFrameTranslationProgressListener();
      return;
    }

    // Wait for the window-level STATE_STOP emitted when the document request
    // completes, so that translation starts only after the sub frame loads.
    // https://searchfox.org/firefox-main/rev/d951c4a19a6958816b35a228ff38fc6ae2c34f13/uriloader/base/nsIWebProgressListener.idl#110-123
    const { STATE_STOP, STATE_IS_WINDOW } = Ci.nsIWebProgressListener;
    const requiredStateFlags = STATE_STOP | STATE_IS_WINDOW;
    if ((stateFlags & requiredStateFlags) !== requiredStateFlags) {
      return;
    }

    if (webProgress?.isTopLevel) {
      return;
    }

    let browsingContext = null;
    try {
      browsingContext = webProgress?.browsingContext;
      if (!browsingContext) {
        return;
      }
    } catch (error) {
      lazy.console.warn(
        "Unable to inspect sub-frame load for Translations.",
        error
      );
      return;
    }

    let subFrameActor = null;
    try {
      subFrameActor =
        browsingContext.currentWindowGlobal?.getActor("Translations");
    } catch (error) {
      lazy.console.warn(
        "Unable to access Translations actor for sub-frame load.",
        error
      );
      return;
    }

    if (!subFrameActor) {
      return;
    }

    subFrameActor
      .#translateSubFrameFromTopLevelLanguagePair(languagePair)
      .catch(error =>
        lazy.console.error("Failed to translate loaded sub frame.", error)
      );
  }

  actorCreated() {
    const browser = this.browsingContext?.top?.embedderElement;
    if (!browser) {
      lazy.console.warn("Actor created for invalid browser element");
      return;
    }

    this.innerWindowId =
      this.browsingContext?.currentWindowGlobal?.innerWindowId ??
      browser.innerWindowID;

    if (!this.isTopLevelActor()) {
      lazy.console.debug("Created sub-frame TranslationsParent actor.", {
        innerWindowId: this.innerWindowId,
      });

      this.languageState = new TranslationsLanguageState(this);

      this.#translateSubFrameFromTopLevelLanguagePair().catch(error =>
        lazy.console.error("Failed to translate sub frame.", error)
      );

      return;
    }

    lazy.console.debug("Created top-level TranslationsParent actor.", {
      innerWindowId: this.innerWindowId,
    });

    const tabState = StatePerTab.getOrCreate(browser);

    const currentUrl = browser.currentURI?.spec;
    const detectedLanguages =
      currentUrl === tabState.url ? tabState.detectedLanguages : null;

    tabState.detectedLanguages = null;
    tabState.url = null;

    this.languageState = new TranslationsLanguageState(this, detectedLanguages);

    this.#boundObserve = this.#observe.bind(this);
    Services.obs.addObserver(
      this.#boundObserve,
      TOPIC_MAYBE_UPDATE_USER_LANG_TAG
    );
    Services.obs.addObserver(
      this.#boundObserve,
      TOPIC_TRANSLATIONS_ENABLED_STATE_CHANGED
    );

    this.#registerFindBarEventListeners(browser);

    if (tabState.translateOnPageReload) {
      // The actor was recreated after a page reload, start the translation.
      const languagePair = tabState.translateOnPageReload;
      tabState.translateOnPageReload = null;

      lazy.console.log(
        `Translating on a page reload from "${lazy.TranslationsUtils.serializeLanguagePair(languagePair)}".`
      );

      this.translate(
        languagePair,
        false // reportAsAutoTranslate
      );

      return;
    }

    const isSelectedTab =
      AppConstants.platform === "android"
        ? browser.docShellIsActive
        : browser === browser.documentGlobal?.gBrowser?.selectedBrowser;

    if (tabState.needsReloadBeforeTranslation && isSelectedTab) {
      tabState.needsReloadBeforeTranslation = false;
      browser.reload();
      return;
    }

    this.languageState.dispatch({ reason: "actor-created" });

    if (TranslationsParent.AIFeature.isEnabled) {
      this.#handleTranslationsEnabled().catch(error =>
        lazy.console.error(
          "Failed to identify languages after actor creation.",
          error
        )
      );
    }
  }

  /**
   * A map of the TranslationModelRecord["id"] to the record of the model in Remote Settings.
   * Used to coordinate the downloads.
   *
   * @type {Map<string, TranslationModelRecord> | null}
   */
  static #translationModelRecords = null;

  /**
   * The records from #translationModelRecords, grouped by their exact source
   * language tag and then by their exact target language tag.
   *
   * @type {WeakMap<Map<string, TranslationModelRecord>, Map<string, Map<string, TranslationModelRecord[]>>>}
   */
  static #translationModelRecordsByLanguage = new WeakMap();

  /**
   * The RemoteSettingsClient that downloads the translation models.
   *
   * @type {RemoteSettingsClient | null}
   */
  static #translationModelsRemoteClient = null;

  /**
   * The RemoteSettingsClient that downloads the wasm binaries.
   *
   * @type {RemoteSettingsClient | null}
   */
  static #translationsWasmRemoteClient = null;

  /**
   * Allows the actor's behavior to be changed when the translations engine is mocked via
   * a dummy RemoteSettingsClient.
   *
   * @type {bool}
   */
  static #isTranslationsEngineMocked = false;

  /**
   * @type {null | boolean}
   */
  static #isTranslationsEngineSupported = null;

  /**
   * An ordered list of preferred languages based on:
   *
   *   1. Most recent target languages
   *   2. Web requested languages
   *   3. App languages
   *   4. OS language
   *
   * This is the composition of #mostRecentTargetLanguages and #userSettingsLanguages
   *
   * @type {null | string[]}
   */
  static #preferredLanguages = null;

  /**
   * An ordered list of the most recently translated-into target languages.
   *
   * @type {null | string[]}
   */
  static #mostRecentTargetLanguages = null;

  /**
   * An ordered list of languages specified in the user's settings based on:
   *
   *   1. Web requested languages
   *   2. App languages
   *   3. OS languages
   *
   * @type {null | string[]}
   */
  static #userSettingsLanguages = null;

  /**
   * The value of navigator.languages.
   *
   * @type {null | Set<string>}
   */
  static #webContentLanguages = null;

  /**
   * A guard to ensure that we initialize static pref observers only once.
   *
   * @type {boolean}
   */
  static #observingPrefs = false;

  /**
   * A dedicated handle to this.#observe.bind(this), which we need to register non-static
   * per-instance observers when the actor is created as well as remove when it is destroyed.
   *
   * @type {Function | null}
   *
   * @see {TranslationsParent.actorCreated}
   * @see {TranslationsParent.didDestroy}
   */
  #boundObserve = null;

  // On a fast connection, 10 concurrent downloads were measured to be the fastest when
  // downloading all of the language files.
  static MAX_CONCURRENT_DOWNLOADS = 10;
  static MAX_DOWNLOAD_RETRIES = 3;

  // The set of hosts that have already been offered for translations.
  static #hostsOffered = new Set();

  // Enable the translations popup offer in tests.
  static testAutomaticPopup = false;

  /**
   * Gecko preference for always translating a language.
   *
   * @type {string}
   */
  static ALWAYS_TRANSLATE_LANGS_PREF = ALWAYS_TRANSLATE_LANGS_PREF;

  /**
   * Gecko preference for never translating a language.
   *
   * @type {string}
   */
  static NEVER_TRANSLATE_LANGS_PREF = NEVER_TRANSLATE_LANGS_PREF;

  /**
   * Telemetry functions for Translations
   *
   * @returns {TranslationsTelemetry}
   */
  static telemetry() {
    return lazy.TranslationsTelemetry;
  }

  /**
   * TODO(Bug 1834306) - Cu.isInAutomation doesn't recognize Marionette and RemoteAgent
   * tests.
   */
  static isInAutomation() {
    return (
      Cu.isInAutomation || lazy.Marionette.running || lazy.RemoteAgent.running
    );
  }

  /**
   * Returns whether the Translations Engine is mocked for testing.
   *
   * @returns {boolean}
   */
  static isTranslationsEngineMocked() {
    return TranslationsParent.#isTranslationsEngineMocked;
  }

  /**
   * Safely retrieves the document URI from the browsing context.
   *
   * @returns {nsIURI | null}
   */
  #getDocumentURIFromContext() {
    if (this.#isDestroyed) {
      return null;
    }

    try {
      const documentURI =
        this.browsingContext?.currentWindowGlobal?.documentURI;
      if (!documentURI) {
        return null;
      }
      return documentURI;
    } catch (error) {
      lazy.console.warn("Unable to access document URI.", error);
      return null;
    }
  }

  /**
   * Safely retrieves the browser element from the browsing context.
   *
   * @returns {MozBrowser | null}
   */
  #getBrowserFromContext() {
    if (this.#isDestroyed) {
      return null;
    }

    try {
      const browser = this.browsingContext?.top?.embedderElement;
      if (!browser) {
        return null;
      }
      return browser;
    } catch (error) {
      lazy.console.warn("Unable to access browser element.", error);
      return null;
    }
  }

  /**
   * Checks if the given document URI matches the currently selected tab.
   *
   * @param {nsIURI} documentURI
   * @param {MozBrowser} browser
   * @returns {boolean}
   */
  #URIMatchesCurrentPage(documentURI, browser) {
    if (this.#isDestroyed) {
      return false;
    }

    if (AppConstants.platform !== "android") {
      try {
        return (
          documentURI?.spec ===
          this.browsingContext?.topChromeWindow?.gBrowser?.selectedBrowser
            ?.documentURI?.spec
        );
      } catch (error) {
        lazy.console.warn("Unable to check current page URI.", error);
        return false;
      }
    }

    // In Android, the active window is the active tab.
    return documentURI?.spec === browser.documentURI?.spec;
  }

  /**
   * Safely retrieves the document principal from the browsing context.
   *
   * @returns {nsIPrincipal | null}
   */
  #getDocumentPrincipalFromContext() {
    if (this.#isDestroyed) {
      return null;
    }

    try {
      const documentPrincipal =
        this.browsingContext?.currentWindowGlobal?.documentPrincipal;
      if (!documentPrincipal) {
        return null;
      }
      return documentPrincipal;
    } catch (error) {
      lazy.console.warn("Unable to access document principal.", error);
      return null;
    }
  }

  /**
   * Builds the page's Translations offer result and acts on it.
   *
   * Keep the offer matrix in sync with:
   * browser/components/translations/tests/browser/browser_translations_full_page_language_id_behavior.js
   */
  async maybeOfferTranslations() {
    if (!this.browsingContext?.currentWindowGlobal) {
      return;
    }

    const langTags = await this.getLangTags();
    if (this.#isDestroyed || !langTags) {
      return;
    }
    if (this.languageState.requestedLanguagePair) {
      // A translation was already requested.
      return;
    }

    const { action, resolvedLangTags } =
      await this.#buildTranslationsOfferInstruction(langTags);
    if (this.#isDestroyed) {
      return;
    }
    if (this.languageState.requestedLanguagePair) {
      // A translation was already requested.
      return;
    }

    this.languageState.detectedLanguages = resolvedLangTags;

    if (action === "hideButton") {
      return;
    }

    if (
      action === "allowOffer" &&
      this.#shouldAutoTranslateResolvedLangTags(resolvedLangTags)
    ) {
      await this.translate(
        {
          sourceLanguage: resolvedLangTags.docLangTag,
          targetLanguage: resolvedLangTags.userLangTag,
        },
        true /* reportAsAutoTranslate */
      );
      return;
    }

    if (action !== "allowOffer" || !lazy.automaticallyPopupPref) {
      return;
    }

    // On Android the BrowserHandler is intermittently not available (for unknown reasons).
    // Check that the component is available before de-lazifying lazy.BrowserHandler.
    if (Cc["@mozilla.org/browser/clh;1"] && lazy.BrowserHandler?.kiosk) {
      // Pop-ups should not be shown in kiosk mode.
      return;
    }

    const documentURI = this.#getDocumentURIFromContext();
    if (!documentURI) {
      return;
    }

    if (
      !resolvedLangTags.docLangTag ||
      !resolvedLangTags.userLangTag ||
      !resolvedLangTags.isDocLangTagSupported
    ) {
      return;
    }

    const browser = this.#getBrowserFromContext();
    if (!browser) {
      return;
    }

    if (
      TranslationsParent.shouldNeverTranslateLanguage(
        resolvedLangTags.docLangTag
      )
    ) {
      return;
    }
    if (this.shouldNeverTranslateSite()) {
      return;
    }

    if (
      lazy.TranslationsUtils.langTagsMatch(
        resolvedLangTags.docLangTag,
        resolvedLangTags.userLangTag
      )
    ) {
      return;
    }

    // Do the host check after the language-identification decision so that the
    // translations popup will update the language correctly.
    let host;
    try {
      host = documentURI?.host;
    } catch {
      // nsIURI.host can throw if the URI scheme doesn't have a host. In this case
      // do not offer a translation.
    }
    if (!host) {
      return;
    }
    if (TranslationsParent.#hostsOffered.has(host)) {
      // This host was already offered a translation.
      return;
    }
    TranslationsParent.#hostsOffered.add(host);

    // Only offer the translation if it's still the current page.
    const isCurrentPage = this.#URIMatchesCurrentPage(documentURI, browser);

    if (
      TranslationsParent.isInAutomation() &&
      !TranslationsParent.testAutomaticPopup
    ) {
      // Do not show the panel in automation, as many tests do not expect this behavior.
      return;
    }

    if (isCurrentPage) {
      /* eslint-disable-next-line no-shadow */
      const { CustomEvent } = browser.documentGlobal;
      browser.dispatchEvent(
        new CustomEvent("TranslationsParent:OfferTranslation", {
          bubbles: true,
        })
      );
    }
  }

  /**
   * Builds the concrete Translations offer instruction for this page.
   *
   * Keep this logic in sync with:
   * browser/components/translations/tests/browser/browser_translations_full_page_language_id_behavior.js
   *
   * @param {LangTags} langTags
   * @returns {Promise<TranslationsOfferInstruction>}
   */
  async #buildTranslationsOfferInstruction(langTags) {
    const htmlLangCandidate = await this.#getHtmlLangCandidate(langTags);
    if (this.#isDestroyed) {
      return this.#createOfferInstructionFromExistingLangTags({
        action: "hideButton",
        langTags,
      });
    }

    const identifiedLangCandidate =
      await this.#getIdentifiedLangCandidate(langTags);
    if (this.#isDestroyed || !identifiedLangCandidate) {
      return this.#createOfferInstructionFromExistingLangTags({
        action: "hideButton",
        langTags,
      });
    }

    const identificationResult = identifiedLangCandidate.identificationResult;
    const conditions = this.#getTranslationsOfferMatrixConditions({
      htmlLangCandidate,
      identifiedLangCandidate,
    });
    const scenario = this.#getTranslationsOfferMatrixScenario(conditions);
    const { outcome } = scenario;
    const { action, sourceCandidate } = outcome;

    let offerInstruction;
    if (sourceCandidate) {
      const sourceLangTag =
        sourceCandidate === "html"
          ? htmlLangCandidate.supportedLangTag
          : identifiedLangCandidate.supportedLangTag;
      offerInstruction = await this.#createOfferInstructionFromSupportedSource({
        action,
        langTags,
        identificationResult,
        sourceLangTag,
      });
    } else {
      offerInstruction = this.#createOfferInstructionFromExistingLangTags({
        action,
        langTags,
        identificationResult,
      });
    }

    lazy.console.log(`Determined offer instruction: "${action}"`, {
      scenario,
      offerInstruction,
    });

    return offerInstruction;
  }

  /**
   * Gets the current page conditions used by the Translations offer matrix.
   *
   * @param {object} options
   * @param {TranslationsOfferLanguageCandidate | null} options.htmlLangCandidate
   * @param {TranslationsOfferIdentifiedLanguageCandidate} options.identifiedLangCandidate
   * @returns {TranslationsOfferMatrixConditions}
   */
  #getTranslationsOfferMatrixConditions({
    htmlLangCandidate,
    identifiedLangCandidate,
  }) {
    const identificationMatchesHtml = lazy.TranslationsUtils.langTagsMatch(
      identifiedLangCandidate.langTag,
      htmlLangCandidate?.langTag
    );

    return {
      htmlStatus: this.#getOfferLanguageStatus(htmlLangCandidate),
      identificationStatus: this.#getOfferLanguageStatus(
        identifiedLangCandidate
      ),
      identificationConfident:
        identifiedLangCandidate.identificationResult.confident,
      identificationMatchesHtml,
    };
  }

  /**
   * Finds the matching scenario in the Translations offer matrix.
   *
   * @param {TranslationsOfferMatrixConditions} currentConditions
   * @returns {TranslationsOfferMatrixScenario}
   */
  #getTranslationsOfferMatrixScenario(currentConditions) {
    const scenario = TranslationsOfferMatrix.find(candidateScenario =>
      TranslationsParent.#offerMatrixConditionsMatch(
        candidateScenario.conditions,
        currentConditions
      )
    );
    if (!scenario) {
      throw new Error("No Translations offer matrix scenario matched.");
    }
    return scenario;
  }

  /**
   * Checks whether offer matrix conditions match the current page conditions.
   *
   * @param {TranslationsOfferMatrixConditions} expectedConditions
   * @param {TranslationsOfferMatrixConditions} currentConditions
   * @returns {boolean}
   */
  static #offerMatrixConditionsMatch(expectedConditions, currentConditions) {
    return (
      (expectedConditions.htmlStatus === undefined ||
        expectedConditions.htmlStatus === currentConditions.htmlStatus) &&
      (expectedConditions.identificationStatus === undefined ||
        expectedConditions.identificationStatus ===
          currentConditions.identificationStatus) &&
      (expectedConditions.identificationConfident === undefined ||
        expectedConditions.identificationConfident ===
          currentConditions.identificationConfident) &&
      (expectedConditions.identificationMatchesHtml === undefined ||
        expectedConditions.identificationMatchesHtml ===
          currentConditions.identificationMatchesHtml)
    );
  }

  /**
   * Converts a candidate into the normalized status used by the offer matrix.
   *
   * @param {TranslationsOfferLanguageCandidate | null} candidate
   * @returns {TranslationsOfferMatrixLanguageStatus}
   */
  #getOfferLanguageStatus(candidate) {
    if (!candidate) {
      return null;
    }

    if (candidate.matchesWebContentLanguage) {
      return "user-language";
    }

    if (candidate.supportedLangTag) {
      return "supported";
    }

    return "unsupported";
  }

  /**
   * Builds a language candidate from the HTML lang attribute for the
   * language-identification decision matrix.
   *
   * @param {LangTags} langTags
   * @returns {Promise<TranslationsOfferLanguageCandidate | null>}
   */
  async #getHtmlLangCandidate(langTags) {
    if (
      !langTags.htmlLangAttribute ||
      !lazy.TranslationsUtils.isLangTagValid(langTags.htmlLangAttribute)
    ) {
      return null;
    }

    return this.#getOfferLanguageCandidate(langTags.htmlLangAttribute);
  }

  /**
   * Ensures language identification has run, then builds the identified
   * language into a language candidate for the decision matrix.
   *
   * @param {LangTags} langTags
   * @returns {Promise<TranslationsOfferIdentifiedLanguageCandidate | null>}
   */
  async #getIdentifiedLangCandidate(langTags) {
    let { identified: identificationResult } = langTags;
    if (!identificationResult) {
      identificationResult = await this.#identifyLanguageFromTextSample();
      if (this.#isDestroyed) {
        return null;
      }
    }

    const candidate = await this.#getOfferLanguageCandidate(
      identificationResult.language
    );
    if (this.#isDestroyed || !candidate) {
      return null;
    }

    return {
      ...candidate,
      identificationResult,
    };
  }

  /**
   * Builds normalized candidate data for a language tag used by the offer matrix.
   *
   * @param {string} langTag
   * @returns {Promise<TranslationsOfferLanguageCandidate | null>}
   */
  async #getOfferLanguageCandidate(langTag) {
    const supportedLangTag =
      await TranslationsParent.findCompatibleSourceLangTag(langTag);
    if (this.#isDestroyed) {
      return null;
    }

    return {
      langTag,
      supportedLangTag,
      matchesWebContentLanguage:
        TranslationsParent.#langTagMatchesWebContentLanguageForOffer(langTag),
    };
  }

  /**
   * Returns whether a language tag matches the web-content language signal
   * used to suppress an automatic translation offer.
   *
   * @param {string} langTag
   * @returns {boolean}
   */
  static #langTagMatchesWebContentLanguageForOffer(langTag) {
    const webContentLanguages = TranslationsParent.getWebContentLanguages();

    if (
      (TranslationsParent.mockedPlatform ?? AppConstants.platform) === "android"
    ) {
      // On Android the Accept-Language list is generated from the app and OS
      // locales rather than being a user-curated list of preferred web-content
      // languages, so only the primary language reliably reflects the user's own
      // language.
      return lazy.TranslationsUtils.langTagsMatch(
        webContentLanguages.values().next().value,
        langTag
      );
    }

    return webContentLanguages
      .keys()
      .some(webContentLangTag =>
        lazy.TranslationsUtils.langTagsMatch(webContentLangTag, langTag)
      );
  }

  /**
   * Creates an offer instruction using a supported source language selected by
   * the offer matrix.
   *
   * @param {object} options
   * @param {TranslationsOfferAction} options.action
   * @param {LangTags} options.langTags
   * @param {DetectionResult} options.identificationResult
   * @param {string} options.sourceLangTag
   * @returns {Promise<TranslationsOfferInstruction>}
   */
  async #createOfferInstructionFromSupportedSource({
    action,
    langTags,
    identificationResult,
    sourceLangTag,
  }) {
    let userLangTag = null;
    const topPreferredLangTag =
      await TranslationsParent.getTopPreferredSupportedToLang({
        excludeLangTags: [sourceLangTag],
      });
    if (this.#isDestroyed) {
      return this.#createOfferInstructionFromExistingLangTags({
        action: "hideButton",
        langTags,
        identificationResult,
      });
    }

    if (
      topPreferredLangTag &&
      !lazy.TranslationsUtils.langTagsMatch(topPreferredLangTag, sourceLangTag)
    ) {
      userLangTag = topPreferredLangTag;
    }

    return {
      action,
      resolvedLangTags: {
        ...langTags,
        identified: identificationResult,
        docLangTag: sourceLangTag,
        userLangTag,
        isDocLangTagSupported: true,
      },
    };
  }

  /**
   * Creates an offer instruction that preserves the existing language state.
   *
   * @param {object} options
   * @param {TranslationsOfferAction} options.action
   * @param {LangTags} options.langTags
   * @param {DetectionResult | null} [options.identificationResult]
   * @returns {TranslationsOfferInstruction}
   */
  #createOfferInstructionFromExistingLangTags({
    action,
    langTags,
    identificationResult = langTags.identified,
  }) {
    return {
      action,
      resolvedLangTags: {
        ...langTags,
        identified: identificationResult,
      },
    };
  }

  /**
   * This is for testing purposes.
   */
  static resetHostsOffered() {
    TranslationsParent.#hostsOffered = new Set();
  }

  /**
   * Returns the word count of the text for a given language.
   *
   * @param {string} langTag - A BCP-47 language tag.
   * @param {string} text - The text for which to count words.
   *
   * @returns {number} - The count of words in the text.
   * @throws If a segmenter could not be created for the given language tag.
   */
  static countWords(langTag, text) {
    const segmenter = new Intl.Segmenter(langTag, { granularity: "word" });
    const segments = Array.from(segmenter.segment(text));
    return segments.filter(segment => segment.isWordLike).length;
  }

  /**
   * Retrieves the Translations actor from the current browser context.
   *
   * @param {object} browser - The browser object from which to get the context.
   *
   * @returns {object} The Translations actor for handling translation actions.
   * @throws {Error} Throws an error if the TranslationsParent actor cannot be found.
   */
  static getTranslationsActor(browser) {
    const actor =
      browser.browsingContext.currentWindowGlobal.getActor("Translations");

    if (!actor) {
      throw new Error("Unable to get the TranslationsParent actor.");
    }
    return actor;
  }

  /**
   * Detect if Wasm SIMD is supported, and cache the value. It's better to check
   * for support before downloading large binary blobs to a user who can't even
   * use the feature. This function also respects mocks and simulating unsupported
   * engines.
   *
   * @returns {boolean}
   */
  static getIsTranslationsEngineSupported() {
    if (lazy.simulateUnsupportedEnginePref) {
      // Use the non-lazy console.log so that the user is always informed as to why
      // the translations engine is not working.
      console.log(
        "Translations: The translations engine is disabled through the pref " +
          '"browser.translations.simulateUnsupportedEngine".'
      );

      // The user is manually testing unsupported engines.
      return false;
    }

    if (TranslationsParent.#isTranslationsEngineMocked) {
      // A mocked translations engine is always supported.
      return true;
    }

    if (TranslationsParent.#isTranslationsEngineSupported === null) {
      TranslationsParent.#isTranslationsEngineSupported = detectSimdSupport();
    }

    return TranslationsParent.#isTranslationsEngineSupported;
  }

  /**
   * Restrict full-page translation offers to only top-level pages with supported schemes.
   *
   * @param {MozBrowser} browser
   * @returns {boolean}
   */
  static isFullPageTranslationsRestrictedForPage(browser) {
    const contentType = browser.documentContentType;
    const scheme = browser.currentURI.scheme;

    if (contentType === "application/pdf") {
      return true;
    }

    switch (scheme) {
      // This list should be kept in sync with the schemes for which the actor
      // may be created, listed in `toolkit/modules/ActorManagerParent.sys.mjs`,
      // with a couple exceptions.
      //
      // The actor itself may be created for `about:blank` or `about:srcdoc` pages
      // so that <iframe> content may correctly participate in the full-page Translation
      // process, but we still do not want to offer translation for those kinds of pages
      // at the top level.
      case "https":
      case "http":
      case "file":
      case "moz-extension": {
        return false;
      }
    }
    return true;
  }

  /**
   * Invalidates the #mostRecentTargetLanguages portion of #preferredLanguages.
   *
   * This means that the next time getPreferredLanguages() is called, it will
   * need to re-fetch the mostRecentTargetLanguages, but it may still use a
   * cached version of userSettingsLanguages.
   *
   * @see {getPreferredLanguages}
   */
  static #invalidateMostRecentTargetLanguages() {
    TranslationsParent.#mostRecentTargetLanguages = null;
    TranslationsParent.#preferredLanguages = null;
    Services.obs.notifyObservers(null, TOPIC_MAYBE_UPDATE_USER_LANG_TAG);
  }

  /**
   * Invalidates the #userSettingsLanguages portion of #preferredLanguages.
   *
   * This means that the next time getPreferredLanguages() is called, it will
   * need to re-fetch the userSettingsLanguages, but it may still use a
   * cached version of mostRecentTargetLanguages.
   *
   * @see {getPreferredLanguages}
   */
  static #invalidateUserSettingsLanguages() {
    TranslationsParent.#webContentLanguages = null;
    TranslationsParent.#userSettingsLanguages = null;
    TranslationsParent.#preferredLanguages = null;
  }

  /**
   * Notifies observers when the Translations feature enabled state changes.
   * Called by ActorManagerParent after the actor has been registered or unregistered,
   * ensuring that actors are available when observers receive the notification.
   *
   * @param {boolean} isEnabled
   */
  static onIsEnabledChanged(isEnabled) {
    Services.obs.notifyObservers(
      null,
      TOPIC_TRANSLATIONS_ENABLED_STATE_CHANGED,
      isEnabled ? "enabled" : "disabled"
    );
  }

  /**
   * Provide a way for tests to override the system locales.
   *
   * @type {null | string[]}
   */
  static mockedSystemLocales = null;

  /**
   * Provide a way for tests to override the platform (as reported by
   * AppConstants.platform), so that platform-specific behavior such as Android's
   * can be exercised from desktop test automation.
   *
   * @type {null | string}
   */
  static mockedPlatform = null;

  /**
   * Returns whether the website language list was saved as empty
   * so that Translations can fall back to the app locale.
   *
   * @returns {boolean}
   */
  static #hasClearedWebsiteLanguages() {
    // Clearing the list writes an empty string to the pref.
    return Services.prefs.getStringPref(ACCEPT_LANGUAGES_PREF, "und") === "";
  }

  /**
   * Returns whether the website language pref has its default value so that
   * Translations can ignore default English fallbacks in non-English app locales.
   *
   * @returns {boolean}
   */
  static #usesDefaultWebsiteLanguages() {
    // The raw pref uses "und" for the default website languages.
    return Services.prefs.getStringPref(ACCEPT_LANGUAGES_PREF, "und") === "und";
  }

  /**
   * The "Accept-Language" values that the localizer or user has indicated for
   * the preferences for the web. https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Accept-Language
   *
   * Note that this preference often has English in the fallback chain, even if the
   * user doesn't actually speak English, and to other languages they potentially do
   * not speak. However, this preference will be used as an indication that a user may
   * prefer this language.
   */
  static getWebContentLanguages() {
    if (!TranslationsParent.#webContentLanguages) {
      TranslationsParent.#webContentLanguages = new Set();

      // LocaleService returns the defaults when the pref has been cleared to empty.
      // In this situation, Translations should explicitly fall back to the app locale,
      // rather than using the default list returned by LocaleService.
      const locales = TranslationsParent.#hasClearedWebsiteLanguages()
        ? []
        : Services.locale.acceptLanguages;

      for (const locale of locales) {
        TranslationsParent.#webContentLanguages.add(
          new Intl.Locale(locale).baseName
        );
      }

      const appLocale = Services.locale.appLocale;
      if (
        TranslationsParent.#usesDefaultWebsiteLanguages() &&
        appLocale !== "en" &&
        !appLocale.startsWith("en-")
      ) {
        // The user hasn't customized their accept languages, this means that English
        // is always provided as a fallback language, even if it is not available.
        for (const locale of TranslationsParent.#webContentLanguages) {
          if (locale === "en" || locale.startsWith("en-")) {
            TranslationsParent.#webContentLanguages.delete(locale);
          }
        }
      }

      if (TranslationsParent.#webContentLanguages.size === 0) {
        // The user has removed all of their web content languages, default to the
        // app locale.
        TranslationsParent.#webContentLanguages.add(
          new Intl.Locale(appLocale).baseName
        );
      }
    }

    return TranslationsParent.#webContentLanguages;
  }

  /**
   * Retrieves the most recently translated-into target languages.
   *
   * This will return a cached value unless #invalidateMostRecentTargetLanguages
   * has been called.
   *
   * @see {#invalidateMostRecentTargetLanguages}
   *
   * @returns {string[]} - An ordered list of the most recent target languages.
   */
  static #getMostRecentTargetLanguages() {
    if (TranslationsParent.#mostRecentTargetLanguages) {
      return TranslationsParent.#mostRecentTargetLanguages;
    }

    // Store the mostRecentTargetLanguage values in reverse order
    // so that the most recently used language is first in the array.
    TranslationsParent.#mostRecentTargetLanguages = [
      ...lazy.mostRecentTargetLanguages,
    ].reverse();

    return TranslationsParent.#mostRecentTargetLanguages;
  }

  /**
   * Returns true if the active user has ever triggered a translation request, otherwise false.
   *
   * @returns {boolean}
   */
  static hasUserEverTranslated() {
    return !!TranslationsParent.#getMostRecentTargetLanguages().length;
  }

  /**
   * Retrieves the user's preferred languages from the settings based on:
   *
   *   1. Web requested languages
   *   2. App languages
   *   3. OS language
   *
   * This will return a cached value unless #invalidateUserSettingsLanguages
   * has been called.
   *
   * @see {#invalidateUserSettingsLanguages}
   *
   * @returns {string[]} - An ordered list of the user's settings languages.
   */
  static #getUserSettingsLanguages() {
    if (TranslationsParent.#userSettingsLanguages) {
      return TranslationsParent.#userSettingsLanguages;
    }

    // The system language could also be a good option for a language to offer the user.
    const osPrefs = Cc["@mozilla.org/intl/ospreferences;1"].getService(
      Ci.mozIOSPreferences
    );
    const systemLocales =
      TranslationsParent.mockedSystemLocales ?? osPrefs.systemLocales;

    // Combine the locales together.
    const userSettingsLocales = new Set([
      ...TranslationsParent.getWebContentLanguages(),
      ...Services.locale.appLocales,
      ...systemLocales,
    ]);

    // Attempt to convert the locales to lang tags. Do not completely trust the
    // values coming from preferences and the OS to have been validated as correct
    // BCP 47 locale identifiers.
    const userSettingsLangTags = new Set();
    for (const locale of userSettingsLocales) {
      try {
        userSettingsLangTags.add(new Intl.Locale(locale).baseName);
      } catch (_) {
        // The locale was invalid, discard it.
      }
    }

    // Convert the Set to an array to indicate that it is an ordered listing of languages.
    TranslationsParent.#userSettingsLanguages = [...userSettingsLangTags];
    return TranslationsParent.#userSettingsLanguages;
  }

  /**
   * Initializes static pref observers exactly once the first time this is called.
   * Does nothing on subsequent calls.
   */
  static ensurePrefObservers() {
    if (TranslationsParent.#observingPrefs) {
      // We have already initialized the observers.
      return;
    }

    /**
     * Observe the website language pref to invalidate the cached languages.
     *
     * @see {TranslationsParent.getWebContentLanguages}
     */
    Services.prefs.addObserver(
      ACCEPT_LANGUAGES_PREF,
      TranslationsParent.#observeStatic
    );

    /**
     * An observer for all other Translations-relevant pref changes.
     */
    Services.obs.addObserver(
      TranslationsParent.#observeStatic,
      TOPIC_TRANSLATIONS_PREF_CHANGED
    );

    /**
     * An observer for if the application locales change.
     */
    Services.obs.addObserver(
      TranslationsParent.#observeStatic,
      TOPIC_APP_LOCALES_CHANGED
    );

    TranslationsParent.#observingPrefs = true;
  }

  /**
   * @param {CustomEvent} event
   */
  handleEvent(event) {
    if (this.#isDestroyed) {
      return;
    }

    const { type } = event;

    switch (type) {
      case "TabFindInitialized": {
        const browser = event.target.linkedBrowser;
        this.#registerFindBarEventListeners(browser);
        break;
      }
      case "SwapDocShells": {
        const newBrowser = event.detail;
        newBrowser.addEventListener(
          "EndSwapDocShells",
          () => {
            this.#registerFindBarEventListeners(newBrowser);
          },
          { once: true }
        );
        break;
      }
      case "findbaropen": {
        this.sendAsyncMessage("Translations:FindBarOpen");
        this.#forEachSubFrameActor(actor => {
          actor.sendAsyncMessage("Translations:FindBarOpen");
        });
        break;
      }
      case "findbarclose": {
        this.sendAsyncMessage("Translations:FindBarClose");
        this.#forEachSubFrameActor(actor => {
          actor.sendAsyncMessage("Translations:FindBarClose");
        });
        break;
      }
    }
  }

  /**
   * Registers event listeners related to the FindBar associated with the current tab.
   *
   * If the FindBar has been initialized, we need to listen for it to open or close.
   * If it hasn't been initialized, we need to listen for it to be initialized.
   *
   * We also ned to handle the SwapDocShells event, in which case we may need to
   * associate with a new FindBar in the new DocShell.
   *
   * @param {any} browser
   */
  #registerFindBarEventListeners(browser) {
    if (AppConstants.platform === "android") {
      return;
    }

    const tabBrowser = browser.getTabBrowser();
    const tab = tabBrowser.getTabForBrowser(browser);
    const findBar = tabBrowser.getCachedFindBar(tab);

    if (findBar) {
      // This tab already has an initialized find bar, so
      // so we can hook up event listeners directly.
      this.#findBar = findBar;
      findBar.addEventListener("findbaropen", this, { capture: true });
      findBar.addEventListener("findbarclose", this, { capture: true });
    } else {
      // Otherwise we need to listen for a find bar to be
      // initialized for this tab, and then we will hook
      // up the event listeners above.
      tab.addEventListener("TabFindInitialized", this, { once: true });
    }

    // Finally, if we swap doc shells, we will need to update
    // which find bar the TranslationsParent actor is bound to.
    browser.addEventListener("SwapDocShells", this, { capture: true });
  }

  /**
   * Removes all event listeners associated with the FindBar in this tab.
   */
  #removeFindBarEventListeners() {
    if (AppConstants.platform === "android") {
      return;
    }

    if (this.#findBar) {
      this.#findBar.removeEventListener("findbaropen", this);
      this.#findBar.removeEventListener("findbarclose", this);
      this.#findBar = null;
      return;
    }

    // This tab has not initialized a find bar yet, so
    // we need to remove our event listener that will
    // register the other find-bar listeners when it does.
    const browser = this.#getBrowserFromContext();
    if (!browser) {
      return;
    }

    const tabBrowser = browser.getTabBrowser();
    const tab = tabBrowser.getTabForBrowser(browser);

    tab.removeEventListener("TabFindInitialized", this);
    browser.removeEventListener("SwapDocShells", this);
  }

  /**
   * Observes notifications from a given subject, handling them according to the topic.
   *
   * @param {nsISupports} subject
   * @param {string} topic
   * @param {string} data
   *
   * @see {nsIObserver}
   */
  #observe(subject, topic, data) {
    lazy.console.debug(this.#observe.name, { subject, topic, data });

    switch (topic) {
      case TOPIC_MAYBE_UPDATE_USER_LANG_TAG: {
        this.#maybeUpdateUserLangTag();
        break;
      }
      case TOPIC_TRANSLATIONS_ENABLED_STATE_CHANGED: {
        if (TranslationsParent.AIFeature.isEnabled) {
          this.#handleTranslationsEnabled().catch(error =>
            lazy.console.error(
              "Failed to identify languages after feature enable.",
              error
            )
          );
        }

        this.languageState?.dispatch({
          reason: "feature-enabled-state-changed",
        });
        break;
      }
      default: {
        lazy.console.error(
          `Unexpected topic observed by TranslationsParent actor: '${topic}'`
        );
      }
    }
  }

  /**
   * A static observer method that listens for changes to preferences and other
   * Translations-relevant settings, invalidating caches or reacting to changes
   * as needed.
   *
   * @param {nsISupports} subject
   * @param {string} topic
   * @param {string} data
   *
   * @see {nsIObserver}
   */
  static #observeStatic(subject, topic, data) {
    lazy.console.debug(TranslationsParent.#observeStatic.name, {
      subject,
      topic,
      data,
    });
    switch (topic) {
      case TOPIC_APP_LOCALES_CHANGED: {
        TranslationsParent.#invalidateUserSettingsLanguages();
        break;
      }
      case TOPIC_NS_PREF_CHANGED: {
        switch (data) {
          case ACCEPT_LANGUAGES_PREF: {
            TranslationsParent.#invalidateUserSettingsLanguages();
            break;
          }
        }
        break;
      }
      case TOPIC_TRANSLATIONS_PREF_CHANGED: {
        switch (data) {
          case USE_LEXICAL_SHORTLIST_PREF: {
            // This is an extreme edge case where someone would flip the useLexicalShortlist
            // pref during an active translation. Most people will not be flipping this pref
            // at all, much less during a translation. But if it does happen, we should destroy
            // the current engine to be rebuilt with the new configuration.
            lazy.EngineProcess.destroyTranslationsEngine()
              .catch(error => lazy.console.error(error))
              .finally(TranslationsParent.#invalidateTranslationModelRecords);

            break;
          }
          case MOST_RECENT_TARGET_LANGS_PREF: {
            TranslationsParent.#invalidateMostRecentTargetLanguages();
          }
        }
        break;
      }
      default: {
        lazy.console.error(
          `Unexpected topic observed by TranslationsParent: '${topic}'`
        );
      }
    }
  }

  /**
   * Updates the user's language tag if it has changed from the current.
   */
  #maybeUpdateUserLangTag() {
    if (!this.languageState) {
      return;
    }
    const docLangTag = this.languageState.detectedLanguages?.docLangTag;
    const langTag = TranslationsParent.getPreferredLanguages({
      excludeLangTags: docLangTag ? [docLangTag] : [],
    })[0];
    this.languageState.maybeUpdateUserLangTag(langTag);
  }

  /**
   * An ordered list of preferred languages based on:
   *
   *   1. Most recent target languages
   *   2. Web requested languages
   *   3. App languages
   *   4. OS language
   *
   * @param {object} options
   * @param {string[]} [options.excludeLangTags] - BCP-47 language tags to intentionally exclude.
   *
   * @returns {string[]}
   */
  static getPreferredLanguages({ excludeLangTags } = {}) {
    if (TranslationsParent.#preferredLanguages) {
      return TranslationsParent.#preferredLanguages.filter(
        langTag =>
          !excludeLangTags?.some(langTagToExclude =>
            lazy.TranslationsUtils.langTagsMatch(langTagToExclude, langTag)
          )
      );
    }

    TranslationsParent.ensurePrefObservers();

    const preferredLanguages = new Set([
      ...TranslationsParent.#getMostRecentTargetLanguages(),
      ...TranslationsParent.#getUserSettingsLanguages(),
    ]);

    // Convert the Set to an array to indicate that it is an ordered listing of languages.
    TranslationsParent.#preferredLanguages = [...preferredLanguages];

    return TranslationsParent.#preferredLanguages.filter(
      langTag =>
        !excludeLangTags?.some(langTagToExclude =>
          lazy.TranslationsUtils.langTagsMatch(langTagToExclude, langTag)
        )
    );
  }

  /**
   * Requests a new translations port.
   *
   * @param {LanguagePair} languagePair
   * @param {TranslationsParent} [translationsParent] - A TranslationsParent actor instance.
   *   NOTE: This value should be provided only if your port is associated with Full Page Translations.
   *   This will associate this translations port with the TranslationsParent actor instance, which will mean that changes
   *   in the translation state will affect the state of the Full-Page Translations UI, e.g. the URL-bar Translations button.
   *
   * @returns {Promise<MessagePort | undefined>} The port for communication with the translation engine, or undefined on failure.
   */
  static async requestTranslationsPort(languagePair, translationsParent) {
    let translationsEngineParent;
    try {
      translationsEngineParent =
        await lazy.EngineProcess.getTranslationsEngineParent();
    } catch (error) {
      lazy.console.error("Failed to get the translation engine process", error);
      return undefined;
    }

    if (translationsParent) {
      // NOTE: It's OK if this overrides an existing engine actor reference, as
      // only one TranslationsEngineParent instance may be active at a time.
      translationsParent.engineActor = translationsEngineParent;
    }

    // The MessageChannel will be used for communicating directly between the content
    // process and the engine's process.
    const { port1, port2 } = new MessageChannel();
    translationsEngineParent.startTranslation(
      languagePair,
      port1,
      translationsParent
    );

    return port2;
  }

  async receiveMessage({ name }) {
    if (this.#isDestroyed) {
      return undefined;
    }

    switch (name) {
      case "Translations:RequestPort": {
        if (!this.languageState) {
          lazy.console.error(
            "A port was requested but the actor was not fully initialized"
          );
          return undefined;
        }
        const { requestedLanguagePair } = this.languageState;
        if (!requestedLanguagePair) {
          lazy.console.error(
            "A port was requested but no language pair was previously requested"
          );
          return undefined;
        }

        if (this.#isDestroyed) {
          // This actor was already destroyed.
          return undefined;
        }

        if (!this.innerWindowId) {
          throw new Error(
            "The innerWindowId for the TranslationsParent was not available."
          );
        }

        const port = await TranslationsParent.requestTranslationsPort(
          requestedLanguagePair,
          this
        );

        if (this.#isDestroyed) {
          return undefined;
        }

        if (!port) {
          lazy.console.error(
            `Failed to create a translations port for language pair: ${lazy.TranslationsUtils.serializeLanguagePair(requestedLanguagePair)}`
          );
          return undefined;
        }

        this.sendAsyncMessage(
          "Translations:AcquirePort",
          { port },
          [port] // Mark the port as transferable.
        );

        return undefined;
      }
      case "Translations:ReportFirstVisibleChange": {
        if (this.isTopLevelActor()) {
          if (this.languageState) {
            this.languageState.hasVisibleChange = true;
          }
          return undefined;
        }

        const topLevelActor = this.#getTopLevelTranslationsActor();
        if (topLevelActor?.languageState) {
          topLevelActor.languageState.hasVisibleChange = true;
        }
        return undefined;
      }
    }
    return undefined;
  }

  /**
   * Retrieves the payload required to construct the TranslationsEngine for the given language pair.
   *
   * @param {LanguagePair} languagePair
   *
   * @returns {Promise<TranslationsEnginePayload>}
   */
  static async getTranslationsEnginePayload(languagePair) {
    const wasmStartTime = ChromeUtils.now();
    const bergamotWasmBlobPromise = TranslationsParent.#getBergamotWasmBlob();
    bergamotWasmBlobPromise
      .then(() => {
        ChromeUtils.addProfilerMarker(
          "TranslationsParent",
          { innerWindowId: this.innerWindowId, startTime: wasmStartTime },
          "Loading bergamot wasm array buffer"
        );
      })
      .catch(() => {
        // Do nothing.
      });

    const modelStartTime = ChromeUtils.now();

    /** @type {TranslationModelPayload[]} */
    const translationModelPayloads = [];
    const { sourceLanguage, targetLanguage, sourceVariant, targetVariant } =
      languagePair;
    if (sourceLanguage === PIVOT_LANGUAGE) {
      translationModelPayloads.push(
        await TranslationsParent.getTranslationModelPayload(
          sourceLanguage,
          targetLanguage,
          targetVariant
        )
      );
    } else if (targetLanguage === PIVOT_LANGUAGE) {
      translationModelPayloads.push(
        await TranslationsParent.getTranslationModelPayload(
          sourceLanguage,
          targetLanguage,
          sourceVariant
        )
      );
    } else {
      // No matching model was found, try to pivot between English.
      translationModelPayloads.push(
        ...(await Promise.all([
          TranslationsParent.getTranslationModelPayload(
            sourceLanguage,
            PIVOT_LANGUAGE,
            sourceVariant
          ),
          TranslationsParent.getTranslationModelPayload(
            PIVOT_LANGUAGE,
            targetLanguage,
            targetVariant
          ),
        ]))
      );
    }

    ChromeUtils.addProfilerMarker(
      "TranslationsParent",
      { innerWindowId: this.innerWindowId, startTime: modelStartTime },
      "Loading translation model files"
    );

    const bergamotWasmBlob = await bergamotWasmBlobPromise;

    return {
      bergamotWasmBlob,
      bergamotWasmArrayBuffer: null,
      translationModelPayloads,
      isMocked: TranslationsParent.#isTranslationsEngineMocked,
    };
  }

  /**
   * Returns true if translations should auto-translate from the given
   * language, otherwise returns false.
   *
   * @param {LangTags} langTags
   * @returns {boolean}
   */
  #maybeAutoTranslate(langTags) {
    const browser = this.#getBrowserFromContext();
    if (!browser) {
      return false;
    }

    const tabState = StatePerTab.getOrCreate(browser);
    if (tabState.skipAutoTranslate) {
      // The user clicked the restore button. Respect it for one page load.
      tabState.skipAutoTranslate = false;

      // Skip this auto-translation.
      return false;
    }

    return TranslationsParent.shouldAlwaysTranslateLanguage(langTags);
  }

  /**
   * Creates a lookup key that is unique to each sourceLanguage-targetLanguage pair.
   *
   * @param {string} sourceLanguage
   * @param {string} targetLanguage
   * @param {string} [variant]
   * @returns {string}
   */
  static nonPivotKey(sourceLanguage, targetLanguage, variant) {
    return variant
      ? `${sourceLanguage},${targetLanguage},${variant}`
      : `${sourceLanguage},${targetLanguage}`;
  }

  /**
   * The cached language pairs.
   *
   * @type {Promise<Array<LanguagePair>> | null}
   */
  static #languagePairs = null;

  /**
   * The resolved value of the cached language pairs, once they have loaded.
   *
   * @type {Array<NonPivotLanguagePair> | null}
   */
  static #resolvedLanguagePairs = null;

  /**
   * Clears the cached list of language pairs, notifying observers that the
   * available language pairs have changed.
   */
  static #invalidateLanguagePairs() {
    TranslationsParent.#languagePairs = null;
    TranslationsParent.#resolvedLanguagePairs = null;
    Services.obs.notifyObservers(null, "translations:language-pairs-changed");
  }

  /**
   * Clears the cached translation model records.
   */
  static #invalidateTranslationModelRecords() {
    TranslationsParent.#translationModelRecords = null;
    Services.obs.notifyObservers(null, "translations:model-records-changed");
  }

  /**
   * Get the list of language pairs supported by the translations engine.
   *
   * @returns {Promise<Array<NonPivotLanguagePair>>}
   */
  static getNonPivotLanguagePairs() {
    if (!TranslationsParent.#languagePairs) {
      const languagePairsPromise =
        TranslationsParent.#getTranslationModelRecords().then(records => {
          const languagePairMap = new Map();

          for (const {
            sourceLanguage,
            targetLanguage,
            variant,
          } of records.values()) {
            const key = TranslationsParent.nonPivotKey(
              sourceLanguage,
              targetLanguage,
              variant
            );
            if (!languagePairMap.has(key)) {
              languagePairMap.set(key, {
                sourceLanguage,
                targetLanguage,
                variant,
              });
            }
          }
          const languagePairs = Array.from(languagePairMap.values());
          // Only store these pairs if this is still the current fetch. If
          // #invalidateLanguagePairs() ran while it was in progress, these
          // pairs may be out of date.
          if (TranslationsParent.#languagePairs === languagePairsPromise) {
            TranslationsParent.#resolvedLanguagePairs = languagePairs;
          }
          return languagePairs;
        });
      TranslationsParent.#languagePairs = languagePairsPromise;
      TranslationsParent.#languagePairs.catch(() => {
        TranslationsParent.#invalidateLanguagePairs();
      });
    }
    return TranslationsParent.#languagePairs;
  }

  /**
   * Get the list of languages and their display names, sorted by their display names.
   * This is more expensive of a call than getNonPivotLanguagePairs since the display
   * names are looked up.
   *
   * This is all of the information needed to render dropdowns for translation
   * language selection.
   *
   * @returns {Promise<SupportedLanguages>}
   */
  static async getSupportedLanguages() {
    await chaosMode(1 / 4);
    const languagePairs = await TranslationsParent.getNonPivotLanguagePairs();

    /** @type {Set<string>} */
    const sourceLanguageKeys = new Set();
    /** @type {Set<string>} */
    const targetLanguageKeys = new Set();

    for (const { sourceLanguage, targetLanguage, variant } of languagePairs) {
      if (sourceLanguage === PIVOT_LANGUAGE) {
        // Ignore variants for the pivot language, as every variant targets English.
        sourceLanguageKeys.add(PIVOT_LANGUAGE);
      } else {
        sourceLanguageKeys.add(
          variant ? `${sourceLanguage},${variant}` : sourceLanguage
        );
      }
      targetLanguageKeys.add(
        variant ? `${targetLanguage},${variant}` : targetLanguage
      );
    }

    // Build a map of the langTag to the display name.
    /** @type {Map<string, string>} */
    const displayNames = new Map();
    {
      const languageDisplayNames =
        TranslationsParent.createLanguageDisplayNames();

      for (const langTagSet of [sourceLanguageKeys, targetLanguageKeys]) {
        for (const langTagKey of langTagSet) {
          const [langTag] = langTagKey.split(",");
          if (displayNames.has(langTag)) {
            continue;
          }
          displayNames.set(langTag, languageDisplayNames.of(langTag));
        }
      }
    }

    const addDisplayName = langTagKey => {
      const [langTag, variant] = langTagKey.split(",");
      let displayName = displayNames.get(langTag);
      if (variant) {
        // Right now if there is a variant always append the variant name, but in the
        // future it might be a good idea to not show the variant name if there is only
        // 1 variant for a language. For now this is only developer facing. This is also
        // why Fluent isn't used here, as it's not exposed to end users.
        //
        // The display needs to work with languages that use script tags,
        // e.g. "Chinese (Traditional) - base".
        //      "Spanish - decoder-bigger-embeddings".
        displayName = `${displayName} - ${variant}`;
      }
      return { langTag, variant, langTagKey, displayName };
    };

    const sort = (a, b) => a.displayName.localeCompare(b.displayName);

    return {
      languagePairs,
      sourceLanguages: Array.from(sourceLanguageKeys.keys())
        .map(addDisplayName)
        .sort(sort),
      targetLanguages: Array.from(targetLanguageKeys.keys())
        .map(addDisplayName)
        .sort(sort),
    };
  }

  /**
   * Create a unique list of languages, sorted by the display name.
   *
   * @param {object} supportedLanguages
   * @returns {Array<{ langTag: string, displayName: string}>}
   */
  static getLanguageList(supportedLanguages) {
    const displayNames = new Map();
    for (const languages of [
      supportedLanguages.sourceLanguages,
      supportedLanguages.targetLanguages,
    ]) {
      for (const { langTag, displayName } of languages) {
        displayNames.set(langTag, displayName);
      }
    }

    const appLangTag = Services.locale.appLocale;
    for (const langTag of displayNames.keys()) {
      if (lazy.TranslationsUtils.langTagsMatch(langTag, appLangTag)) {
        displayNames.delete(langTag);
        break;
      }
    }

    // Sort the list of languages by the display names.
    return [...displayNames.entries()]
      .map(([langTag, displayName]) => ({
        langTag,
        displayName,
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  /**
   * Creates and retrieves an `Intl.DisplayNames` object for displaying languages
   * in translation-related user interfaces across the browser.
   *
   * @param {Record<string, string>} [options={}]
   *  - Optional parameters to customize the display of language names.
   * @param {string} [options.fallback="code"]
   *  - Determines the behavior when a language display name is unavailable:
   *    "code": Fallback to the language code.
   *    "none": No fallback; return `undefined`.
   * @param {string} [options.languageDisplay="standard"]
   *  - Specifies how to display the language names:
   *    "standard": Display the standard form of the language name e.g. "Chinese (Simplified)"
   *    "dialect": Display the dialect form if available e.g. "Simplified Chinese"
   *
   * @returns {Intl.DisplayNames}
   *   An `Intl.DisplayNames` object configured to format language names according to the given options.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DisplayNames
   */
  static createLanguageDisplayNames({
    fallback = "code",
    languageDisplay = "standard",
  } = {}) {
    return new Services.intl.DisplayNames(Services.locale.appLocale, {
      type: "language",
      languageDisplay,
      fallback,
    });
  }

  /**
   * Handles records that were deleted in a Remote Settings "sync" event by
   * attempting to delete any previously downloaded attachments that are
   * associated with the deleted records.
   *
   * @param {RemoteSettingsClient} client
   *  - The Remote Settings client for which to handle deleted records.
   * @param {TranslationsRecord[]} deletedRecords
   *  - The list of records that were deleted from the client's database.
   */
  static async #handleDeletedRecords(client, deletedRecords) {
    // Attempt to delete any downloaded attachments that are associated with deleted records.
    const failedDeletions = [];
    await Promise.all(
      deletedRecords.map(async record => {
        try {
          await TranslationsAttachment.deleteIfMatching(client, record);
        } catch (error) {
          failedDeletions.push({ record, error });
        }
      })
    );

    // Report deletion failures if any occurred.
    if (failedDeletions.length) {
      lazy.console.warn(
        'Remote Settings "sync" event failed to delete attachments for deleted records.'
      );
      for (const { record, error } of failedDeletions) {
        lazy.console.error(
          `Failed to delete attachment for deleted record ${record.name}: ${error}`
        );
      }
    }
  }

  /**
   * Updates only attachments that were previously downloaded. If a replacement
   * fails, the cleanup that follows this sync preserves the previous download.
   *
   * @param {RemoteSettingsClient} client
   * @param {{old: TranslationsRecord, new: TranslationsRecord}[]} updatedRecords
   * @returns {Promise<void>}
   */
  static async #handleUpdatedRecords(client, updatedRecords) {
    await Promise.all(
      updatedRecords.map(async update => {
        try {
          await TranslationsAttachment.updateDownloaded(client, update);
        } catch (error) {
          lazy.console.error(
            `Failed to replace attachment for updated record ${update.new.name}.`,
            error
          );
        }
      })
    );
  }

  /**
   * Handles the "sync" event for the Translations Models Remote Settings collection.
   * This is called whenever models are created, updated, or deleted from the Remote Settings database.
   *
   * @param {object} event - The sync event.
   * @param {object} event.data - The data associated with the sync event.
   * @param {TranslationModelRecord[]} event.data.created
   *  - The list of Remote Settings records that were created in the sync event.
   * @param {{old: TranslationModelRecord, new: TranslationModelRecord}[]} event.data.updated
   *  - The list of Remote Settings records that were updated in the sync event.
   * @param {TranslationModelRecord[]} event.data.deleted
   *  - The list of Remote Settings records that were deleted in the sync event.
   */
  static async #handleTranslationsModelsSync({
    data: { created, updated, deleted },
  }) {
    const client = TranslationsParent.#translationModelsRemoteClient;
    if (!client) {
      lazy.console.error(
        "Translations models client was not present when receiving a sync event."
      );
      return;
    }

    // Invalidate cached data.
    syncStateByClient.set(client, {
      currentRecords: new WeakSet(),
      recordIdsWithFailedReplacements: new Set(),
    });
    TranslationsParent.#invalidateLanguagePairs();
    TranslationsParent.#invalidateTranslationModelRecords();

    lazy.console.log(
      `Remote Settings "sync" event for language-model records`,
      {
        created,
        updated,
        deleted,
      }
    );

    await Promise.all([
      TranslationsParent.#handleUpdatedRecords(client, updated),
      TranslationsParent.#handleDeletedRecords(client, deleted),
    ]);

    await TranslationsParent.#pruneAttachments(client, "languageModels");
  }

  /**
   * Handles the "sync" event for the Translations WASM Remote Settings collection.
   * This is called whenever models are created, updated, or deleted from the Remote Settings database.
   *
   * @param {object} event - The sync event.
   * @param {object} event.data - The data associated with the sync event.
   * @param {WasmRecord[]} event.data.created
   *  - The list of Remote Settings records that were created in the sync event.
   * @param {{old: WasmRecord, new: WasmRecord}[]} event.data.updated
   *  - The list of Remote Settings records that were updated in the sync event.
   * @param {WasmRecord[]} event.data.deleted
   *  - The list of Remote Settings records that were deleted in the sync event.
   */
  static async #handleTranslationsWasmSync({
    data: { created, updated, deleted },
  }) {
    const client = TranslationsParent.#translationsWasmRemoteClient;
    if (!client) {
      lazy.console.error(
        "Translations WASM client was not present when receiving a sync event."
      );
      return;
    }

    lazy.console.log(`Remote Settings "sync" event for WASM records`, {
      created,
      updated,
      deleted,
    });

    // Invalidate cached data.
    syncStateByClient.set(client, {
      currentRecords: new WeakSet(),
      recordIdsWithFailedReplacements: new Set(),
    });
    TranslationsParent.#bergamotWasmRecordPromise = null;

    await Promise.all([
      TranslationsParent.#handleUpdatedRecords(client, updated),
      TranslationsParent.#handleDeletedRecords(client, deleted),
    ]);

    await TranslationsParent.#pruneAttachments(client, "bergamotWasm");
  }

  /**
   * Lazily initializes the RemoteSettingsClient for the language models.
   *
   * @returns {RemoteSettingsClient}
   */
  static #getTranslationModelsRemoteClient() {
    if (TranslationsParent.#translationModelsRemoteClient) {
      return TranslationsParent.#translationModelsRemoteClient;
    }

    /** @type {RemoteSettingsClient} */
    const client = lazy.RemoteSettings(
      lazy.TranslationsUtils.translationsModelsCollectionName
    );
    TranslationsParent.#translationModelsRemoteClient = client;
    client.on("sync", TranslationsParent.#handleTranslationsModelsSync);

    Services.tm.idleDispatchToMainThread(() => {
      TranslationsParent.#pruneAttachments(client, "languageModels");
    });

    return client;
  }

  /**
   * Retrieves the maximum compatible major version of each record in the RemoteSettingsClient.
   *
   * If the client contains two different-version copies of the same record (e.g. 1.0 and 1.1)
   * then only the 1.1-version record will be returned in the resulting collection.
   *
   * @param {RemoteSettingsClient} remoteSettingsClient
   * @param {object} [options]
   *   @param {object} [options.filters={}]
   *     The filters to apply when retrieving the records from RemoteSettings.
   *     Filters should correspond to properties on the RemoteSettings records themselves.
   *     For example, A filter to retrieve only records with a `sourceLanguage` value of "en" and a `targetLanguage` value of "es":
   *     { filters: { sourceLanguage: "en", targetLanguage: "es" } }
   *   @param {number} options.minSupportedMajorVersion
   *     The minimum major record version that is supported in this build of Firefox.
   *   @param {number} options.maxSupportedMajorVersion
   *     The maximum major record version that is supported in this build of Firefox.
   *   @param {Function} [options.lookupKey=(record => record.name)]
   *     The function to use to extract a lookup key from each record.
   *     This function should take a record as input and return a string that represents the lookup key for the record.
   *     For most record types, the name (default) is sufficient, however if a collection contains records with
   *     non-unique name values, it may be necessary to provide an alternative function here.
   * @returns {Promise<Array<TranslationsRecord>>}
   */
  static async getMaxSupportedVersionRecords(
    remoteSettingsClient,
    {
      filters = {},
      minSupportedMajorVersion,
      maxSupportedMajorVersion,
      lookupKey = record => record.name,
    } = {}
  ) {
    if (!minSupportedMajorVersion || !maxSupportedMajorVersion) {
      throw new Error(
        "A minimum and maximum major version must be specified to retrieve records."
      );
    }
    try {
      await chaosMode(1 / 4);
    } catch (_error) {
      // Simulate an error by providing empty records.
      return [];
    }

    // A sync during the read must invalidate the records we are about to select.
    const syncState = syncStateByClient.get(remoteSettingsClient);
    const retrievedRecords = await remoteSettingsClient.get({
      // Pull the records from the network if empty.
      syncIfEmpty: true,
      // Do not load the JSON dump if it is newer.
      //
      // The JSON dump comes from the Prod RemoteSettings channel
      // so we shouldn't ever have an issue with the Prod server
      // being older than the JSON dump itself (this is good).
      //
      // However, setting this to true will prevent us from
      // testing RemoteSettings on the Dev and Stage
      // environments if they happen to be older than the
      // most recent JSON dump from Prod.
      loadDumpIfNewer: false,
      // Don't verify the signature if the client is mocked.
      verifySignature: VERIFY_SIGNATURES_FROM_FS,
      // Apply any filters for retrieving the records.
      filters,
    });

    // Create a mapping to only the max version of each record discriminated by
    // the result of the lookupKey() function.
    const keyToRecord = new Map();

    for (const record of retrievedRecords) {
      const key = lookupKey(record);
      const existing = keyToRecord.get(key);

      if (!record.version) {
        lazy.console.error(record);
        throw new Error("Expected the record to have a version.");
      }
      if (
        TranslationsParent.isBetterRecordVersion(
          minSupportedMajorVersion,
          maxSupportedMajorVersion,
          record.version,
          existing?.version
        )
      ) {
        keyToRecord.set(key, record);
        syncState?.currentRecords.add(record);
      }
    }

    return Array.from(keyToRecord.values());
  }

  /**
   * Determines if the contending record version is a better record version than the current best record version.
   *
   * For the contending version to be considered better, it must fall within the supported-version range and be
   * a larger version than the current best version (if a current best version is provided).
   *
   * @param {number} minSupportedMajorVersion - The minimum major record version that is supported in this build of Firefox.
   * @param {number} maxSupportedMajorVersion - The maximum major record version that is supported in this build of Firefox.
   * @param {string} contendingVersion - The version of the contending record that is actively being evaluated.
   * @param {string} [currentBestVersion] - The version of a previously encountered record that is currently best.
   */
  static isBetterRecordVersion(
    minSupportedMajorVersion,
    maxSupportedMajorVersion,
    contendingVersion,
    currentBestVersion
  ) {
    return (
      // Check that the contending version is within range of the minimum major version.
      Services.vc.compare(
        `${minSupportedMajorVersion}.0a`,
        contendingVersion
      ) <= 0 &&
      // Check that the contending version is within range of the maximum major version.
      Services.vc.compare(
        `${maxSupportedMajorVersion + 1}.0a`,
        contendingVersion
      ) > 0 &&
      // Check that the new record greater than the current best version.
      (!currentBestVersion ||
        Services.vc.compare(currentBestVersion, contendingVersion) < 0)
    );
  }

  /**
   * Lazily initializes the model records, and returns the cached ones if they
   * were already retrieved. The key of the returned `Map` is the record id.
   *
   * @returns {Promise<Map<string, TranslationModelRecord>>}
   */
  static async #getTranslationModelRecords() {
    if (TranslationsParent.#translationModelRecords) {
      return TranslationsParent.#translationModelRecords;
    }

    TranslationsParent.ensurePrefObservers();

    // Load the models. If no data is present, then there will be an initial sync.
    // Rely on Remote Settings for the syncing strategy for receiving updates.
    lazy.console.log(`Getting remote language models.`);
    const now = Date.now();

    const client = TranslationsParent.#getTranslationModelsRemoteClient();
    const hasCollectionSynced =
      TranslationsParent.#createCollectionSyncCheck(client);

    /** @type {TranslationModelRecord[]} */
    const maxSupportedVersionRecords =
      await TranslationsParent.getMaxSupportedVersionRecords(client, {
        minSupportedMajorVersion:
          TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MIN,
        maxSupportedMajorVersion:
          TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MAX,
        // Names in this collection are not unique, so we are appending the languagePairKey
        // to guarantee uniqueness.
        lookupKey: record =>
          `${record.name}${TranslationsParent.nonPivotKey(
            record.sourceLanguage,
            record.targetLanguage,
            record.variant
          )}`,
      });

    if (hasCollectionSynced()) {
      return TranslationsParent.#getTranslationModelRecords();
    }

    if (maxSupportedVersionRecords.length === 0) {
      throw new Error("Unable to retrieve the translation models.");
    }

    // Filter out language pairs that do not have pivot coverage.
    const pivotFilteredRecords =
      TranslationsParent.#ensureLanguagePairsHavePivots(
        maxSupportedVersionRecords
      );

    // Exclude the lexical shortlist records based on the pref configuration.
    const lexFilteredRecords = lazy.useLexicalShortlist
      ? pivotFilteredRecords
      : pivotFilteredRecords.filter(r => r.fileType !== "lex");

    // For each language-pair key, find the version of the "model" file-type record
    // and discard records that do not match that version exactly.
    const versionFilteredRecords =
      TranslationsParent.#filterByModelVersion(lexFilteredRecords);

    // Build a final mapping of id to record.
    const records = new Map();
    for (const record of versionFilteredRecords) {
      records.set(record.id, record);
    }

    const duration = (Date.now() - now) / 1000;
    lazy.console.log(
      `Remote language models loaded in ${duration} seconds.`,
      records
    );

    TranslationsParent.#translationModelRecords = records;
    return records;
  }

  /**
   * Returns a function that checks whether the collection has synced since
   * the function was created.
   *
   * @param {RemoteSettingsClient} client
   * @returns {() => boolean}
   */
  static #createCollectionSyncCheck(client) {
    const initialSyncState = syncStateByClient.get(client);

    return () => initialSyncState !== syncStateByClient.get(client);
  }

  /** @type {KeyedAsyncQueue<RemoteSettingsClient>} */
  static #pruneQueue = new KeyedAsyncQueue();

  /**
   * Reclaims outdated downloads after initialization or a collection update.
   *
   * @param {RemoteSettingsClient} client
   * @param {"languageModels" | "bergamotWasm"} collectionType
   * @returns {Promise<void>}
   */
  static #pruneAttachments(client, collectionType) {
    return TranslationsParent.#pruneQueue.enqueue(client, async () => {
      const results = await Promise.allSettled([
        TranslationsParent.#pruneOutdatedAttachments(client, collectionType),
        ...RETIRED_COLLECTION_NAMES[collectionType].map(collectionName =>
          TranslationsParent.#pruneRetiredCollection(collectionName)
        ),
      ]);

      for (const result of results) {
        if (result.status === "rejected") {
          lazy.console.error(
            "Failed to prune translation attachments.",
            result.reason
          );
        }
      }
    });
  }

  /**
   * Finds the latest compatible release for each language pair and variant
   * or for Bergamot. The model file determines the version of its bundle.
   *
   * @param {TranslationsRecord[]} records
   * @param {"languageModels" | "bergamotWasm"} collectionType
   * @returns {CompatibleAttachmentVersions}
   */
  static #getLatestCompatibleVersions(records, collectionType) {
    const isPruningLanguageModels = collectionType === "languageModels";
    const minSupportedMajorVersion = isPruningLanguageModels
      ? TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MIN
      : TranslationsParent.BERGAMOT_MAJOR_VERSION;
    const maxSupportedMajorVersion = isPruningLanguageModels
      ? TranslationsParent.LANGUAGE_MODEL_MAJOR_VERSION_MAX
      : TranslationsParent.BERGAMOT_MAJOR_VERSION;

    const latestCompatibleVersionByKey = new Map();

    const getRecordKey = record =>
      isPruningLanguageModels
        ? TranslationsParent.nonPivotKey(
            record.sourceLanguage,
            record.targetLanguage,
            record.variant
          )
        : record.name;

    for (const record of records) {
      const determinesVersion = isPruningLanguageModels
        ? record.fileType === "model"
        : record.name === "bergamot-translator";

      if (!determinesVersion) {
        continue;
      }

      const recordKey = getRecordKey(record);

      if (
        TranslationsParent.isBetterRecordVersion(
          minSupportedMajorVersion,
          maxSupportedMajorVersion,
          record.version,
          latestCompatibleVersionByKey.get(recordKey)
        )
      ) {
        latestCompatibleVersionByKey.set(recordKey, record.version);
      }
    }

    return { getRecordKey, latestCompatibleVersionByKey };
  }

  /**
   * Removes orphaned downloads and files superseded by a compatible release.
   *
   * @param {RemoteSettingsClient} client
   * @param {"languageModels" | "bergamotWasm"} collectionType
   * @returns {Promise<void>}
   */
  static async #pruneOutdatedAttachments(client, collectionType) {
    const pruningStartTime = ChromeUtils.now();
    const initialSyncState = syncStateByClient.get(client);

    if (!(await client.db.hasAttachments())) {
      return;
    }

    const records = await client.get({
      syncIfEmpty: false,
      loadDumpIfNewer: false,
      dumpFallback: false,
      verifySignature: VERIFY_SIGNATURES_FROM_FS,
    });

    const versions = TranslationsParent.#getLatestCompatibleVersions(
      records,
      collectionType
    );

    const orphanPruningStartTime = ChromeUtils.now();
    const prunedOrphanCount = await client.attachments.prune([]);

    ChromeUtils.addProfilerMarker(
      "TranslationsParent",
      { startTime: orphanPruningStartTime },
      `Pruning orphaned ${collectionType} attachments`
    );

    let prunedAttachmentWithKnownSizeCount = 0;
    let knownPrunedBytes = 0;
    const recordScanStartTime = ChromeUtils.now();

    for (const record of records) {
      if (initialSyncState !== syncStateByClient.get(client)) {
        break;
      }

      try {
        const deletedBytes = await TranslationsAttachment.pruneIfOutdated(
          client,
          record,
          versions
        );

        if (deletedBytes !== null) {
          prunedAttachmentWithKnownSizeCount++;
          knownPrunedBytes += deletedBytes;
        }
      } catch (error) {
        lazy.console.error("Failed to delete translation attachment.", error);
      }
    }

    ChromeUtils.addProfilerMarker(
      "TranslationsParent",
      { startTime: recordScanStartTime },
      `Pruning ${collectionType} attachments across ${records.length} records`
    );

    TranslationsParent.telemetry().onPruneOutdatedAttachments({
      identifier: client.identifier,
      durationMs: Math.round(ChromeUtils.now() - pruningStartTime),
      prunedOrphanCount,
      prunedAttachmentWithKnownSizeCount,
      knownPrunedBytes,
    });
  }

  /**
   * Removes downloads from a retired collection.
   *
   * @param {string} collectionName
   * @returns {Promise<void>}
   */
  static async #pruneRetiredCollection(collectionName) {
    const pruningStartTime = ChromeUtils.now();
    const client = lazy.RemoteSettings(collectionName);

    if (!(await client.db.hasAttachments())) {
      return;
    }

    const prunedOrphanCount = await client.attachments.prune([]);
    let prunedAttachmentWithKnownSizeCount = 0;
    let knownPrunedBytes = 0;

    try {
      if (!(await client.db.hasAttachments())) {
        return;
      }

      for (const record of await client.db.list()) {
        try {
          const deletedBytes = await TranslationsAttachment.pruneRetired(
            client,
            record
          );

          if (deletedBytes !== null) {
            prunedAttachmentWithKnownSizeCount++;
            knownPrunedBytes += deletedBytes;
          }
        } catch (error) {
          lazy.console.error(
            "Failed to delete retired translation attachment.",
            error
          );
        }
      }
    } finally {
      TranslationsParent.telemetry().onPruneOutdatedAttachments({
        identifier: client.identifier,
        durationMs: Math.round(ChromeUtils.now() - pruningStartTime),
        prunedOrphanCount,
        prunedAttachmentWithKnownSizeCount,
        knownPrunedBytes,
      });
    }
  }

  /**
   * This implementation assumes that every language pair has access to the
   * pivot language. If any languages are added without a pivot language, or the
   * pivot language is changed, then this implementation will need a more complicated
   * language solver. This means that any UI pickers would need to be updated, and
   * the pivot language selection would need a solver.
   *
   * @param {TranslationModelRecord[] | LanguagePair[]} records
   */
  static #ensureLanguagePairsHavePivots(records) {
    if (!AppConstants.DEBUG) {
      // Only run this check on debug builds as it's in the performance critical first
      // page load path.
      return records;
    }
    // lang -> pivot
    const hasTargetPivot = new Set();
    // pivot -> en
    const hasSourcePivot = new Set();

    const sourceLanguages = new Set();
    const targetLanguages = new Set();

    for (const { sourceLanguage, targetLanguage } of records) {
      sourceLanguages.add(sourceLanguage);
      targetLanguages.add(targetLanguage);

      if (targetLanguage === PIVOT_LANGUAGE) {
        // lang -> pivot
        hasTargetPivot.add(sourceLanguage);
      }
      if (sourceLanguage === PIVOT_LANGUAGE) {
        // pivot -> en
        hasSourcePivot.add(targetLanguage);
      }
    }

    const sourceLanguagesToRemove = new Set();
    const targetLanguagesToRemove = new Set();

    for (const language of sourceLanguages) {
      if (language === PIVOT_LANGUAGE) {
        continue;
      }
      // Check for "lang -> pivot"
      if (!hasTargetPivot.has(language)) {
        TranslationsParent.reportError(
          new Error(
            `The source language model "${language}" is being discarded as it doesn't have a pivot language.`
          )
        );
        sourceLanguagesToRemove.add(language);
      }
    }

    for (const language of targetLanguages) {
      if (language === PIVOT_LANGUAGE) {
        continue;
      }
      // Check for "pivot -> lang"
      if (!hasSourcePivot.has(language)) {
        TranslationsParent.reportError(
          new Error(
            `The target language model "${language}" is being discarded as it doesn't have a pivot language.`
          )
        );
        targetLanguagesToRemove.add(language);
      }
    }

    const after = records.filter(record => {
      if (sourceLanguagesToRemove.has(record.sourceLanguage)) {
        return false;
      }
      if (targetLanguagesToRemove.has(record.targetLanguage)) {
        return false;
      }
      return true;
    });
    return after;
  }

  /**
   * Finds the version of the "model" file-type record for each language-pair key
   * and retains only records that match that version exactly.
   *
   * Even though we retrieve our records via getMaxSupportedVersionRecords(), it is
   * possible that the maximum version for each record type is not the same. For example,
   * if we upgraded a model from a shared-vocab configuration to a split-vocab configuration,
   * then we might have a leftover shared "vocab" file of version `N.M`, while the rest of the
   * newly updated files for that language pair are all at version `N.M+1`.
   *
   * In such a case, we want to ignore the file from the older version, since it is not
   * intended to be utilized in the current config. The version of the "model" file-type
   * record is guaranteed to be the exact intended version for the current configuration.
   *
   * @param {TranslationModelRecord[]} records
   * @returns {TranslationModelRecord[]} The records after filtering.
   */
  static #filterByModelVersion(records) {
    const recordGroups = new Map();
    for (const record of records) {
      const key = TranslationsParent.nonPivotKey(
        record.sourceLanguage,
        record.targetLanguage,
        record.variant
      );

      let recordGroup = recordGroups.get(key);
      if (!recordGroup) {
        recordGroup = [];
        recordGroups.set(key, recordGroup);
      }

      recordGroup.push(record);
    }

    const filteredRecords = [];
    for (const [key, groupedRecords] of recordGroups) {
      const modelRecordVersion = groupedRecords.find(
        ({ fileType }) => fileType === "model"
      )?.version;

      if (!modelRecordVersion) {
        throw new Error(`No model file found for "${key}".`);
      }

      for (const record of groupedRecords) {
        if (record.version === modelRecordVersion) {
          filteredRecords.push(record);
        }
      }
    }

    return filteredRecords;
  }

  /**
   * Lazily initializes the RemoteSettingsClient for the downloaded wasm binary data.
   *
   * @returns {RemoteSettingsClient}
   */
  static #getTranslationsWasmRemoteClient() {
    if (TranslationsParent.#translationsWasmRemoteClient) {
      return TranslationsParent.#translationsWasmRemoteClient;
    }

    /** @type {RemoteSettingsClient} */
    const client = lazy.RemoteSettings(
      lazy.TranslationsUtils.translationsWasmCollectionName
    );
    TranslationsParent.#translationsWasmRemoteClient = client;
    client.on("sync", TranslationsParent.#handleTranslationsWasmSync);

    Services.tm.idleDispatchToMainThread(() => {
      TranslationsParent.#pruneAttachments(client, "bergamotWasm");
    });

    return client;
  }

  /** @type {Promise<WasmRecord> | null} */
  static #bergamotWasmRecordPromise = null;

  /** @type {boolean} */
  static #lookForLocalWasmBuild = true;

  /**
   * This is used to load a local copy of the Bergamot translations engine, if it exists.
   * From a local build of Firefox:
   *
   * 1. Run the python script:
   *   ./toolkit/components/translations/bergamot-translator/build-bergamot.py --debug
   *
   * 2. Uncomment the .wasm file in: toolkit/components/translations/jar.mn
   * 3. Run: ./mach build
   * 4. Run: ./mach run
   *
   * @returns {Promise<Blob | null>}
   */
  static async #maybeFetchLocalBergamotWasmBlob() {
    if (TranslationsParent.#lookForLocalWasmBuild) {
      // Attempt to get a local copy of the translator. Most likely this will be a 404.
      try {
        const response = await fetch(
          "chrome://global/content/translations/bergamot-translator.wasm.zst"
        );

        lazy.console.log(`Using a local copy of Bergamot.`);

        return response.blob();
      } catch {
        // Only attempt to fetch once, if it fails don't try again.
        TranslationsParent.#lookForLocalWasmBuild = false;
      }
    }
    return null;
  }

  static async #getBergamotWasmRecord() {
    if (this.#bergamotWasmRecordPromise) {
      return this.#bergamotWasmRecordPromise;
    }

    const fetchWasmRecord = async () => {
      lazy.console.log(`Getting remote bergamot-translator wasm records.`);

      const getWasmRecords = () =>
        TranslationsParent.getMaxSupportedVersionRecords(
          TranslationsParent.#getTranslationsWasmRemoteClient(),
          {
            filters: { name: "bergamot-translator" },
            minSupportedMajorVersion: TranslationsParent.BERGAMOT_MAJOR_VERSION,
            maxSupportedMajorVersion: TranslationsParent.BERGAMOT_MAJOR_VERSION,
          }
        );

      /** @type {WasmRecord[]} */
      let wasmRecords = await getWasmRecords();

      if (wasmRecords.length === 0) {
        lazy.console.log(
          "No wasm records found, syncing the wasm and models clients."
        );
        const wasmClient =
          TranslationsParent.#getTranslationsWasmRemoteClient();
        const modelsClient =
          TranslationsParent.#getTranslationModelsRemoteClient();
        await Promise.all([wasmClient.sync(), modelsClient.sync()]);

        wasmRecords = await getWasmRecords();

        if (wasmRecords.length === 0) {
          throw new Error(
            "No bergamot-translators were found that matched the major version: " +
              TranslationsParent.BERGAMOT_MAJOR_VERSION
          );
        }
      }

      if (wasmRecords.length > 1) {
        TranslationsParent.reportError(
          new Error("Expected the bergamot-translator to only have 1 record."),
          wasmRecords
        );
      }

      const [record] = wasmRecords;
      lazy.console.log(
        `Using ${record.name}@${record.release} release version ${record.version}`,
        record
      );
      return record;
    };

    const guardedPromise = fetchWasmRecord().catch(error => {
      if (this.#bergamotWasmRecordPromise === guardedPromise) {
        this.#bergamotWasmRecordPromise = null;
      }
      throw error;
    });

    this.#bergamotWasmRecordPromise = guardedPromise;
    return guardedPromise;
  }

  /**
   * Bergamot is the translation engine that has been compiled to wasm. It is shipped
   * to the user via Remote Settings.
   *
   * https://github.com/mozilla/bergamot-translator/
   */
  /**
   * @returns {Promise<Blob>}
   */
  static async #getBergamotWasmBlob() {
    const start = Date.now();
    const client = TranslationsParent.#getTranslationsWasmRemoteClient();

    const localCopy =
      await TranslationsParent.#maybeFetchLocalBergamotWasmBlob();
    if (localCopy) {
      return localCopy;
    }

    // Unlike the models, greedily download the wasm. It will pull it from a locale
    // cache on disk if it's already been downloaded. Do not retain a copy, as
    // this will be running in the parent process. It's not worth holding onto
    // this much memory, so reload it every time it is needed.

    await chaosModeError(1 / 3);

    const record = await this.#getBergamotWasmRecord();
    let payload;

    try {
      payload = await TranslationsAttachment.getOrDownload(client, record);
    } catch (error) {
      this.#bergamotWasmRecordPromise = null;
      throw error;
    }

    const blob = payload.blob ?? new Blob([payload.buffer]);

    const duration = Date.now() - start;
    lazy.console.log(
      `"bergamot-translator" wasm binary loaded in ${duration / 1000} seconds`
    );

    return blob;
  }

  /**
   * Deletes active and retired Translations attachments for AI Controls.
   *
   * @returns {Promise<void>}
   */
  static async deleteAllAttachments() {
    const clients = [
      TranslationsParent.#translationModelsRemoteClient ??
        lazy.RemoteSettings(
          lazy.TranslationsUtils.translationsModelsCollectionName
        ),
      TranslationsParent.#translationsWasmRemoteClient ??
        lazy.RemoteSettings(
          lazy.TranslationsUtils.translationsWasmCollectionName
        ),
      ...Object.values(RETIRED_COLLECTION_NAMES)
        .flat()
        .map(collectionName => lazy.RemoteSettings(collectionName)),
    ];

    await Promise.all([
      TranslationsParent.#pruneQueue.waitForAll(),
      ...clients.map(client =>
        TranslationsAttachment.waitForPendingOperations(client)
      ),
    ]);

    const results = await Promise.allSettled(
      clients.map(async client => {
        if (!(await client.db.hasAttachments())) {
          return;
        }

        try {
          await client.attachments.prune([]);
        } finally {
          if (await client.db.hasAttachments()) {
            await client.attachments.deleteAll();
          }
        }
      })
    );

    for (const result of results) {
      if (result.status === "rejected") {
        lazy.console.error(
          "Failed to delete Translations attachments.",
          result.reason
        );
      }
    }
  }

  /**
   * Deletes language files that match a language.
   * Note, this call doesn't have directionality because it is checking and deleting files
   * for both sides of the pair that are not involved in a pivot.
   *
   * @param {string} languageA The BCP 47 language tag.
   * @param {string} languageB The BCP 47 language tag.
   * @param {boolean} deletePivots When true, the request may delete files that could be used for another language's pivot to complete a translation.
   *                               When false, the request will not delete files that could be used in another language's pivot.
   */
  static async deleteLanguageFilesToAndFromPair(
    languageA,
    languageB,
    deletePivots
  ) {
    const client = TranslationsParent.#getTranslationModelsRemoteClient();
    return Promise.all(
      Array.from(
        await TranslationsParent.getRecordsForTranslatingToAndFromPair(
          languageA,
          languageB,
          deletePivots
        )
      ).map(record => {
        lazy.console.log("Deleting record", record);
        return TranslationsAttachment.deleteDownloaded(client, record);
      })
    );
  }

  /**
   * Deletes language files that match a language.
   * This function operates based on the current app language.
   *
   * @param {string} language The BCP 47 language tag.
   */
  static async deleteLanguageFiles(language) {
    return TranslationsParent.deleteLanguageFilesToAndFromPair(
      language,
      Services.locale.appLocale,
      /* deletePivots */ false
    );
  }

  /**
   * Download language files that match a language.
   *
   * @param {string} language The BCP 47 language tag.
   */
  static async downloadLanguageFiles(language) {
    if (!language) {
      throw new Error("A language was not provided.");
    }

    return TranslationsParent.#downloadLanguageFiles(language);
  }

  /**
   * Download all files used for translations.
   */
  static async downloadAllFiles() {
    return TranslationsParent.#downloadLanguageFiles();
  }

  /**
   * Retries the requested language downloads once if the models change.
   * If only Bergamot changes during Download All, only the binary is retried.
   *
   * @param {string} [language] Download all languages and Bergamot if omitted.
   * @returns {Promise<void>}
   */
  static async #downloadLanguageFiles(language) {
    const client = TranslationsParent.#getTranslationModelsRemoteClient();
    const isDownloadingAllLanguages = language === undefined;

    for (let attempt = 0; attempt < 2; attempt++) {
      const hasModelCollectionSynced =
        TranslationsParent.#createCollectionSyncCheck(client);
      const records = isDownloadingAllLanguages
        ? (await TranslationsParent.#getTranslationModelRecords()).values()
        : await TranslationsParent.getRecordsForTranslatingToAndFromAppLanguage(
            language,
            /* includePivotRecords */ true
          );
      const queue = [];

      for (const record of records) {
        if (!isDownloadingAllLanguages) {
          await chaosMode(1 / 6);
        }

        queue.push({
          download: () => TranslationsAttachment.getOrDownload(client, record),
          onFailure: () => console.error("Failed to download", record.name),
        });
      }

      let hasBergamotCollectionSynced = () => false;

      if (isDownloadingAllLanguages) {
        queue.push({
          download: async () => {
            const wasmClient =
              TranslationsParent.#getTranslationsWasmRemoteClient();
            hasBergamotCollectionSynced =
              TranslationsParent.#createCollectionSyncCheck(wasmClient);

            try {
              await TranslationsParent.#getBergamotWasmBlob();
            } catch (error) {
              // Download All refreshes a superseded binary after the queue drains.
              if (!hasBergamotCollectionSynced()) {
                throw error;
              }
            }
          },
        });
      }

      await downloadManager(queue, hasModelCollectionSynced);

      if (!hasModelCollectionSynced() && hasBergamotCollectionSynced()) {
        await downloadManager(
          [{ download: () => TranslationsParent.#getBergamotWasmBlob() }],
          hasModelCollectionSynced
        );
      }

      if (!hasModelCollectionSynced()) {
        return;
      }
    }

    throw new Error("Translation models changed repeatedly during download.");
  }

  /**
   * Delete all language model files not a part of a complete language package. Also known as
   * the language model "cache" in the UI.
   *
   * Usage is to clean up language models that may be lingering in the file system and are not
   * a part of a downloaded language model package.
   *
   * For example, this deletes models that were acquired via a translation on-the-fly, not
   * the complete package of language models for a language that has both directions.
   *
   * A complete language package for this function is considered both directions, when available,
   * for example, en->es (downloaded) and es->en (downloaded) is complete and nothing will be deleted.
   *
   * When the language is not symmetric, for example nn->en (downloaded), then this is also considered a
   * complete package and not subject to deletion. (Note, in this example, en->nn is not available.)
   *
   * This will delete a downloaded model set when it is incomplete, for example en->es (downloaded) and es->en
   * (not-downloaded) will delete en->es to clear the lingering one-sided package.
   *
   * @returns {Set<string>}  Directional language pairs in the form of "sourceLanguage,targetLanguage" that indicates language pairs that were deleted.
   */
  static async deleteCachedLanguageFiles() {
    const languagePairs = await TranslationsParent.getNonPivotLanguagePairs();

    const deletionRequest = [];
    let deletedPairs = new Set();

    for (const { sourceLanguage, targetLanguage } of languagePairs) {
      const { downloadedPairs, nonDownloadedPairs } =
        await TranslationsParent.getDownloadedFileStatusToAndFromPair(
          sourceLanguage,
          targetLanguage
        );

      if (downloadedPairs.size && nonDownloadedPairs.size) {
        // It is possible that additional pairs are listed, but in general,
        // this should be parallel with deletion requests.
        downloadedPairs.forEach(langPair => deletedPairs.add(langPair));
        deletionRequest.push(
          TranslationsParent.deleteLanguageFilesToAndFromPair(
            sourceLanguage,
            targetLanguage,
            /* deletePivots */ false
          )
        );
      }
    }
    await Promise.all(deletionRequest);

    return deletedPairs;
  }

  /**
   * Contains information about what files are downloaded between a language pair.
   * Note, this call doesn't have directionality because it is checking both sides of the pair.
   *
   * @param {string} languageA The BCP 47 language tag.
   * @param {string} languageB The BCP 47 language tag.
   *
   * @returns {object} status The status between the pairs.
   * @returns {Set<string>} status.downloadedPairs A set of strings that has directionality about what side
   *                                                is downloaded, in the format "sourceLanguage,targetLanguage".
   * @returns {Set<string>} status.nonDownloadedPairs A set of strings that has directionality about what side
   *                                                   is not downloaded, in the format "sourceLanguage,targetLanguage". It is possible to have files both in nonDownloadedFiles
   *                                                   and downloadedFiles in the case of incomplete downloads.
   */

  static async getDownloadedFileStatusToAndFromPair(languageA, languageB) {
    const client = TranslationsParent.#getTranslationModelsRemoteClient();
    let downloadedPairs = new Set();
    let nonDownloadedPairs = new Set();

    for (const record of await TranslationsParent.getRecordsForTranslatingToAndFromPair(
      languageA,
      languageB,
      /* includePivotRecords */ true
    )) {
      if (await client.attachments.isDownloaded(record)) {
        downloadedPairs.add(
          TranslationsParent.nonPivotKey(
            record.sourceLanguage,
            record.targetLanguage,
            record.variant
          )
        );
      } else {
        nonDownloadedPairs.add(
          TranslationsParent.nonPivotKey(
            record.sourceLanguage,
            record.targetLanguage,
            record.variant
          )
        );
      }
    }

    return { downloadedPairs, nonDownloadedPairs };
  }

  /**
   * Only returns true if all language files are present for a requested language.
   * It's possible only half the files exist for a pivot translation into another
   * language, or there was a download error, and we're still missing some files.
   *
   * @param {string} requestedLanguage The BCP 47 language tag.
   */
  static async hasAllFilesForLanguage(requestedLanguage) {
    const client = TranslationsParent.#getTranslationModelsRemoteClient();
    for (const record of await TranslationsParent.getRecordsForTranslatingToAndFromAppLanguage(
      requestedLanguage,
      /* includePivotRecords */ true
    )) {
      if (!(await client.attachments.isDownloaded(record))) {
        return false;
      }
    }

    return true;
  }

  /**
   * Groups the records by their exact source and target language tags, so that
   * language matching only needs to run once per distinct tag. The result is
   * cached for the lifetime of the records map.
   *
   * @param {Map<string, TranslationModelRecord>} records
   * @returns {Map<string, Map<string, TranslationModelRecord[]>>}
   */
  static #getTranslationModelRecordsByLanguage(records) {
    let bySource =
      TranslationsParent.#translationModelRecordsByLanguage.get(records);
    if (bySource) {
      return bySource;
    }
    bySource = new Map();
    for (const record of records.values()) {
      let byTarget = bySource.get(record.sourceLanguage);
      if (!byTarget) {
        byTarget = new Map();
        bySource.set(record.sourceLanguage, byTarget);
      }
      let pairRecords = byTarget.get(record.targetLanguage);
      if (!pairRecords) {
        pairRecords = [];
        byTarget.set(record.targetLanguage, pairRecords);
      }
      pairRecords.push(record);
    }
    TranslationsParent.#translationModelRecordsByLanguage.set(
      records,
      bySource
    );
    return bySource;
  }

  /**
   * Get the necessary files for translating between two given languages.
   * This may require the files for a pivot language translation
   * if there is no language model for a direct translation.
   * Note, this call doesn't have directionality because it is checking both sides of the pair.
   *
   * @param {string} languageA The BCP 47 language tag.
   * @param {string} languageB The BCP 47 language tag.
   * @param {boolean} includePivotRecords - When true, this will include a list of records with any required pivots.
   *                                        An example using true would be to determine which files to download to complete a translation.
   *                                        When false, this will not include the list of pivot records to achieve a translations.
   *                                        An example using false would be to determine which  records to delete, but wanting to be
   *                                        cautions to avoid deleting model files used by another language.
   * @returns {Set<TranslationModelRecord>}
   */
  static async getRecordsForTranslatingToAndFromPair(
    languageA,
    languageB,
    includePivotRecords
  ) {
    const records = await TranslationsParent.#getTranslationModelRecords();
    const recordsByLanguage =
      TranslationsParent.#getTranslationModelRecordsByLanguage(records);

    let matchedRecords = new Set();

    if (lazy.TranslationsUtils.langTagsMatch(languageA, languageB)) {
      // There are no records if the requested language and app language are the same.
      return matchedRecords;
    }

    const addLanguagePair = (sourceLanguage, targetLanguage) => {
      let matchFound = false;
      for (const [recordSourceLanguage, byTarget] of recordsByLanguage) {
        if (
          !lazy.TranslationsUtils.langTagsMatch(
            recordSourceLanguage,
            sourceLanguage
          )
        ) {
          continue;
        }
        for (const [recordTargetLanguage, pairRecords] of byTarget) {
          if (
            lazy.TranslationsUtils.langTagsMatch(
              recordTargetLanguage,
              targetLanguage
            )
          ) {
            for (const record of pairRecords) {
              matchedRecords.add(record);
            }
            matchFound = true;
          }
        }
      }
      return matchFound;
    };

    if (
      // Is there a direct translation?
      !addLanguagePair(languageA, languageB)
    ) {
      // This is no direct translation, get the pivot files.
      addLanguagePair(languageA, PIVOT_LANGUAGE);
      // These files may be required for other pivot translations, so don't list
      // them if we are deleting records.
      if (includePivotRecords) {
        addLanguagePair(PIVOT_LANGUAGE, languageB);
      }
    }

    if (
      // Is there a direct translation?
      !addLanguagePair(languageB, languageA)
    ) {
      // This is no direct translation, get the pivot files.
      addLanguagePair(PIVOT_LANGUAGE, languageA);
      // These files may be required for other pivot translations, so don't list
      // them if we are deleting records.
      if (includePivotRecords) {
        addLanguagePair(languageB, PIVOT_LANGUAGE);
      }
    }

    return matchedRecords;
  }

  /**
   * Get the necessary files for translating to and from the app language and a
   * requested language. This may require the files for a pivot language translation
   * if there is no language model for a direct translation.
   *
   * @param {string} requestedLanguage The BCP 47 language tag.
   * @param {boolean} includePivotRecords - When true, this will include a list of records with any required pivots.
   *                                        An example using true would be to determine which files to download to complete a translation.
   *                                        When false, this will not include the list of pivot records to achieve a translations.
   *                                        An example using false would be to determine which  records to delete, but wanting to be
   *                                        cautions to avoid deleting model files used by another language.
   * @returns {Set<TranslationModelRecord>}
   */
  static async getRecordsForTranslatingToAndFromAppLanguage(
    requestedLanguage,
    includePivotRecords
  ) {
    return TranslationsParent.getRecordsForTranslatingToAndFromPair(
      requestedLanguage,
      Services.locale.appLocale,
      includePivotRecords
    );
  }

  /**
   * Gets the language model files in an array buffer by downloading attachments from
   * Remote Settings, or retrieving them from the local cache. Each translation
   * requires multiple files.
   *
   * Results are only returned if the model is found.
   *
   * @param {string} sourceLanguage
   * @param {string} targetLanguage
   * @param {string} [variant]
   * @returns {TranslationModelPayload}
   */
  static async getTranslationModelPayload(
    sourceLanguage,
    targetLanguage,
    variant
  ) {
    if (!sourceLanguage || !targetLanguage) {
      console.error({ sourceLanguage, targetLanguage });
      throw new Error("A source or target language was not provided.");
    }
    const client = TranslationsParent.#getTranslationModelsRemoteClient();

    lazy.console.log(
      `Beginning model downloads: "${sourceLanguage}" to "${targetLanguage}"`
    );

    const records = [
      ...(await TranslationsParent.#getTranslationModelRecords()).values(),
    ];

    /** @type {LanguageTranslationModelFiles} */
    const languageModelFiles = {};

    // Use Promise.all to download (or retrieve from cache) the model files in parallel.
    await Promise.all(
      records.map(async record => {
        if (
          !lazy.TranslationsUtils.langTagsMatch(
            record.sourceLanguage,
            sourceLanguage
          ) ||
          !lazy.TranslationsUtils.langTagsMatch(
            record.targetLanguage,
            targetLanguage
          ) ||
          record.variant !== variant
        ) {
          // Only use models that match.
          return;
        }

        const start = Date.now();

        // Download or retrieve from the local cache:

        await chaosMode(1 / 3);

        const payload = await TranslationsAttachment.getOrDownload(
          client,
          record
        );

        const blob = payload.blob ?? new Blob([payload.buffer]);

        languageModelFiles[record.fileType] = {
          blob,
          record,
        };

        const duration = Date.now() - start;
        lazy.console.log(
          `Translation model fetched in ${duration / 1000} seconds:`,
          record.sourceLanguage,
          record.targetLanguage,
          record.variant,
          record.fileType,
          record.version
        );
      })
    );

    // Validate that all of the files we expected were actually available and
    // downloaded.

    if (!languageModelFiles.model) {
      throw new Error(
        `No model file was found for "${sourceLanguage}" to "${targetLanguage}."`
      );
    }

    if (!languageModelFiles.lex && lazy.useLexicalShortlist) {
      throw new Error(
        `No lex file was found for "${sourceLanguage}" to "${targetLanguage}."`
      );
    }

    if (languageModelFiles.vocab) {
      if (languageModelFiles.srcvocab) {
        throw new Error(
          `A srcvocab and vocab file were both included for "${sourceLanguage}" to "${targetLanguage}." Only one is needed.`
        );
      }
      if (languageModelFiles.trgvocab) {
        throw new Error(
          `A trgvocab and vocab file were both included for "${sourceLanguage}" to "${targetLanguage}." Only one is needed.`
        );
      }
    } else if (!languageModelFiles.srcvocab || !languageModelFiles.trgvocab) {
      throw new Error(
        `No vocab files were provided for "${sourceLanguage}" to "${targetLanguage}."`
      );
    }

    /** @type {TranslationModelPayload} */
    return {
      sourceLanguage,
      targetLanguage,
      variant,
      languageModelFiles,
    };
  }

  static async getLanguageSize(language) {
    const records = [
      ...(await TranslationsParent.#getTranslationModelRecords()).values(),
    ];

    let downloadSize = 0;
    await Promise.all(
      records.map(async record => {
        if (
          !lazy.TranslationsUtils.langTagsMatch(
            record.sourceLanguage,
            language
          ) &&
          !lazy.TranslationsUtils.langTagsMatch(record.targetLanguage, language)
        ) {
          return;
        }
        downloadSize += parseInt(record.attachment.size);
      })
    );
    return downloadSize;
  }

  /**
   * Gets the expected download size that will occur (if any) if translate is called on two given languages for display purposes.
   *
   * @param {string} sourceLanguage
   * @param {string} targetLanguage
   * @returns {Promise<long>} Size in bytes of the expected download. A result of 0 indicates no download is expected for the request.
   */
  static async getExpectedTranslationDownloadSize(
    sourceLanguage,
    targetLanguage
  ) {
    const directSize = await this.#getModelDownloadSize(
      sourceLanguage,
      targetLanguage
    );

    // If a direct model is not found, then check pivots.
    if (directSize.downloadSize == 0 && !directSize.modelFound) {
      const indirectFrom = await TranslationsParent.#getModelDownloadSize(
        sourceLanguage,
        PIVOT_LANGUAGE
      );

      const indirectTo = await TranslationsParent.#getModelDownloadSize(
        PIVOT_LANGUAGE,
        targetLanguage
      );

      // Note, will also return 0 due to the models not being available as well.
      return (
        parseInt(indirectFrom.downloadSize) + parseInt(indirectTo.downloadSize)
      );
    }
    return directSize.downloadSize;
  }

  /**
   * Determines the language model download size for a specified translation for display purposes.
   *
   * @param {string} sourceLanguage
   * @param {string} targetLanguage
   * @returns {Promise<{downloadSize: long, modelFound: boolean}>} Download size is the
   *   size in bytes of the estimated download for display purposes. Model found indicates
   *   a model was found. e.g., a result of {size: 0, modelFound: false} indicates no
   *   bytes to download, because a model wasn't located.
   */
  static async #getModelDownloadSize(sourceLanguage, targetLanguage) {
    const client = TranslationsParent.#getTranslationModelsRemoteClient();
    const records = [
      ...(await TranslationsParent.#getTranslationModelRecords()).values(),
    ];

    let downloadSize = 0;
    let modelFound = false;

    await Promise.all(
      records.map(async record => {
        if (record.fileType === "lex" && !lazy.useLexicalShortlist) {
          // The current configuration does not use lexical shortlists.
          return;
        }

        if (
          !lazy.TranslationsUtils.langTagsMatch(
            record.sourceLanguage,
            sourceLanguage
          ) ||
          !lazy.TranslationsUtils.langTagsMatch(
            record.targetLanguage,
            targetLanguage
          )
        ) {
          return;
        }

        modelFound = true;
        const isDownloaded = await client.attachments.isDownloaded(record);
        if (!isDownloaded) {
          downloadSize += parseInt(record.attachment.size);
        }
      })
    );
    return { downloadSize, modelFound };
  }

  /**
   * Applies testing mocks to the TranslationsParent class.
   *
   * @param {object} options
   * @param {boolean} [options.useMockedTranslator=true] - Whether to use a mocked translator.
   * @param {RemoteSettingsClient} options.translationModelsRemoteClient - The remote client for translation models.
   * @param {RemoteSettingsClient} options.translationsWasmRemoteClient - The remote client for translations WASM.
   */
  static applyTestingMocks({
    useMockedTranslator = true,
    translationModelsRemoteClient,
    translationsWasmRemoteClient,
  }) {
    lazy.console.log("Mocking RemoteSettings for the translations engine.");
    TranslationsParent.#translationModelsRemoteClient =
      translationModelsRemoteClient;
    TranslationsParent.#translationsWasmRemoteClient =
      translationsWasmRemoteClient;
    TranslationsParent.#isTranslationsEngineMocked = useMockedTranslator;

    translationModelsRemoteClient.on(
      "sync",
      TranslationsParent.#handleTranslationsModelsSync
    );
    translationsWasmRemoteClient.on(
      "sync",
      TranslationsParent.#handleTranslationsWasmSync
    );
  }

  /**
   * Most values are cached for performance, in tests we want to be able to clear them.
   */
  static clearCache() {
    // Records.
    TranslationsParent.#bergamotWasmRecordPromise = null;
    TranslationsParent.#invalidateTranslationModelRecords();

    // Clients.
    TranslationsParent.#translationModelsRemoteClient = null;
    TranslationsParent.#translationsWasmRemoteClient = null;

    // Derived data.
    TranslationsParent.#invalidateLanguagePairs();
    TranslationsParent.#mostRecentTargetLanguages = null;
    TranslationsParent.#userSettingsLanguages = null;
    TranslationsParent.#preferredLanguages = null;
    TranslationsParent.#isTranslationsEngineSupported = null;
  }

  /**
   * Remove the mocks for the translations engine, make sure and call clearCache after
   * to remove the cached values.
   */
  static removeTestingMocks() {
    lazy.console.log(
      "Removing RemoteSettings mock for the translations engine."
    );
    TranslationsParent.#translationModelsRemoteClient.off(
      "sync",
      TranslationsParent.#handleTranslationsModelsSync
    );
    TranslationsParent.#translationsWasmRemoteClient.off(
      "sync",
      TranslationsParent.#handleTranslationsWasmSync
    );

    TranslationsParent.#isTranslationsEngineMocked = false;
  }

  /**
   * Report an error. Having this as a method allows tests to check that an error
   * was properly reported.
   *
   * @param {Error} error - Providing an Error object makes sure the stack is properly
   *                        reported.
   * @param {any[]} args - Any args to pass on to console.error.
   */
  static reportError(error, ...args) {
    lazy.console.log(error, ...args);
  }

  /**
   * @param {LanguagePair} languagePair
   * @param {boolean} reportAsAutoTranslate - In telemetry, report this as
   *   an auto-translate.
   */
  async translate(languagePair, reportAsAutoTranslate) {
    if (!this.isTopLevelActor()) {
      lazy.console.error(
        "translate() should only be called on the top-level actor."
      );
      return;
    }

    const { sourceLanguage, targetLanguage } = languagePair;
    if (!sourceLanguage || !targetLanguage) {
      lazy.console.error(
        new Error(
          "A translation was requested but the sourceLanguage or targetLanguage was not set."
        ),
        { sourceLanguage, targetLanguage, reportAsAutoTranslate }
      );
      return;
    }
    if (lazy.TranslationsUtils.langTagsMatch(sourceLanguage, targetLanguage)) {
      lazy.console.error(
        new Error(
          "A translation was requested where the source and target languages match."
        ),
        { sourceLanguage, targetLanguage, reportAsAutoTranslate }
      );
      return;
    }

    const browser = this.#getBrowserFromContext();
    if (
      !browser ||
      TranslationsParent.isFullPageTranslationsRestrictedForPage(browser)
    ) {
      return;
    }

    const tabState = StatePerTab.getOrCreate(browser);

    if (tabState.needsReloadBeforeTranslation) {
      tabState.needsReloadBeforeTranslation = false;
      tabState.translateOnPageReload = languagePair;
      browser.reload();
      return;
    }

    if (!this.languageState) {
      lazy.console.error(
        "Translation requested but actor not fully initialized"
      );
      return;
    }

    if (this.languageState.requestedLanguagePair) {
      tabState.translateOnPageReload = languagePair;
      this.restorePage();
      return;
    }

    const langTags = await this.#ensureLangTagsForTranslation();

    if (this.#isDestroyed) {
      return;
    }

    if (!langTags) {
      return;
    }

    const { docLangTag } = langTags;
    const didStartDocumentTranslation = await this.#startDocumentTranslation(
      languagePair,
      this.#isFindBarOpen()
    );

    if (!didStartDocumentTranslation || this.#isDestroyed) {
      return;
    }

    TranslationsParent.telemetry().onTranslate({
      docLangTag,
      sourceLanguage,
      targetLanguage,
      autoTranslate: reportAsAutoTranslate,
      requestTarget: "full_page",
    });

    TranslationsParent.storeMostRecentTargetLanguage(targetLanguage);

    await this.#activateSubFrameTranslationForCurrentDocument();
  }

  /**
   * Restore the page to the original language by doing a hard reload.
   */
  restorePage() {
    if (!this.languageState) {
      lazy.console.error(
        "Restore page requested but actor not fully initialized"
      );
      return;
    }
    TranslationsParent.telemetry().onRestorePage();

    const browser = this.#getBrowserFromContext();
    if (!browser) {
      return;
    }

    const tabState = StatePerTab.getOrCreate(browser);
    tabState.skipAutoTranslate = true;
    tabState.needsReloadBeforeTranslation = false;
    tabState.detectedLanguages = this.languageState.detectedLanguages;
    tabState.url = browser.currentURI?.spec;
    this.languageState.hasVisibleChange = false;
    this.languageState.requestedLanguagePair = null;
    this.#removeSubFrameTranslationProgressListener();

    browser.reload();
  }

  /**
   * Called when the browser's location changes. This is only invoked for location
   * changes in the currently selected browser, not for background tabs.
   */
  static onLocationChange(_window, _locationURI, webProgress, _flags) {
    if (!TranslationsParent.AIFeature.isEnabled) {
      // The pref isn't enabled, so don't attempt to get the actor.
      return;
    }

    const browser = webProgress.browsingContext.embedderElement;
    if (!browser) {
      return;
    }

    const tabState = StatePerTab.getOrCreate(browser);
    if (tabState.needsReloadBeforeTranslation) {
      tabState.needsReloadBeforeTranslation = false;
      browser.reload();
      return;
    }

    let actor;
    try {
      actor =
        browser.browsingContext.currentWindowGlobal.getActor("Translations");
    } catch {
      // The actor may not be supported on this page, which throws an error.
    }

    if (actor) {
      actor.languageState.locationChanged();
      actor
        .#activateSubFrameTranslationForCurrentDocument()
        .catch(error =>
          lazy.console.error(
            "Failed to activate sub-frame translation for the current document.",
            error
          )
        );
    }
  }

  /**
   * Initializes the language state for the current document when Translations is enabled.
   * Active tabs may offer or auto-translate immediately. Background tabs only cache language
   * state until they become active.
   *
   * @returns {Promise<void>}
   */
  async #handleTranslationsEnabled() {
    if (!this.isTopLevelActor() || this.languageState?.detectedLanguages) {
      return;
    }

    const browser = this.#getBrowserFromContext();
    if (!browser) {
      return;
    }

    const langTags = await this.getLangTags().catch(error => {
      lazy.console.warn("Failed to get the language tags.", error);
    });
    if (this.#isDestroyed || !langTags) {
      return;
    }

    this.languageState.detectedLanguages = langTags;

    const isSelectedTab =
      AppConstants.platform === "android"
        ? browser.docShellIsActive
        : browser === browser.documentGlobal?.gBrowser?.selectedBrowser;

    if (isSelectedTab) {
      await this.maybeOfferTranslations();
    }
  }

  /**
   * Identifies the page language from the document text sample.
   *
   * @param {DocumentLanguageMetadata | null} [metadata]
   * @returns {Promise<DetectionResult>}
   */
  async #identifyLanguageFromTextSample(metadata = null) {
    if (this.languageState?.detectedLanguages?.identified) {
      return this.languageState.detectedLanguages.identified;
    }

    metadata ??= await this.#requestDocumentLanguageMetadata();
    if (this.#isDestroyed) {
      return { language: "en", confident: false, languages: [] };
    }

    const metadataHtmlLangAttribute = metadata?.htmlLangAttribute ?? null;
    const textSample = metadata?.textSample ?? null;

    if (textSample == null) {
      lazy.console.warn(
        "Attempt to identify page language with no text sample."
      );
      return { language: "en", confident: false, languages: [] };
    }

    const identificationStartTime = ChromeUtils.now();
    const result = await lazy.LanguageDetector.detectLanguage(textSample);

    if (this.#isDestroyed) {
      return { language: "en", confident: false, languages: [] };
    }

    const identificationTime = ChromeUtils.now() - identificationStartTime;
    const identificationLog =
      `Identified ${textSample.length} code units of text as "${result.language}" ` +
      `in ${identificationTime.toFixed(3)} ms.`;

    lazy.console.log(identificationLog);
    ChromeUtils.addProfilerMarker(
      "TranslationsParent",
      { startTime: identificationStartTime, innerWindowId: this.innerWindowId },
      identificationLog
    );

    if (textSample.length < TranslationsParent.#TEXT_SAMPLE_MIN_CODE_UNITS) {
      result.confident = false;
    }

    const htmlLangAttribute =
      this.languageState?.detectedLanguages?.htmlLangAttribute ??
      metadataHtmlLangAttribute;
    const identifiedLanguage = result.language;

    TranslationsParent.telemetry().onIdentifyPageLanguage({
      htmlLangAttribute,
      identifiedLanguage,
      langTagsMatch: htmlLangAttribute
        ? lazy.TranslationsUtils.langTagsMatch(
            htmlLangAttribute,
            identifiedLanguage
          )
        : null,
      isLangAttributeValid: htmlLangAttribute
        ? lazy.TranslationsUtils.isLangTagValid(htmlLangAttribute)
        : null,
      extractedCodeUnits: textSample.length,
      identificationTime,
      confident: result.confident,
    });

    return result;
  }

  /**
   * Returns whether the resolved language state should trigger auto-translation.
   *
   * @param {LangTags} resolvedLangTags
   * @returns {boolean}
   */
  #shouldAutoTranslateResolvedLangTags(resolvedLangTags) {
    if (
      !resolvedLangTags.docLangTag ||
      !resolvedLangTags.userLangTag ||
      !resolvedLangTags.isDocLangTagSupported
    ) {
      return false;
    }

    return (
      this.#maybeAutoTranslate(resolvedLangTags) &&
      !TranslationsParent.shouldNeverTranslateLanguage(
        resolvedLangTags.docLangTag
      ) &&
      !this.shouldNeverTranslateSite()
    );
  }

  /**
   * Finds a compatible source language tag for translation synchronously.
   * Searches the provided language pairs for a match based on the given language tag.
   *
   * @param {string | null} langTag - A BCP-47 language tag to match against source languages.
   * @param {Array<{ sourceLanguage: string, targetLanguage: string }>} languagePairs - An array of language pair objects,
   *   where each object contains `sourceLanguage` and `targetLanguage` properties.
   * @returns {string | null} - The compatible source language tag, or `null` if no match is found.
   */
  static findCompatibleSourceLangTagSync(langTag, languagePairs) {
    if (!langTag) {
      return null;
    }

    const langPair = languagePairs.find(({ sourceLanguage }) =>
      lazy.TranslationsUtils.langTagsMatch(sourceLanguage, langTag)
    );

    return langPair?.sourceLanguage ?? null;
  }

  /**
   * Finds a compatible source language tag for translation.
   * Fetches language pairs and then determines a match for the given language tag.
   *
   * @param {string} langTag - A BCP-47 language tag to match against source languages.
   * @returns {Promise<string | null>} - A promise resolving to the compatible source language tag,
   *   or `null` if no match is found.
   */
  static async findCompatibleSourceLangTag(langTag) {
    const languagePairs = await TranslationsParent.getNonPivotLanguagePairs();
    return TranslationsParent.findCompatibleSourceLangTagSync(
      langTag,
      languagePairs
    );
  }

  /**
   * Finds a compatible target language tag for translation synchronously.
   * Searches the provided language pairs for a match based on the given language tag.
   *
   * @param {string} langTag - A BCP-47 language tag to match against target languages.
   * @param {Array<{ sourceLanguage: string, targetLanguage: string }>} languagePairs - An array of language pair objects,
   *   where each object contains `sourceLanguage` and `targetLanguage` properties.
   * @returns {string | null} - The compatible target language tag, or `null` if no match is found.
   */
  static findCompatibleTargetLangTagSync(langTag, languagePairs) {
    if (!langTag) {
      return null;
    }

    const langPair = languagePairs.find(({ targetLanguage }) =>
      lazy.TranslationsUtils.langTagsMatch(targetLanguage, langTag)
    );

    return langPair?.targetLanguage ?? null;
  }

  /**
   * Finds a compatible target language tag for translation.
   * Fetches language pairs and then determines a match for the given language tag.
   *
   * @param {string} langTag - A BCP-47 language tag to match against target languages.
   * @returns {Promise<string | null>} - A promise resolving to the compatible target language tag,
   *   or `null` if no match is found.
   */
  static async findCompatibleTargetLangTag(langTag) {
    const languagePairs = await TranslationsParent.getNonPivotLanguagePairs();
    return TranslationsParent.findCompatibleTargetLangTagSync(
      langTag,
      languagePairs
    );
  }

  /**
   * Retrieves the top preferred user language for which translation
   * is supported when translating to that language.
   *
   * @param {object} options
   * @param {string[]} [options.excludeLangTags] - BCP-47 language tags to intentionally exclude.
   * @returns {Promise<string>}
   */
  static async getTopPreferredSupportedToLang({ excludeLangTags } = {}) {
    const languagePairs = await TranslationsParent.getNonPivotLanguagePairs();
    return TranslationsParent.#findTopPreferredSupportedToLang(languagePairs, {
      excludeLangTags,
    });
  }

  /**
   * Retrieves the top preferred user language that is supported as a
   * translation target, without waiting for the language pairs to load.
   * An initial call may return null, but a subsequent call can return a language tag
   * once they have loaded.
   *
   * @param {object} options
   * @param {string[]} [options.excludeLangTags] - BCP-47 language tags to intentionally exclude.
   * @returns {string | null} The language tag, or null if the language pairs
   *   have not been loaded yet.
   */
  static maybeGetTopPreferredSupportedToLang({ excludeLangTags } = {}) {
    const languagePairs = TranslationsParent.#resolvedLanguagePairs;
    if (!languagePairs) {
      return null;
    }
    return TranslationsParent.#findTopPreferredSupportedToLang(languagePairs, {
      excludeLangTags,
    });
  }

  /**
   * Finds the top preferred user language that the given language pairs
   * support as a translation target.
   *
   * @param {Array<NonPivotLanguagePair>} languagePairs
   * @param {object} options
   * @param {string[]} [options.excludeLangTags] - BCP-47 language tags to intentionally exclude.
   * @returns {string}
   */
  static #findTopPreferredSupportedToLang(languagePairs, { excludeLangTags }) {
    const preferredLanguages = TranslationsParent.getPreferredLanguages({
      excludeLangTags,
    });

    for (const langTag of preferredLanguages) {
      const compatibleLangTag =
        TranslationsParent.findCompatibleTargetLangTagSync(
          langTag,
          languagePairs
        );
      if (compatibleLangTag) {
        return compatibleLangTag;
      }
    }

    return PIVOT_LANGUAGE;
  }

  /**
   * Whether Split View is enabled and the tab can host a new companion.
   *
   * @param {MozTabbrowserTab} sourceTab
   * @returns {boolean}
   */
  static canOpenAboutTranslationsInSplitView(sourceTab) {
    return (
      lazy.splitViewEnabledPref && !sourceTab.splitview && !sourceTab.pinned
    );
  }

  /**
   * Opens the about:translations page with the provided hash parameters.
   *
   * @param {object} options
   * @param {ChromeWindow} options.browserWindow
   * @param {string} [options.sourceLanguage="detect"]
   *   The pre-populated source language.
   * @param {string} [options.targetLanguage=""]
   *   The pre-populated target language. Standalone callers may pass "derive"
   *   to use the user's top preferred supported target language.
   * @param {string} [options.text=""]
   *   The pre-populated text to translate.
   * @param {MozTabbrowserTab} [options.splitViewSourceTab]
   *   The selected tab in browserWindow to open beside. If Split View is
   *   unavailable for this tab, the page opens standalone. The caller provides
   *   the language choices for this tab.
   * @returns {Promise<void>}
   * @throws {TypeError} If a Split View request supplies an invalid source tab
   *   or asks to derive the target.
   */
  static async openAboutTranslationsPage({
    browserWindow,
    splitViewSourceTab,
    sourceLanguage = "detect",
    targetLanguage = "",
    text = "",
  }) {
    if (splitViewSourceTab !== undefined) {
      if (
        !splitViewSourceTab ||
        splitViewSourceTab !== browserWindow?.gBrowser?.selectedTab ||
        splitViewSourceTab.closing
      ) {
        throw new TypeError(
          "Split View requires the selected tab in browserWindow"
        );
      }

      if (targetLanguage === "derive") {
        throw new TypeError("Split View requires a resolved target language");
      }
    }

    const url = new URL("about:translations");
    const searchParameters = new URLSearchParams();

    searchParameters.set("src", sourceLanguage);
    searchParameters.set("text", text);

    if (targetLanguage === "derive") {
      try {
        const derivedTargetLanguage =
          await TranslationsParent.getTopPreferredSupportedToLang({
            excludeLangTags: [sourceLanguage],
          });
        searchParameters.set("trg", derivedTargetLanguage);
      } catch (error) {
        lazy.console.error(error);
      }
    } else {
      searchParameters.set("trg", targetLanguage);
    }

    url.hash = searchParameters.toString();

    if (
      splitViewSourceTab &&
      TranslationsParent.#openAboutTranslationsPageInSplitView(
        browserWindow.gBrowser,
        splitViewSourceTab,
        url
      )
    ) {
      return;
    }

    browserWindow.switchToTabHavingURI(
      Services.io.newURI(url.href),
      /* aOpenNew */ true,
      {
        ignoreFragment: "whenComparing",
        tabFilter: tab => !tab.splitview,
      }
    );
  }

  /**
   * Opens a new companion tab, preferring Split View.
   *
   * @param {MozTabbrowser} gBrowser
   * @param {MozTabbrowserTab} sourceTab
   * @param {URL} url
   * @returns {boolean} Whether a new translation tab was opened.
   */
  static #openAboutTranslationsPageInSplitView(gBrowser, sourceTab, url) {
    if (!TranslationsParent.canOpenAboutTranslationsInSplitView(sourceTab)) {
      if (sourceTab.splitview) {
        // The panel hides the companion button for tabs already in Split View.
        lazy.console.warn(
          "Attempt to open about:translations in Split View for an already split tab."
        );
      }

      return false;
    }

    const aboutTranslationsTab = gBrowser.addTrustedTab(url.href, {
      inBackground: true,
      tabIndex: sourceTab._tPos + 1,
    });
    if (!aboutTranslationsTab) {
      return false;
    }

    const splitview = gBrowser.addTabSplitView(
      [aboutTranslationsTab, sourceTab],
      {
        firstPanelInitialWidthPercent:
          ABOUT_TRANSLATIONS_SPLIT_VIEW_WIDTH_PERCENT,
        insertBefore: sourceTab,
        trigger: "translations_companion",
      }
    );

    if (splitview === null) {
      lazy.console.error(
        "Failed to create a Split View for the translations companion. Opening standalone."
      );
    }

    gBrowser.selectedTab = aboutTranslationsTab;
    aboutTranslationsTab.linkedBrowser.focus();

    return true;
  }

  /**
   * Gets document-language metadata for language identification.
   *
   * @returns {Promise<DocumentLanguageMetadata | null>}
   */
  async #requestDocumentLanguageMetadata() {
    if (
      !this.isTopLevelActor() ||
      this.#isDestroyed ||
      !TranslationsParent.AIFeature.isEnabled
    ) {
      return null;
    }

    let windowGlobal = null;
    try {
      windowGlobal = this.browsingContext?.currentWindowGlobal ?? null;
      if (
        !windowGlobal ||
        windowGlobal.isClosed ||
        !windowGlobal.isCurrentGlobal ||
        windowGlobal.isInitialDocument
      ) {
        return null;
      }
    } catch (error) {
      lazy.console.warn(
        "Unable to access WindowGlobalParent for language metadata.",
        error
      );
      return null;
    }

    try {
      const metadata = await windowGlobal.requestDocumentLanguageMetadata({
        textSampleMinCodeUnits: TranslationsParent.#TEXT_SAMPLE_MIN_CODE_UNITS,
        textSampleTargetCodeUnits:
          TranslationsParent.#TEXT_SAMPLE_TARGET_CODE_UNITS,
      });

      if (this.#isDestroyed || !metadata) {
        return null;
      }

      lazy.console.debug("Received document-language metadata:", {
        htmlLangAttribute: metadata.htmlLangAttribute,
        textSampleLength: metadata.textSample.length,
        textSample: metadata.textSample,
      });

      return metadata;
    } catch (error) {
      lazy.console.warn("Unable to request document-language metadata.", error);
      return null;
    }
  }

  /**
   * Returns the language tags used to decide whether full-page translation should be offered.
   *
   * @returns {Promise<LangTags | null>} - Returns null for restricted pages or if the
   *   actor was destroyed before the result could be resolved.
   */
  async getLangTags() {
    const browser = this.#getBrowserFromContext();
    if (
      !browser ||
      TranslationsParent.isFullPageTranslationsRestrictedForPage(browser)
    ) {
      return null;
    }

    if (this.languageState.detectedLanguages) {
      return this.languageState.detectedLanguages;
    }

    if (this.#langTagsPromise) {
      return this.#langTagsPromise;
    }

    const langTagsPromise = this.#createLangTags();
    this.#langTagsPromise = langTagsPromise;

    try {
      const langTags = await langTagsPromise;
      if (
        this.#isDestroyed ||
        !langTags ||
        TranslationsParent.isFullPageTranslationsRestrictedForPage(browser)
      ) {
        return null;
      }
      this.languageState.detectedLanguages = langTags;
      this.#maybeStorePageLanguage(langTags);
      return langTags;
    } finally {
      if (this.#langTagsPromise === langTagsPromise) {
        this.#langTagsPromise = null;
      }
    }
  }

  /**
   * Records the identified language of a top-level page in history, when the
   * identification is confident.
   *
   * @param {LangTags} langTags
   */
  #maybeStorePageLanguage(langTags) {
    const { language, confident } = langTags.identified ?? {};
    if (
      !AppConstants.MOZ_PLACES ||
      !lazy.storePageLanguage ||
      !confident ||
      !language ||
      !this.isTopLevelActor() ||
      this.browsingContext.usePrivateBrowsing
    ) {
      return;
    }
    const documentURI = this.manager?.documentURI;
    if (!documentURI?.schemeIs("http") && !documentURI?.schemeIs("https")) {
      return;
    }
    lazy.PlacesPageLanguage.setPageLanguage(documentURI, language).catch(
      error => lazy.console.error("Failed to store the page language.", error)
    );
  }

  /**
   * @returns {Promise<LangTags | null>}
   */
  async #createLangTags() {
    if (!TranslationsParent.getIsTranslationsEngineSupported()) {
      return null;
    }

    const metadataPromise = this.#requestDocumentLanguageMetadata();
    const languagePairs = await TranslationsParent.getNonPivotLanguagePairs();
    const metadata = await metadataPromise;
    if (this.#isDestroyed || !metadata) {
      return null;
    }

    let htmlLangAttribute = metadata.htmlLangAttribute || null;
    if (htmlLangAttribute) {
      htmlLangAttribute =
        lazy.LanguageDetector.maybeRefineMacroLanguageTag(htmlLangAttribute);
    }

    /** @type {LangTags} */
    const langTags = {
      docLangTag: null,
      userLangTag: null,
      isDocLangTagSupported: false,
      htmlLangAttribute,
      identified: await this.#identifyLanguageFromTextSample(metadata),
    };

    if (this.#isDestroyed) {
      return null;
    }

    if (lazy.TranslationsUtils.isLangTagValid(htmlLangAttribute)) {
      const compatibleDocLangTag =
        TranslationsParent.findCompatibleSourceLangTagSync(
          htmlLangAttribute,
          languagePairs
        );
      langTags.docLangTag = compatibleDocLangTag ?? htmlLangAttribute;
      langTags.isDocLangTagSupported = compatibleDocLangTag !== null;
    }

    if (langTags.identified?.language) {
      const compatibleIdentifiedLangTag =
        TranslationsParent.findCompatibleSourceLangTagSync(
          langTags.identified.language,
          languagePairs
        );
      const identifiedDocLangTag =
        compatibleIdentifiedLangTag ?? langTags.identified.language;

      if (
        langTags.docLangTag &&
        lazy.TranslationsUtils.langTagsMatch(
          langTags.docLangTag,
          identifiedDocLangTag
        )
      ) {
        langTags.identified.language = langTags.docLangTag;
        langTags.identified.confident = true;
      } else if (!langTags.docLangTag || langTags.identified.confident) {
        langTags.docLangTag = identifiedDocLangTag;
        langTags.isDocLangTagSupported = compatibleIdentifiedLangTag !== null;
        langTags.identified.language = langTags.docLangTag;
      }
    }

    if (!langTags.docLangTag) {
      const message = "No valid language identified.";
      ChromeUtils.addProfilerMarker(
        "TranslationsParent",
        { innerWindowId: this.innerWindowId },
        message
      );
      lazy.console.log(message);

      const langTag = await TranslationsParent.getTopPreferredSupportedToLang();
      if (this.#isDestroyed) {
        return null;
      }

      if (langTag) {
        langTags.userLangTag = langTag;
      }

      return langTags;
    }

    if (
      TranslationsParent.#langTagMatchesWebContentLanguageForOffer(
        langTags.docLangTag
      )
    ) {
      const message =
        "The candidate document language matches a user web language; leaving the target language unresolved until the offer decision.";
      ChromeUtils.addProfilerMarker(
        "TranslationsParent",
        { innerWindowId: this.innerWindowId },
        message
      );
      lazy.console.log(message);

      return langTags;
    }

    const langTag = await TranslationsParent.getTopPreferredSupportedToLang({
      excludeLangTags: [langTags.docLangTag],
    });
    if (this.#isDestroyed) {
      return null;
    }

    if (langTag) {
      langTags.userLangTag = langTag;
    }

    if (!langTags.userLangTag) {
      const message = `No matching language pairs were found for translating from "${langTags.docLangTag}".`;
      ChromeUtils.addProfilerMarker(
        "TranslationsParent",
        { innerWindowId: this.innerWindowId },
        message
      );
      lazy.console.log(message, languagePairs);
    }

    return langTags;
  }

  /**
   * Ensures language tags are available for translation, identifying the page language if necessary.
   *
   * @returns {Promise<LangTags | null>} The language tags, or null if identification failed.
   */
  async #ensureLangTagsForTranslation() {
    if (this.languageState.detectedLanguages) {
      return this.languageState.detectedLanguages;
    }

    const langTags = await this.getLangTags();

    if (this.#isDestroyed) {
      return null;
    }

    if (!langTags) {
      lazy.console.error(
        "Failed to identify languages for translation request."
      );
      return null;
    }

    this.languageState.detectedLanguages = langTags;
    return langTags;
  }

  /**
   * The pref for if we can always offer a translation when it's available.
   */
  static shouldAlwaysOfferTranslations() {
    return lazy.automaticallyPopupPref;
  }

  /**
   * Returns true if the given language tag is present in the always-translate
   * languages preference, otherwise false.
   *
   * @param {LangTags} langTags
   * @returns {boolean}
   */
  static shouldAlwaysTranslateLanguage(langTags) {
    const { docLangTag, userLangTag } = langTags;
    if (
      !userLangTag ||
      lazy.TranslationsUtils.langTagsMatch(docLangTag, userLangTag)
    ) {
      // Do not auto-translate when the docLangTag matches the userLangTag, or when
      // the userLangTag is not set. The "always translate" is exposed via about:confg.
      // In case of users putting in non-sensical things here, we don't want to break
      // the experience. This behavior can lead to a "language degradation machine"
      // where we go from a source language -> pivot language -> source language.
      return false;
    }
    return (
      lazy.alwaysTranslateLangTags.has(docLangTag) ||
      [...lazy.alwaysTranslateLangTags.values()].some(alwaysTranslateLangTag =>
        lazy.TranslationsUtils.langTagsMatch(alwaysTranslateLangTag, docLangTag)
      )
    );
  }

  /**
   * Returns true if the given language tag is present in the never-translate
   * languages preference, otherwise false.
   *
   * @param {string} langTag - A BCP-47 language tag
   * @returns {boolean}
   */
  static shouldNeverTranslateLanguage(langTag) {
    return (
      lazy.neverTranslateLangTags.has(langTag) ||
      [...lazy.neverTranslateLangTags.values()].some(neverTranslateLangTag =>
        lazy.TranslationsUtils.langTagsMatch(neverTranslateLangTag, langTag)
      )
    );
  }

  /**
   * Returns true if the current site is denied permissions to translate,
   * otherwise returns false.
   *
   * @returns {boolean}
   */
  shouldNeverTranslateSite() {
    const perms = Services.perms;

    const documentPrincipal = this.#getDocumentPrincipalFromContext();
    if (!documentPrincipal) {
      return false;
    }

    const permission = perms.getPermissionObject(
      documentPrincipal,
      TRANSLATIONS_PERMISSION,
      /* exactHost */ false
    );
    return permission?.capability === perms.DENY_ACTION;
  }

  /**
   * Removes the given language tag from the given preference.
   *
   * @param {string} langTag - A BCP-47 language tag
   * @param {string} prefName - The pref name
   */
  static removeLangTagFromPref(langTag, prefName) {
    const langTags =
      prefName === ALWAYS_TRANSLATE_LANGS_PREF
        ? lazy.alwaysTranslateLangTags
        : lazy.neverTranslateLangTags;
    const newLangTags = [...langTags].filter(tag => tag !== langTag);
    Services.prefs.setCharPref(prefName, [...newLangTags].join(","));
  }

  /**
   * Adds the given language tag to the given preference.
   *
   * @param {string} langTag - A BCP-47 language tag
   * @param {string} prefName - The pref name
   */
  static addLangTagToPref(langTag, prefName) {
    const langTags =
      prefName === ALWAYS_TRANSLATE_LANGS_PREF
        ? lazy.alwaysTranslateLangTags
        : lazy.neverTranslateLangTags;
    if (!langTags.has(langTag)) {
      langTags.add(langTag);
    }
    Services.prefs.setCharPref(prefName, [...langTags].join(","));
  }

  /**
   * Stores the given langTag as the most recent target language in the
   * browser.translations.mostRecentTargetLanguage pref.
   *
   * @param {string} langTag - A BCP-47 language tag.
   */
  static storeMostRecentTargetLanguage(langTag) {
    // The pref's language tags are managed by this function as a unique-item
    // sliding window with a max size.
    //
    // Examples with MAX_SIZE = 3:
    //
    //  Add a new item to an empty window:
    //  [ ] + a => [a]
    //
    //  Add a new item to a non-full window:
    //  [a] + b => [a, b]
    //
    //  [a, b] + c => [a, b, c]
    //
    //  Add a new item to a full window:
    //  [a, b, c] + z => [b, c, z]
    //
    //  Add an item that is already within a window:
    //  [b, c, z] + z => [b, c, z]
    //
    //  [b, c, z] + c => [b, z, c]
    //
    //  [b, z, c] + b => [z, c, b]
    const MAX_SIZE = 3;
    const mostRecentTargetLanguages = lazy.mostRecentTargetLanguages;

    if (
      mostRecentTargetLanguages.has(langTag) ||
      [...mostRecentTargetLanguages.values()].some(recentLangTag =>
        lazy.TranslationsUtils.langTagsMatch(recentLangTag, langTag)
      )
    ) {
      // The language tag is already present, so delete it to ensure that its order is updated when it gets re-added.
      mostRecentTargetLanguages.delete(langTag);
    } else if (mostRecentTargetLanguages.size === MAX_SIZE) {
      // We only store MAX_SIZE lang tags, so remove the oldest language tag to make room for the new language tag.
      const oldestLangTag = mostRecentTargetLanguages.keys().next().value;
      mostRecentTargetLanguages.delete(oldestLangTag);
    }

    mostRecentTargetLanguages.add(langTag);

    Services.prefs.setCharPref(
      "browser.translations.mostRecentTargetLanguages",
      [...mostRecentTargetLanguages].join(",")
    );
  }

  /**
   * Toggles the always-translate language preference by adding the language
   * to the pref list if it is not present, or removing it if it is present.
   *
   * @param {LangTags} langTags
   * @returns {boolean}
   *  True if always-translate was enabled for this language.
   *  False if always-translate was disabled for this language.
   */
  static toggleAlwaysTranslateLanguagePref(langTags) {
    const { appLangTag, docLangTag } = langTags;

    if (lazy.TranslationsUtils.langTagsMatch(appLangTag, docLangTag)) {
      // In case somehow the user attempts to toggle this when the app and doc language
      // are the same, just remove the lang tag.
      this.removeLangTagFromPref(appLangTag, ALWAYS_TRANSLATE_LANGS_PREF);
      return false;
    }

    if (TranslationsParent.shouldAlwaysTranslateLanguage(langTags)) {
      // The pref was toggled off for this langTag
      this.removeLangTagFromPref(docLangTag, ALWAYS_TRANSLATE_LANGS_PREF);
      return false;
    }

    // The pref was toggled on for this langTag
    this.addLangTagToPref(docLangTag, ALWAYS_TRANSLATE_LANGS_PREF);
    this.removeLangTagFromPref(docLangTag, NEVER_TRANSLATE_LANGS_PREF);
    return true;
  }

  static getAlwaysTranslateLanguages() {
    return lazy.alwaysTranslateLangTags;
  }

  static getNeverTranslateLanguages() {
    return lazy.neverTranslateLangTags;
  }

  /**
   * Toggle the automatically popup pref, which will either
   * enable or disable translations being offered to the user.
   *
   * @returns {boolean}
   *  True if offering translations was enabled by this call.
   *  False if offering translations was disabled by this call.
   */
  static toggleAutomaticallyPopupPref() {
    const prefValueBeforeToggle = lazy.automaticallyPopupPref;
    Services.prefs.setBoolPref(
      "browser.translations.automaticallyPopup",
      !prefValueBeforeToggle
    );
    return !prefValueBeforeToggle;
  }

  /**
   * Toggles the never-translate language preference by adding the language
   * to the pref list if it is not present, or removing it if it is present.
   *
   * @param {string} langTag - A BCP-47 language tag
   * @returns {boolean} Whether the pref was toggled on or off for this langTag.
   *  True if never-translate was enabled for this language.
   *  False if never-translate was disabled for this language.
   */
  static toggleNeverTranslateLanguagePref(langTag) {
    if (TranslationsParent.shouldNeverTranslateLanguage(langTag)) {
      // The pref was toggled off for this langTag
      this.removeLangTagFromPref(langTag, NEVER_TRANSLATE_LANGS_PREF);
      return false;
    }

    // The pref was toggled on for this langTag
    this.addLangTagToPref(langTag, NEVER_TRANSLATE_LANGS_PREF);
    this.removeLangTagFromPref(langTag, ALWAYS_TRANSLATE_LANGS_PREF);
    return true;
  }

  /**
   * Toggles the never-translate site permissions by adding DENY_ACTION to
   * the site principal if it is not present, or removing it if it is present.
   *
   * @returns {boolean}
   *  True if never-translate was enabled for this site.
   *  False if never-translate was disabled for this site.
   */
  toggleNeverTranslateSitePermissions() {
    if (this.shouldNeverTranslateSite()) {
      return this.setNeverTranslateSitePermissions(false);
    }

    return this.setNeverTranslateSitePermissions(true);
  }

  /**
   * Sets the never-translate site permissions by adding DENY_ACTION to
   * the site principal.
   *
   * @param {boolean} neverTranslate - The never translate setting.
   * @returns {boolean}
   *  True if never-translate was enabled for this site.
   *  False if never-translate was disabled for this site.
   */
  setNeverTranslateSitePermissions(neverTranslate) {
    const documentPrincipal = this.#getDocumentPrincipalFromContext();
    if (!documentPrincipal) {
      return false;
    }

    return TranslationsParent.#setNeverTranslateSiteByPrincipal(
      neverTranslate,
      documentPrincipal
    );
  }

  /**
   * Sets the never-translate site permissions by creating a principal from the URL origin
   * and setting or unsetting the DENY_ACTION on the permission.
   *
   * @param {boolean} neverTranslate - The never translate setting to use.
   * @param {string} urlOrigin - The url origin to set the permission for.
   * @returns {boolean}
   *  True if never-translate was enabled for this origin.
   *  False if never-translate was disabled for this origin.
   */
  static setNeverTranslateSiteByOrigin(neverTranslate, urlOrigin) {
    const principal =
      Services.scriptSecurityManager.createContentPrincipalFromOrigin(
        urlOrigin
      );
    return TranslationsParent.#setNeverTranslateSiteByPrincipal(
      neverTranslate,
      principal
    );
  }

  /**
   * Sets the never-translate site permissions by adding DENY_ACTION to
   * the specified site principal.
   *
   * @param {boolean} neverTranslate - The never translate setting.
   * @param {nsIPrincipal} principal - The principal that should have the permission attached.
   * @returns {boolean}
   *  True if never-translate was enabled for this principal.
   *  False if never-translate was disabled for this principal.
   */
  static #setNeverTranslateSiteByPrincipal(neverTranslate, principal) {
    const perms = Services.perms;

    if (!neverTranslate) {
      perms.removeFromPrincipal(principal, TRANSLATIONS_PERMISSION);
      return false;
    }

    perms.addFromPrincipal(
      principal,
      TRANSLATIONS_PERMISSION,
      perms.DENY_ACTION
    );
    return true;
  }

  /**
   * Creates a list of URLs that have a translations permission set on the resource.
   * These are the sites to never translate.
   *
   * @returns {Array<string>} String array with the URL of the sites that have the never translate permission.
   */
  static listNeverTranslateSites() {
    const neverTranslateSites = [];
    for (const perm of Services.perms.getAllByTypes([
      TRANSLATIONS_PERMISSION,
    ])) {
      if (perm.capability === Services.perms.DENY_ACTION) {
        neverTranslateSites.push(perm.principal.origin);
      }
    }
    let stripProtocol = s => s?.replace(/^\w+:/, "") || "";
    return neverTranslateSites.sort((a, b) => {
      return stripProtocol(a).localeCompare(stripProtocol(b));
    });
  }

  /**
   * Notifies the TranslationsChild that the associated engine has terminated.
   *
   * @returns {Promise<void>}
   */
  async notifyEngineTerminated() {
    if (this.#isDestroyed) {
      return;
    }

    try {
      await this.sendQuery("Translations:EngineTerminated");
    } catch (error) {
      lazy.console.error(error);
    }
  }

  /**
   * Ensure that the translations are always destroyed, even if the content translations
   * are misbehaving.
   */
  #ensureTranslationsDiscarded() {
    if (this.engineActor && this.languageState?.requestedLanguagePair) {
      this.engineActor.discardTranslations(this.innerWindowId);
    }
  }

  didDestroy() {
    if (this.isTopLevelActor() && !TranslationsParent.AIFeature.isEnabled) {
      // If the actor is getting destroyed due to the feature becoming disabled,
      // we have a few things we need to cache in case the user re-enables Translations.
      //
      // This can occur if someone flips the global Block AI toggle in the settings,
      // and then individually re-enables the Translations feature.
      this.languageState?.dispatch({ reason: "feature-disabled" });

      const browser = this.browsingContext?.top?.embedderElement;
      if (browser) {
        const tabState = StatePerTab.getOrCreate(browser);

        if (this.languageState?.detectedLanguages) {
          tabState.detectedLanguages = this.languageState.detectedLanguages;
          tabState.url = browser.currentURI?.spec;
        }

        if (this.languageState?.requestedLanguagePair) {
          tabState.needsReloadBeforeTranslation = true;
        }
      }
    }

    if (this.#boundObserve) {
      Services.obs.removeObserver(
        this.#boundObserve,
        TOPIC_MAYBE_UPDATE_USER_LANG_TAG
      );
      Services.obs.removeObserver(
        this.#boundObserve,
        TOPIC_TRANSLATIONS_ENABLED_STATE_CHANGED
      );
      this.#boundObserve = null;
    }

    this.#ensureTranslationsDiscarded();
    if (this.isTopLevelActor()) {
      this.#removeSubFrameTranslationProgressListener();
      this.#removeFindBarEventListeners();
    }

    this.#isDestroyed = true;
  }
}

/**
 * Validate some simple Wasm that uses a SIMD operation.
 */
function detectSimdSupport() {
  try {
    return WebAssembly.validate(
      new Uint8Array(
        // ```
        // ;; Detect SIMD support.
        // ;; Compile by running: wat2wasm --enable-all simd-detect.wat
        //
        // (module
        //   (func (result v128)
        //     i32.const 0
        //     i8x16.splat
        //     i8x16.popcnt
        //   )
        // )
        // ```

        // prettier-ignore
        [
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x05, 0x01, 0x60, 0x00,
        0x01, 0x7b, 0x03, 0x02, 0x01, 0x00, 0x0a, 0x0a, 0x01, 0x08, 0x00, 0x41, 0x00,
        0xfd, 0x0f, 0xfd, 0x62, 0x0b
      ]
      )
    );
  } catch {
    return false;
  }
}

/**
 * State that affects the UI. Any of the state that gets set triggers a dispatch to update
 * the UI.
 */
class TranslationsLanguageState {
  /**
   * @param {TranslationsParent} actor
   * @param {LangTags | null} previousDetectedLanguages
   */
  constructor(actor, previousDetectedLanguages = null) {
    this.#actor = actor;
    this.#detectedLanguages = previousDetectedLanguages;
  }

  /**
   * The data members for TranslationsLanguageState, see the getters for their
   * documentation.
   */

  /** @type {TranslationsParent} */
  #actor;

  /** @type {LanguagePair | null} */
  #requestedLanguagePair = null;

  /** @type {LangTags | null} */
  #detectedLanguages = null;

  /** @type {boolean} */
  #hasVisibleChange = false;

  /** @type {null | TranslationErrors} */
  #error = null;

  #isEngineReady = false;

  /**
   * Dispatch anytime the language details change, so that any UI can react to it.
   */
  dispatch({ reason } = {}) {
    if (!this.#actor?.isTopLevelActor()) {
      return;
    }

    try {
      const browser = this.#actor?.browsingContext?.top?.embedderElement;
      if (!browser) {
        return;
      }

      /* eslint-disable-next-line no-shadow */
      const { CustomEvent } = browser.documentGlobal;
      browser.dispatchEvent(
        new CustomEvent("TranslationsParent:LanguageState", {
          bubbles: true,
          detail: {
            actor: this.#actor,
            reason,
          },
        })
      );
    } catch {
      // The actor may be destroyed. There is nothing to recover here.
    }
  }

  /**
   * When a translation is requested, this contains the language pair. This means
   * that the TranslationsChild should be creating a TranslationsDocument and keep
   * the page updated with the target language.
   *
   * @returns {LanguagePair | null}
   */
  get requestedLanguagePair() {
    return this.#requestedLanguagePair;
  }

  set requestedLanguagePair(requestedLanguagePair) {
    if (this.#requestedLanguagePair === requestedLanguagePair) {
      return;
    }

    this.#error = null;
    this.#isEngineReady = false;
    this.#requestedLanguagePair = requestedLanguagePair;
    this.dispatch({ reason: "requestedLanguagePair" });
  }

  /**
   * The stored results for the detected languages.
   *
   * @returns {LangTags | null}
   */
  get detectedLanguages() {
    return this.#detectedLanguages;
  }

  set detectedLanguages(detectedLanguages) {
    if (this.#detectedLanguages === detectedLanguages) {
      return;
    }

    this.#detectedLanguages = detectedLanguages;
    this.dispatch({ reason: "detectedLanguages" });
  }

  /**
   * A visual translation change occurred on the DOM.
   *
   * @returns {boolean}
   */
  get hasVisibleChange() {
    return this.#hasVisibleChange;
  }

  set hasVisibleChange(hasVisibleChange) {
    if (this.#hasVisibleChange === hasVisibleChange) {
      return;
    }

    this.#hasVisibleChange = hasVisibleChange;
    this.dispatch({ reason: "hasVisibleChange" });
  }

  /**
   * When the location changes remove the previous error and dispatch a change event
   * so that any browser chrome UI that needs to be updated can get the latest state.
   */
  locationChanged() {
    this.#error = null;
    this.dispatch({ reason: "locationChanged" });
  }

  /**
   * Makes a determination about whether to update the cached userLangTag with the given langTag.
   */
  maybeUpdateUserLangTag(langTag) {
    const currentUserLangTag = this.#detectedLanguages?.userLangTag;

    if (!currentUserLangTag) {
      // The userLangTag is not present in the detectedLanguages cache.
      // This is intentional and we should not update it in this case,
      // otherwise we may end up showing the Translations URL-bar button
      // on a page where it is currently hidden.
      return;
    }

    this.#detectedLanguages.userLangTag = langTag;
    // There is no need to call this.dispatch() in this function.
    //
    // Updating the userLangTag will affect which language is offered the next time
    // a panel is opened, or which language is auto-translated into when a page loads,
    // but this information should not eagerly affect the visual states of Translations
    // content across the browser. Relevant consumers will fetch the updated langTag from
    // the cache when they need it.
    //
    // In theory, calling this.dispatch() should be fine to do since the LanguageState event
    // guards itself against irrelevant changes, but that would ultimately cause unneeded noise.
  }

  /**
   * The last error that occurred during translation.
   */
  get error() {
    return this.#error;
  }

  set error(error) {
    if (this.#error === error) {
      return;
    }
    this.#error = error;
    // Setting an error invalidates the requested language pair.
    this.#requestedLanguagePair = null;
    this.#isEngineReady = false;
    this.dispatch({ reason: "error" });
  }

  /**
   * Stores when the translations engine is ready. The wasm and language files must
   * be downloaded, which can take some time.
   */
  get isEngineReady() {
    return this.#isEngineReady;
  }

  set isEngineReady(isEngineReady) {
    if (this.#isEngineReady === isEngineReady) {
      return;
    }
    this.#isEngineReady = isEngineReady;
    this.dispatch({ reason: "isEngineReady" });
  }
}

/**
 * @typedef {object} QueueItem
 * @property {Function} download
 * @property {Function} [onSuccess]
 * @property {Function} [onFailure]
 * @property {number} [retriesLeft]
 */

/**
 * Limits concurrent downloads and retries failed requests. If the queue
 * becomes outdated, waits for active downloads and skips the remaining files.
 *
 * @param {QueueItem[]} queue
 * @param {() => boolean} hasCollectionSynced
 * @returns {Promise<void>}
 */
async function downloadManager(queue, hasCollectionSynced) {
  const NOOP = () => {};

  const pendingDownloadAttempts = new Set();
  let failCount = 0;
  let index = 0;
  const start = Date.now();
  const originalQueueLength = queue.length;

  while (index < queue.length || pendingDownloadAttempts.size > 0) {
    if (hasCollectionSynced()) {
      await Promise.all(pendingDownloadAttempts);
      return;
    }

    // Start new downloads up to the maximum limit
    while (
      index < queue.length &&
      pendingDownloadAttempts.size < TranslationsParent.MAX_CONCURRENT_DOWNLOADS
    ) {
      lazy.console.log(`Starting download ${index + 1} of ${queue.length}`);

      const {
        download,
        onSuccess = NOOP,
        onFailure = NOOP,
        retriesLeft = TranslationsParent.MAX_DOWNLOAD_RETRIES,
      } = queue[index];

      const handleFailedDownload = error => {
        // The download failed. Either retry it, or report the failure.
        TranslationsParent.reportError(
          new Error("Failed to download file."),
          error
        );

        const newRetriesLeft = retriesLeft - 1;

        // Skip retries in automation to avoid slow test timeouts,
        // especially when running in chaos mode when things take longer.
        if (retriesLeft > 0 && !Cu.isInAutomation) {
          lazy.console.log(
            `Queueing another attempt. ${newRetriesLeft} attempts left.`
          );
          queue.push({
            download,
            retriesLeft: newRetriesLeft,
            onSuccess,
            onFailure,
          });
        } else {
          // Give up on this download.
          failCount++;
          onFailure();
        }
      };

      const afterDownloadAttempt = () => {
        pendingDownloadAttempts.delete(downloadAttempt);
      };

      // Kick off the download. If it fails, retry it a certain number of attempts.
      // This is done asynchronously from the rest of the for loop.
      const downloadAttempt = download()
        .then(onSuccess, handleFailedDownload)
        .then(afterDownloadAttempt);

      pendingDownloadAttempts.add(downloadAttempt);
      index++;
    }

    // Wait for any active downloads to complete.
    if (!pendingDownloadAttempts.size) {
      break;
    }
    await Promise.race(pendingDownloadAttempts);
  }

  const duration = ((Date.now() - start) / 1000).toFixed(3);

  if (failCount > 0 && !hasCollectionSynced()) {
    const message = `Finished downloads in ${duration} seconds, but ${failCount} download(s) failed.`;
    lazy.console.log(
      `Finished downloads in ${duration} seconds, but ${failCount} download(s) failed.`
    );
    throw new Error(message);
  }

  lazy.console.log(
    `Finished ${originalQueueLength} downloads in ${duration} seconds.`
  );
}

/**
 * The translations code has lots of async code and fallible network requests. To test
 * this manually while using the feature, enable chaos mode by setting "errors" to true
 * and "timeoutMS" to a positive number of milliseconds.
 * prefs to true:
 *
 *  - browser.translations.chaos.timeoutMS
 *  - browser.translations.chaos.errors
 */
async function chaosMode(probability = 0.5) {
  await chaosModeTimer();
  await chaosModeError(probability);
}

/**
 * The translations code has lots of async code that relies on the network. To test
 * this manually while using the feature, enable chaos mode by setting the following pref
 * to a positive number of milliseconds.
 *
 *  - browser.translations.chaos.timeoutMS
 */
async function chaosModeTimer() {
  if (lazy.chaosTimeoutMSPref) {
    const timeout = Math.random() * lazy.chaosTimeoutMSPref;
    lazy.console.log(
      `Chaos mode timer started for ${(timeout / 1000).toFixed(1)} seconds.`
    );
    await new Promise(resolve => lazy.setTimeout(resolve, timeout));
  }
}

/**
 * The translations code has lots of async code that is fallible. To test this manually
 * while using the feature, enable chaos mode by setting the following pref to true.
 *
 *  - browser.translations.chaos.errors
 */
async function chaosModeError(probability = 0.5) {
  if (lazy.chaosErrorsPref && Math.random() < probability) {
    lazy.console.trace(`Chaos mode error generated.`);
    throw new Error(
      `Chaos Mode error from the pref "browser.translations.chaos.errors".`
    );
  }
}
