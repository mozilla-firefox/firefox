/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  FORM_REVIEW_ERRORS:
    "chrome://browser/content/aiwindow/modules/SmartFormFillConstants.mjs",
  Region: "resource://gre/modules/Region.sys.mjs",
  NonPrivateTabs: "resource:///modules/OpenTabs.sys.mjs",
  SFF_ENABLE_IN_CLASSIC: {
    pref: "browser.smartwindow.smartformfill.enableInClassic",
  },
  SmartFormFillController:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillController.sys.mjs",
  SmartFormFillReviewSession:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillReviewSession.sys.mjs",
  SmartFormFillTabSelector:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillSources.sys.mjs",
  SmartFormFillAutocomplete:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillAutocomplete.sys.mjs",
  SmartFormFillTelemetry:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillTelemetry.sys.mjs",
  getAddressDisplayData:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillSources.sys.mjs",
  getSavedAddresses:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillSources.sys.mjs",
  getSourceTexts:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillSources.sys.mjs",
  SmartWindowAvailability:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowAvailability.sys.mjs",
  getTabSourceWindows:
    "moz-src:///browser/components/aiwindow/models/TabUtils.sys.mjs",
  console() {
    return console.createInstance({
      logModule: "SmartFormFillParent",
      maxLogLevelPref: "browser.smartwindow.smartformfill.logLevel",
    });
  },
});

/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillController.sys.mjs").SmartFormFillController} Controller */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillController.sys.mjs").FillFormResult} FillFormResult */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillController.sys.mjs").SelectedTab} SelectedTab */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillDocument.sys.mjs").FormData} FormData */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillDocument.sys.mjs").FocusedForm} FocusedForm  */
/** @typedef {import("moz-src:///browser/components/aiwindow/models/SmartFormFillModel.sys.mjs").FieldData} FieldData */
/** @typedef {import("moz-src:///browser/components/aiwindow/models/SmartFormFillModel.sys.mjs").PageInfo} PageInfo */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillAutocomplete.sys.mjs").SmartFormFillAutocompleteSource} SmartFormFillAutocompleteSource */
/** @typedef {import("chrome://browser/content/aiwindow/modules/SmartFormFillConstants.mjs").FormReviewField} FormReviewField */
/** @typedef {import("chrome://browser/content/aiwindow/modules/SmartFormFillConstants.mjs").FormReviewFillResult} FormReviewFillResult */
/** @typedef {import("chrome://browser/content/aiwindow/modules/SmartFormFillConstants.mjs").FormReviewGenerationResult} FormReviewGenerationResult */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillReviewSession.sys.mjs").SmartFormFillReviewSession} SmartFormFillReviewSession */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillSources.sys.mjs").SmartFormFillTabSelector} SmartFormFillTabSelector */
/** @typedef {import("moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillTelemetry.sys.mjs").SmartFormFillTelemetry} SmartFormFillTelemetry */
/** @typedef {import("moz-src:///browser/components/aiwindow/models/TabUtils.sys.mjs").WindowMode} WindowMode */

/**
 * @typedef {"idle" | "loading" | "ready" | "failed"} MetadataStatus
 */

/**
 * @typedef {object} FormMetadataState
 * @property {FormData} formData Latest serialized form data.
 * @property {MetadataStatus} relevantTabsStatus Relevant-tab request state.
 * @property {MetadataStatus} classificationStatus Classification request state.
 * @property {Promise<void> | null} relevantTabsPromise Active relevant-tab
 * request.
 * @property {Promise<void> | null} classificationPromise Active classification
 * request.
 * @property {number} relevantTabsRevision Revision used to reject stale
 * relevant-tab responses.
 * @property {number} classificationRevision Revision used to reject stale
 * classification responses.
 */

const METADATA_STATUS = Object.freeze({
  IDLE: "idle",
  LOADING: "loading",
  READY: "ready",
  FAILED: "failed",
});

/**
 * Parent actor for SmartFormFill
 */
export class SmartFormFillParent extends JSWindowActorParent {
  /**
   * Controller for the managed document.
   *
   * @type {Controller | null}
   */
  #controller;

  /**
   * Form associated with the current Smart Form Fill autocomplete entry.
   *
   * @type {string | null}
   */
  #autocompleteFormId;

  /**
   * Display data for the selected address in the current autocomplete entry.
   *
   * @type {SmartFormFillAutocompleteSource | null}
   */
  #autocompleteAddressSource = null;

  /**
   * Address lookup shared by searches for the same field in an open popup.
   *
   * @type {{popup: XULPopupElement, focusedFieldId: string, addresses: Promise<Array<object>>} | null}
   */
  #autocompleteAddressLookup = null;

  /**
   * Whether tab metadata changed while form values were being generated.
   *
   * @type {boolean}
   */
  #tabsChangedDuringValueGeneration;

  /**
   * Which tabs each form draws from, and the dialog where the user picks them.
   *
   * @type {SmartFormFillTabSelector}
   */
  #tabSelector;

  /**
   * Current generated-value review session.
   *
   * @type {SmartFormFillReviewSession | null}
   */
  #formReviewSession;

  /**
   * IDs of the windows this form read source tabs from at the previous tab
   * event or mode switch.
   *
   * @type {Set<number>}
   */
  #sourceWindowIds;

  /**
   * Observes windows switching between Smart Window and Classic Window.
   *
   * @type {(subject: nsISupports, topic: string, data: string) => void}
   */
  #windowStateObserver = (_subject, _topic, data) =>
    this.#onWindowStateChanged(data);

  /**
   * Generation of the latest autofill request
   *
   * @type {number}
   */
  #autofillGeneration;

  /**
   * Metadata request state by stable form ID.
   *
   * @type {Map<string, FormMetadataState>}
   */
  #formMetadataById;

  /**
   * Whether the actor has been destroyed.
   *
   * @type {boolean}
   */
  #destroyed;

  /**
   * Sends the Smart Form Fill glean events for the managed document.
   *
   * @type {SmartFormFillTelemetry}
   */
  #telemetry;

  /**
   * Creates the parent actor.
   */
  constructor() {
    super();

    this.#controller = null;
    this.#autocompleteFormId = null;
    this.#destroyed = false;
    this.#tabsChangedDuringValueGeneration = false;
    this.#tabSelector = new lazy.SmartFormFillTabSelector();
    this.#formReviewSession = null;
    this.#sourceWindowIds = new Set();
    this.#autofillGeneration = 0;
    this.#formMetadataById = new Map();
    this.#telemetry = new lazy.SmartFormFillTelemetry(() =>
      this.#getWindowMode()
    );
  }

  /**
   * Starts listening for browser tab lifecycle changes and window mode
   * switches.
   */
  actorCreated() {
    this.#sourceWindowIds = this.#getSourceWindowIds();
    lazy.NonPrivateTabs.addEventListener("TabChange", this);
    Services.obs.addObserver(
      this.#windowStateObserver,
      "ai-window-state-changed"
    );
  }

  /**
   * Handles browser tab lifecycle changes.
   *
   * @param {CustomEvent} event
   */
  handleEvent(event) {
    if (
      event.type != "TabChange" ||
      !event.detail.sourceEvents.some(type =>
        ["TabOpen", "TabClose", "TabAttrModified"].includes(type)
      )
    ) {
      return;
    }

    const currentSourceWindowIds = this.#getSourceWindowIds();
    const sourceWindowTabChanged = event.detail.windowIds.some(
      id => currentSourceWindowIds.has(id) || this.#sourceWindowIds.has(id)
    );
    this.#sourceWindowIds = currentSourceWindowIds;

    if (!sourceWindowTabChanged) {
      return;
    }

    const tabOpenedOrClosed = event.detail.sourceEvents.some(
      type => type === "TabOpen" || type === "TabClose"
    );
    if (!tabOpenedOrClosed && this.#controller?.syncTabTitles()) {
      return;
    }

    this.#onSourceTabsChanged();
  }

  /**
   * Handles a window switching between Smart Window and Classic Window, which
   * can change the windows this form reads source tabs from.
   *
   * @param {string} data "smart" or "classic" for a mode switch
   */
  #onWindowStateChanged(data) {
    const isModeSwitch = data === "smart" || data === "classic";
    if (!isModeSwitch) {
      return;
    }

    const currentSourceWindowIds = this.#getSourceWindowIds();
    const sourceWindowsChanged =
      currentSourceWindowIds.symmetricDifference(this.#sourceWindowIds).size >
      0;
    this.#sourceWindowIds = currentSourceWindowIds;

    if (sourceWindowsChanged) {
      this.#onSourceTabsChanged();
    }
  }

  /**
   * Drops source tab choices and tab-dependent metadata after the source tabs
   * changed.
   */
  #onSourceTabsChanged() {
    this.#tabSelector.reset({ preserveAddressSelection: true });
    if (this.#formReviewSession?.generationPending) {
      this.#tabsChangedDuringValueGeneration = true;
      return;
    }

    this.#invalidateTabMetadata();
  }

  /**
   * Generates and applies values for the focused form.
   *
   * @returns {Promise<void>}
   */
  async triggerAutofill() {
    await lazy.Region.init().catch(error =>
      lazy.console.error("Could not initialize Region", error)
    );
    if (!(await this.#canStartInWindow())) {
      return;
    }

    const focusedForm = await this.#getFocusedForm();
    if (this.#destroyed || !focusedForm) {
      return;
    }

    const metadata = this.#getFormMetadataState(focusedForm);
    if (metadata.classificationStatus === METADATA_STATUS.FAILED) {
      return;
    }

    this.#startFormMetadataRequests(metadata);
    await Promise.all([
      metadata.relevantTabsPromise,
      metadata.classificationPromise,
    ]);

    if (
      metadata.relevantTabsStatus !== METADATA_STATUS.READY ||
      metadata.classificationStatus !== METADATA_STATUS.READY ||
      !(await this.#canStartInWindow()) ||
      this.#cannotAutofill()
    ) {
      return;
    }

    const selectedTabs = this.#tabSelector.getSelectedTabs(
      focusedForm.id,
      this.#controller.getRelevantTabsFor(focusedForm.id)
    );
    await this.#performAutofill(focusedForm, selectedTabs);
  }

  /**
   * Opens the source editor for the focused form.
   *
   * @returns {Promise<void>}
   */
  async #editSources() {
    if (!(await this.#canStartInWindow())) {
      return;
    }

    const focusedForm = await this.#getFocusedForm();
    if (this.#destroyed || !focusedForm) {
      return;
    }

    const metadata = this.#getFormMetadataState(focusedForm);
    this.#startFormMetadataRequests(metadata);
    await metadata.relevantTabsPromise;

    if (
      metadata.relevantTabsStatus !== METADATA_STATUS.READY ||
      !(await this.#canStartInWindow()) ||
      this.#cannotAutofill()
    ) {
      return;
    }

    try {
      await this.#selectSources(focusedForm);
    } finally {
      if (!this.#destroyed) {
        const browser = this.browsingContext?.embedderElement;
        if (browser?.isConnected) {
          browser.focus();
        }

        this.sendAsyncMessage("SmartFormFill:ShowAutocompletePopup");
      }
    }
  }

  /**
   * Presents the source selector, which keeps the user's picks for the form.
   *
   * @param {FocusedForm} focusedForm
   *
   * @returns {Promise<void>}
   */
  async #selectSources(focusedForm) {
    if (this.#cannotAutofill()) {
      return;
    }

    const addresses = await lazy.getSavedAddresses();
    if (this.#cannotAutofill()) {
      return;
    }

    const formId = focusedForm.id;
    const result = this.#tabSelector.open({
      browser: this.browsingContext.embedderElement,
      chromeWindow: this.browsingContext.topChromeWindow,
      formId,
      tabs: this.#controller.getTabs(),
      suggestedTabs: this.#controller.getRelevantTabsFor(formId),
      addresses,
      selectedAddressGuid: this.#tabSelector.getSelectedAddress(
        focusedForm,
        addresses
      )?.guid,
      pageUrl: this.manager.documentURI.spec,
    });
    if (!result) {
      return;
    }

    await this.#telemetry.recordSourceEditor(formId, result);
  }

  /**
   * Receives messages from the child actor.
   *
   * @param {object} param
   * @param {Array<FormData> | undefined} param.data Message data.
   * @param {string} param.name The message type
   *
   * @returns {Promise<boolean> | null | undefined}
   */
  receiveMessage({ data, name }) {
    if (!this.#isAllowedInWindow()) {
      return null;
    }

    switch (name) {
      case "SmartFormFill:IsAllowed":
        return lazy.Region.init()
          .catch(error =>
            lazy.console.error("Could not initialize Region", error)
          )
          .then(() => this.#canStartInWindow());

      case "SmartFormFill:FormUpdate":
        return this.#onFormUpdate(data);

      case "SmartFormFill:FieldsFilled":
        return this.#telemetry.recordFieldsFilled(data.id, data.fieldIds);

      case "SmartFormFill:FieldOutcomes":
        return this.#telemetry.recordFieldOutcomes(data.id, data.fields);
    }

    return null;
  }

  /**
   * Destroys controller state.
   */
  didDestroy() {
    lazy.NonPrivateTabs.removeEventListener("TabChange", this);
    Services.obs.removeObserver(
      this.#windowStateObserver,
      "ai-window-state-changed"
    );
    this.#clearAutocompleteAddressLookup();
    this.#tabSelector.reset();
    this.#formReviewSession?.abort();
    this.#formReviewSession = null;
    this.#tabsChangedDuringValueGeneration = false;
    this.#sourceWindowIds.clear();
    this.#destroyed = true;
    this.#formMetadataById.clear();
    this.#telemetry.clear();
    this.#controller?.destroy();
    this.#controller = null;
  }

  /**
   * Gets the controller used for demand-driven form metadata.
   *
   * @returns {Controller}
   */
  #getController() {
    if (!this.#controller) {
      this.#controller = new lazy.SmartFormFillController(
        this.#getPageInfo(),
        this.#telemetry.requestObserver,
        () => this.#getWindowMode()
      );
    }

    return this.#controller;
  }

  /**
   * Gets the currently focused form.
   *
   * @returns {Promise<FocusedForm | null>}
   */
  #getFocusedForm() {
    return this.sendQuery("SmartFormFill:GetFocusedForm").catch(error => {
      if (!this.#destroyed) {
        lazy.console.error("Could not get focused Smart Form Fill form", error);
      }

      return null;
    });
  }

  /**
   * Gets cached metadata state for a form.
   *
   * @param {FocusedForm} focusedForm Focused form data.
   * @returns {FormMetadataState}
   */
  #getFormMetadataState(focusedForm) {
    const formData = {
      id: focusedForm.id,
      fields: focusedForm.fields,
    };
    let metadata = this.#formMetadataById.get(focusedForm.id);

    if (!metadata) {
      metadata = {
        formData,
        relevantTabsStatus: METADATA_STATUS.IDLE,
        classificationStatus: METADATA_STATUS.IDLE,
        relevantTabsPromise: null,
        classificationPromise: null,
        relevantTabsRevision: 0,
        classificationRevision: 0,
      };
      this.#formMetadataById.set(focusedForm.id, metadata);
      this.#telemetry.startFlow(focusedForm.id);
    } else if (this.#hasFormChanged(metadata.formData, formData)) {
      this.#invalidateFormMetadata(metadata, formData);
    }

    return metadata;
  }

  /**
   * Checks whether fields were added to or removed from a form, or whether any
   * of its fields changed in a way that changes what the model is told about
   * it. Labels and nearby text are left out, since validation messages change
   * them.
   *
   * @param {FormData} previousFormData Previously cached form data.
   * @param {FormData} formData Current form data.
   * @returns {boolean} Whether the form fields or their classification changed.
   */
  #hasFormChanged(previousFormData, formData) {
    if (previousFormData.fields.length !== formData.fields.length) {
      return true;
    }

    const previousFieldsById = new Map(
      previousFormData.fields.map(field => [field.id, field])
    );
    return formData.fields.some(field => {
      const previousField = previousFieldsById.get(field.id);
      return !previousField || this.#hasFieldChanged(previousField, field);
    });
  }

  /**
   * Checks whether a field changed in a way that changes what the model is
   * told about it. An autocomplete of "on" or "off" says nothing about the
   * field's type, so switching to one is ignored, to keep sites that switch to
   * "off" on focus from invalidating on every focus change.
   *
   * @param {FieldData} previousField
   * @param {FieldData} field
   * @returns {boolean}
   */
  #hasFieldChanged(previousField, field) {
    const isAutocompleteChanged =
      previousField.autocomplete !== field.autocomplete &&
      !["on", "off"].includes(field.autocomplete);

    return (
      isAutocompleteChanged ||
      ["localGuess", "name", "inputType", "maxlength"].some(
        key => previousField[key] !== field[key]
      )
    );
  }

  /**
   * Invalidates cached model metadata after a form change.
   *
   * @param {FormMetadataState} metadata Metadata to invalidate.
   * @param {FormData} formData Updated form data.
   */
  #invalidateFormMetadata(metadata, formData) {
    ++metadata.relevantTabsRevision;
    ++metadata.classificationRevision;
    metadata.formData = formData;
    metadata.relevantTabsStatus = METADATA_STATUS.IDLE;
    metadata.classificationStatus = METADATA_STATUS.IDLE;
    metadata.relevantTabsPromise = null;
    metadata.classificationPromise = null;
    this.#controller.invalidateForm(formData.id);

    // The round this form was on is superseded, so its events stop sharing a
    // flow with the ones the next round will record.
    this.#telemetry.startFlow(formData.id);
  }

  /**
   * Starts missing metadata requests for a form.
   *
   * @param {FormMetadataState} metadata Form metadata state.
   */
  #startFormMetadataRequests(metadata) {
    if (metadata.relevantTabsStatus === METADATA_STATUS.IDLE) {
      this.#loadRelevantTabs(metadata);
    }

    if (metadata.classificationStatus === METADATA_STATUS.IDLE) {
      this.#loadFieldClassifications(metadata);
    }
  }

  /**
   * Requests relevant tabs for a form.
   *
   * @param {FormMetadataState} metadata Form metadata state.
   * @returns {Promise<void>}
   */
  #loadRelevantTabs(metadata) {
    const revision = metadata.relevantTabsRevision;
    metadata.relevantTabsStatus = METADATA_STATUS.LOADING;

    const request = this.#getController()
      .findRelevantTabs(metadata.formData)
      .catch(error => {
        if (revision === metadata.relevantTabsRevision && !this.#destroyed) {
          lazy.console.error("Could not find relevant tabs", error);
        }
      })
      .then(() => {
        if (revision !== metadata.relevantTabsRevision || this.#destroyed) {
          return;
        }

        metadata.relevantTabsStatus = METADATA_STATUS.READY;
        this.sendAsyncMessage("SmartFormFill:RefreshAutocomplete");
      })
      .finally(() => {
        if (revision === metadata.relevantTabsRevision) {
          metadata.relevantTabsPromise = null;
        }
      });

    metadata.relevantTabsPromise = request;
    return request;
  }

  /**
   * Requests field classifications for a form.
   *
   * @param {FormMetadataState} metadata Form metadata state.
   * @returns {Promise<void>}
   */
  #loadFieldClassifications(metadata) {
    const revision = metadata.classificationRevision;
    metadata.classificationStatus = METADATA_STATUS.LOADING;

    const request = this.#getController()
      .classifyFields(metadata.formData)
      .then(() => {
        if (revision === metadata.classificationRevision && !this.#destroyed) {
          metadata.classificationStatus = METADATA_STATUS.READY;
        }
      })
      .catch(error => {
        if (revision !== metadata.classificationRevision || this.#destroyed) {
          return;
        }

        metadata.classificationStatus = METADATA_STATUS.FAILED;
        lazy.console.error("Could not classify Smart Form Fill fields", error);
        this.sendAsyncMessage("SmartFormFill:RefreshAutocomplete");
      })
      .finally(() => {
        if (revision === metadata.classificationRevision) {
          metadata.classificationPromise = null;
        }
      });

    metadata.classificationPromise = request;
    return request;
  }

  /**
   * Triggers autofill for the focused form with its selected sources.
   *
   * @param {FocusedForm} focusedForm
   * @param {Array<SelectedTab>} selectedTabs
   *
   * @returns {Promise<void>}
   */
  async #performAutofill(focusedForm, selectedTabs) {
    if (this.#formReviewSession) {
      return;
    }

    const generation = ++this.#autofillGeneration;

    if (!focusedForm || this.#cannotApplyAutofill(generation)) {
      return;
    }

    const reviewSessionPromise = this.#openFormReview(
      focusedForm.id,
      generation
    );

    const [{ pageText, tabContentById }, addresses] = await Promise.all([
      lazy.getSourceTexts(
        this.manager,
        selectedTabs
          .map(({ id }) => this.#controller.getTabData(id))
          .filter(Boolean),
        this.#getWindowMode()
      ),
      lazy.getSavedAddresses(),
    ]);

    const canStillStart = await this.#canStartInWindow();
    if (this.#cannotApplyAutofill(generation)) {
      return;
    }

    if (!canStillStart) {
      this.#formReviewSession?.abort();
      return;
    }

    this.#telemetry.recordTabSelectionOutcome(
      focusedForm.id,
      this.#controller.getRelevantTabsFor(focusedForm.id),
      selectedTabs
    );

    // Handle value generation errors here in case it errors before the dialog is
    // ready.
    const generationPromise = this.#controller
      .autofill(
        focusedForm.id,
        focusedForm.emptyFieldIds,
        selectedTabs,
        tabContentById,
        pageText,
        this.#tabSelector.getSelectedAddress(focusedForm, addresses)
      )
      .then(result => ({ result, error: null }))
      .catch(error => ({ result: null, error }));

    let reviewSession;
    try {
      reviewSession = await reviewSessionPromise;
    } catch (error) {
      this.#cancelFormReviewGeneration(focusedForm.id, generation);
      throw error;
    }

    if (!reviewSession) {
      this.#cancelFormReviewGeneration(focusedForm.id, generation);
      return;
    }

    if (this.#cannotApplyAutofill(generation)) {
      return;
    }

    const generationResult = await generationPromise;
    if (generationResult.error) {
      if (!this.#cannotApplyAutofill(generation)) {
        lazy.console.error(
          "Could not generate Smart Form Fill values",
          generationResult.error
        );

        this.#finishFormReviewGeneration(reviewSession, generation, {
          errorType: lazy.FORM_REVIEW_ERRORS.GENERATION_FAILED,
        });
      }
      return;
    }

    if (this.#cannotApplyAutofill(generation)) {
      return;
    }

    const fields = generationResult.result
      ? this.#getFormReviewFields(generationResult.result)
      : [];
    this.#telemetry.setReviewValues(focusedForm.id, fields);
    this.#finishFormReviewGeneration(
      reviewSession,
      generation,
      fields.length
        ? { fields }
        : {
            errorType: lazy.FORM_REVIEW_ERRORS.NO_SUGGESTIONS,
          }
    );
  }

  /**
   * Opens the form review dialog while suggestion generation begins.
   *
   * @param {string} formId The stable form ID.
   * @param {number} generation The current autofill generation.
   *
   * @returns {Promise<SmartFormFillReviewSession | null>}
   *   The initialized review session, or null if it could not be opened.
   */
  async #openFormReview(formId, generation) {
    if (this.#formReviewSession || this.#destroyed) {
      return null;
    }

    const browser = this.browsingContext.embedderElement;
    const chromeWindow = this.browsingContext.topChromeWindow;
    if (!browser || !chromeWindow?.gBrowser) {
      return null;
    }

    const session = new lazy.SmartFormFillReviewSession({
      browser,
      chromeWindow,
      onCancelGeneration: () =>
        this.#cancelFormReviewGeneration(formId, generation),
      onClose: closedSession => this.#onFormReviewClosed(closedSession),
      onFill: fields => this.#fillReviewedFields(formId, fields),
    });
    this.#formReviewSession = session;

    let ready = false;
    try {
      ready = await session.open();
    } finally {
      if (!ready && this.#formReviewSession === session) {
        this.#formReviewSession = null;
      }
    }

    return ready ? session : null;
  }

  /**
   * Sends a completed generation result to the form review session.
   *
   * @param {SmartFormFillReviewSession} session
   *   The session associated with the generation request.
   * @param {number} generation The completed autofill generation.
   * @param {FormReviewGenerationResult} result The generation outcome.
   * @returns {void}
   */
  #finishFormReviewGeneration(session, generation, result) {
    if (
      this.#formReviewSession !== session ||
      this.#cannotApplyAutofill(generation)
    ) {
      return;
    }

    if (session.completeGeneration(result)) {
      this.#refreshDeferredTabData();
    }
  }

  /**
   * Clears parent state after a form-review session closes.
   *
   * @param {SmartFormFillReviewSession} session The closed session.
   * @returns {void}
   */
  #onFormReviewClosed(session) {
    if (this.#formReviewSession !== session) {
      return;
    }

    this.#formReviewSession = null;
    this.#refreshDeferredTabData();
  }

  /**
   * Invalidates tab metadata that changed during value generation.
   *
   * @returns {void}
   */
  #refreshDeferredTabData() {
    if (!this.#tabsChangedDuringValueGeneration) {
      return;
    }

    this.#tabsChangedDuringValueGeneration = false;
    this.#invalidateTabMetadata();
  }

  /**
   * Cancels suggestion generation associated with the open review dialog.
   *
   * @param {string} formId The form whose generation should be cancelled.
   * @param {number} generation The generation associated with the session.
   * @returns {void}
   */
  #cancelFormReviewGeneration(formId, generation) {
    if (this.#destroyed || generation !== this.#autofillGeneration) {
      return;
    }

    ++this.#autofillGeneration;
    this.#controller.cancelAutofill(formId);
  }

  /**
   * Enriches generated values with current serialized field metadata for the
   * review UI. Values for fields that no longer exist are omitted.
   *
   * @param {FillFormResult} result The generated form values.
   *
   * @returns {Array<FormReviewField>}
   *   Current fields and their generated values to present for review.
   */
  #getFormReviewFields(result) {
    const formData = this.#formMetadataById.get(result.id)?.formData;
    const fieldDataById = new Map(
      formData?.fields.map(field => [field.id, field]) ?? []
    );
    const reviewFields = [];

    for (const { id, value } of result.fields) {
      const fieldData = fieldDataById.get(id);
      if (!fieldData) {
        continue;
      }

      reviewFields.push({
        id,
        label: fieldData.label ?? "",
        placeholder: fieldData.placeholder ?? "",
        name: fieldData.name ?? "",
        value,
      });
    }

    return reviewFields;
  }

  /**
   * Sends reviewed values to the content actor for filling.
   *
   * @param {string} formId The stable form ID.
   * @param {Array<{id: string, value: string}>} fields
   *   The reviewed values approved by the session.
   * @returns {Promise<FormReviewFillResult>} The form-filling result.
   */
  async #fillReviewedFields(formId, fields) {
    if (this.#destroyed) {
      return {
        hasErrors: true,
        cancelled: false,
        filledFieldCount: 0,
      };
    }

    this.#telemetry.recordFieldReviewOutcomes(formId, fields);

    try {
      const result = await this.sendQuery("SmartFormFill:FillForm", {
        id: formId,
        fields: fields.filter(({ value }) => value.trim() !== ""),
      });

      if (!result) {
        return {
          hasErrors: true,
          cancelled: false,
          filledFieldCount: 0,
        };
      }

      return {
        hasErrors: !!result.hasErrors,
        cancelled: !!result.cancelled,
        filledFieldCount: result.filledFieldCount,
      };
    } catch (error) {
      if (!this.#destroyed) {
        lazy.console.error("Could not fill Smart Form Fill values", error);
      }
      return {
        hasErrors: true,
        cancelled: false,
        filledFieldCount: 0,
      };
    }
  }

  /**
   * Gets information about the current page.
   *
   * @returns {PageInfo}
   */
  #getPageInfo() {
    const windowGlobal = this.manager;

    return {
      url: windowGlobal.documentURI.spec,
      title: windowGlobal.documentTitle,
    };
  }

  /**
   * Gets the IDs of the windows this form reads source tabs from.
   *
   * @returns {Set<number>}
   */
  #getSourceWindowIds() {
    return new Set(
      lazy
        .getTabSourceWindows({ windowMode: this.#getWindowMode() })
        .map(window => window.windowGlobalChild.innerWindowId)
    );
  }

  /**
   * @returns {WindowMode} The kind of window this browser is in.
   */
  #getWindowMode() {
    return lazy.AIWindow.isAIWindowActive(this.browsingContext.topChromeWindow)
      ? "smart"
      : "classic";
  }

  /**
   * Invalidates tab-dependent metadata for all tracked forms.
   */
  #invalidateTabMetadata() {
    if (this.#destroyed || !this.#controller) {
      return;
    }

    for (const metadata of this.#formMetadataById.values()) {
      ++metadata.relevantTabsRevision;
      metadata.relevantTabsPromise = null;
      metadata.relevantTabsStatus = METADATA_STATUS.IDLE;
    }

    this.#controller.invalidateTabs();
    this.sendAsyncMessage("SmartFormFill:RefreshAutocomplete");
  }

  /**
   * Checks whether autofill can run.
   *
   * @returns {boolean}
   */
  #cannotAutofill() {
    if (!this.#isAllowedInWindow()) {
      return true;
    }

    return !this.#controller;
  }

  /**
   * Checks whether autofill results may still be applied.
   *
   * @param {number} generation
   *
   * @returns {boolean}
   */
  #cannotApplyAutofill(generation) {
    return this.#cannotAutofill() || generation !== this.#autofillGeneration;
  }

  /**
   * Checks whether Smart Form Fill is allowed in this browser's window, a Smart
   * Window, or a Classic Window for users who accepted the Terms of Use.
   *
   * @returns {boolean}
   */
  #isAllowedInWindow() {
    if (this.#destroyed || !this.manager) {
      return false;
    }

    const inSmartWindow = lazy.AIWindow.isAIWindowActive(
      this.browsingContext.topChromeWindow
    );
    const allowedInClassicWindow =
      lazy.SFF_ENABLE_IN_CLASSIC &&
      lazy.AIWindow.isEnabled &&
      !this.browsingContext.usePrivateBrowsing;
    if (!inSmartWindow && !allowedInClassicWindow) {
      return false;
    }

    return lazy.SmartWindowAvailability.isAvailable("smartformfill");
  }

  /**
   * Checks whether Smart Form Fill can start here. A Classic Window also needs
   * usable auth, since nothing there prompts the user to sign in.
   *
   * @returns {Promise<boolean>}
   */
  async #canStartInWindow() {
    if (!this.#isAllowedInWindow()) {
      return false;
    }
    if (this.#getWindowMode() === "smart") {
      return true;
    }

    const hasAccess = await lazy.AuthProvider.hasAccess();
    return hasAccess && this.#isAllowedInWindow();
  }

  /**
   * Message handler for "SmartFormFill:FormUpdate"
   *
   * @param {Array<FormData>} formDataList
   */
  #onFormUpdate(formDataList) {
    if (this.#destroyed || !Array.isArray(formDataList)) {
      return;
    }

    const formsById = new Map(
      formDataList.map(formData => [formData.id, formData])
    );

    for (const [formId, metadata] of this.#formMetadataById) {
      const formData = formsById.get(formId);

      if (!formData) {
        ++metadata.relevantTabsRevision;
        ++metadata.classificationRevision;
        this.#controller.invalidateForm(formId);
        this.#formMetadataById.delete(formId);
        this.#telemetry.endFlow(formId);
        this.#tabSelector.forget(formId);
        continue;
      }

      if (this.#hasFormChanged(metadata.formData, formData)) {
        this.#invalidateFormMetadata(metadata, formData);
      }
    }
  }

  /*
   * AutoComplete-related functions
   */

  /**
   * Gets the Smart Form Fill autocomplete entry for the focused field.
   *
   * SmartFormFillAutocomplete calls this when an autocomplete provider
   * requests Smart Form Fill entries.
   *
   * @param {string} _searchString
   *   The current autocomplete search string. Smart Form Fill does not
   *   currently filter its entry using this value.
   * @param {{ focusElementId?: string }} options
   *   Options supplied by SmartFormFillChild.
   * @returns {Promise<{ entries: Array<object> } | null>}
   *   An object containing the Smart Form Fill entry, or null when the entry
   *   should not be shown.
   */
  async searchAutoCompleteEntries(_searchString, options) {
    if (!(await this.#canStartInWindow())) {
      return null;
    }

    const focusedForm = await this.#getFocusedForm();

    // Every provider that injects the Smart Form Fill entry funnels through
    // here, so this is where the entry is kept out of a field the user has
    // already put a value in, or is typing in.
    if (
      this.#destroyed ||
      !focusedForm?.emptyFieldIds.has(focusedForm.focusedFieldId)
    ) {
      return null;
    }

    const metadata = this.#getFormMetadataState(focusedForm);

    if (metadata.classificationStatus === METADATA_STATUS.FAILED) {
      return null;
    }

    this.#startFormMetadataRequests(metadata);
    return this.#createAutocompleteEntries(focusedForm, options.focusElementId);
  }

  /**
   * Builds the autocomplete entry and prepares its parent-only source data.
   *
   * @param {FocusedForm} focusedForm The form containing the focused field.
   * @param {string | undefined} focusElementId The autocomplete field identifier.
   * @returns {Promise<{entries: Array<object>} | null>} The entry, if available.
   */
  async #createAutocompleteEntries(focusedForm, focusElementId) {
    const addresses = await this.#getAutocompleteAddresses(
      focusedForm.focusedFieldId
    );
    if (this.#destroyed || !this.#controller) {
      return null;
    }

    const selectedAddress = this.#tabSelector.getSelectedAddress(
      focusedForm,
      addresses
    );
    this.#autocompleteFormId = focusedForm.id;
    this.#autocompleteAddressSource = selectedAddress
      ? lazy.getAddressDisplayData(selectedAddress)
      : null;

    const availableTabs = this.#controller.getTabs().length;
    const entries = await lazy.SmartFormFillAutocomplete.createItemsAsync({
      sffActor: this,
      formId: focusedForm.id,
      focusElementId,
      availableTabs,
      hasSavedAddresses: Boolean(addresses.length),
      hasSelectedAddress: Boolean(selectedAddress),
    });

    return entries.length ? { entries } : null;
  }

  /**
   * Reads the saved addresses or reuses the lookup for the current open popup.
   *
   * @param {string} focusedFieldId The field associated with the popup.
   * @returns {Promise<Array<object>>} The saved address records.
   */
  #getAutocompleteAddresses(focusedFieldId) {
    const popup = this.browsingContext.top.embedderElement?.autoCompletePopup;
    const lookup = this.#autocompleteAddressLookup;
    if (
      popup?.popupOpen &&
      lookup?.popup === popup &&
      lookup.focusedFieldId === focusedFieldId
    ) {
      return lookup.addresses;
    }

    this.#clearAutocompleteAddressLookup();
    const addresses = lazy.getSavedAddresses();
    if (popup) {
      this.#autocompleteAddressLookup = { popup, focusedFieldId, addresses };
      popup.addEventListener("popuphidden", this.#onAutocompletePopupHidden);
    }
    return addresses;
  }

  /**
   * Discards the address lookup when its popup closes.
   *
   * @param {Event} event The popuphidden event.
   */
  #onAutocompletePopupHidden = event => {
    if (event.target === this.#autocompleteAddressLookup?.popup) {
      this.#clearAutocompleteAddressLookup();
    }
  };

  /**
   * Clears the cached lookup and removes its popup listener.
   */
  #clearAutocompleteAddressLookup() {
    this.#autocompleteAddressLookup?.popup.removeEventListener(
      "popuphidden",
      this.#onAutocompletePopupHidden
    );
    this.#autocompleteAddressLookup = null;
  }

  /**
   * Adds parent-only source metadata after the autocomplete popup opens.
   */
  onAutoCompletePopupOpened() {
    this.#updateAutoCompletePopupSources();
  }

  /**
   * Adds parent-only source metadata after an open autocomplete popup updates.
   */
  onAutoCompletePopupUpdated() {
    this.#updateAutoCompletePopupSources();
  }

  /**
   * Updates the current Smart Form Fill row with its relevant tab sources.
   */
  #updateAutoCompletePopupSources() {
    if (this.#destroyed) {
      return;
    }

    const formId = this.#autocompleteFormId;
    if (!formId || !this.areRelevantTabsReady(formId)) {
      return;
    }

    lazy.SmartFormFillAutocomplete.updatePopupSources({
      browser: this.browsingContext.top.embedderElement,
      sources: [
        ...(this.#autocompleteAddressSource
          ? [this.#autocompleteAddressSource]
          : []),
        ...this.getSelectedTabSources(formId),
      ],
    });
  }

  /**
   * Handles selection of a Smart Form Fill autocomplete action.
   *
   * AutoCompleteParent calls this using the action name stored in the selected
   * entry's comment metadata.
   *
   * @param {string} message
   *   The selected autocomplete action name.
   * @returns {Promise<void> | undefined}
   *   The autofill operation for the primary action, or undefined for an
   *   unsupported action.
   */
  onAutoCompleteEntrySelected(message) {
    if (this.#destroyed) {
      return undefined;
    }

    switch (message) {
      case "SmartFormFill:Start":
        return this.triggerAutofill();

      case "SmartFormFill:EditSources":
        return this.#editSources();
    }

    return undefined;
  }

  /**
   * Gets display data for tabs selected for a form.
   *
   * @param {string} formId Stable form identifier.
   * @returns {Array<SmartFormFillAutocompleteSource>}
   *   Display data for selected tabs, or an empty array when unavailable.
   */
  getSelectedTabSources(formId) {
    if (!this.#controller) {
      return [];
    }

    return this.#tabSelector.getSelectedSources(
      formId,
      this.#controller.getRelevantTabsFor(formId),
      this.#controller.getTabs()
    );
  }

  /**
   * Checks whether relevant-tab selection has completed for a form.
   *
   * @param {string} formId Stable form identifier.
   * @returns {boolean} Whether the relevant-tab result can be displayed.
   */
  areRelevantTabsReady(formId) {
    if (this.#destroyed) {
      return false;
    }

    return (
      this.#formMetadataById.get(formId)?.relevantTabsStatus ===
      METADATA_STATUS.READY
    );
  }

  /**
   * Whether Smart Form Fill has tabs available as context sources.
   *
   * @type {boolean}
   */
  get hasSourceTabs() {
    return Boolean(this.#controller?.hasSourceTabs);
  }
}
