/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const { UrlTokenizer } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/UrlTokenizer.sys.mjs"
);
const { NonPrivateTabs } = ChromeUtils.importESModule(
  "resource:///modules/OpenTabs.sys.mjs"
);

const FORM_URL =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartformfill/test_smartformfill_autocomplete.html";
const SOURCE_URL = "https://example.org/";
const CREDIT_CARD_FORM_URL =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartformfill/test_smartformfill_credit_card.html";
const FIELD_HEURISTICS_FORM_URL =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartformfill/test_smartformfill_field_heuristics.html";
const ENABLE_IN_CLASSIC_PREF =
  "browser.smartwindow.smartformfill.enableInClassic";
const SMART_FORM_FILL_PREF = "browser.smartwindow.smartformfill.enabled";
const MIN_FORM_FIELDS_PREF = "browser.smartwindow.smartformfill.minFormFields";
const TOU_CONSENT_PREF = "browser.smartwindow.tos.consentTime";

const SMART_FORM_FILL_MODEL_PURPOSE = "smart-form-fill";
const FIELD_CLASSIFICATION_SCHEMA = "SmartFormFillFieldClassification";
const RELEVANT_TABS_SCHEMA = "SmartFormFillRelevantTabs";
const FORM_VALUES_SCHEMA = "SmartFormFillFormValues";

const SMART_FORM_FILL_PROMPT_MODULES = {
  "field-detection-system-instructions": "Test system prompt.",
  "field-detection-user-data": '{"fields": {fields}}',
  "tab-selection-system-instructions": "Test system prompt.",
  "tab-selection-user-data": '{"tabs": {tabs}}',
  "value-generation-system-instructions": "Test system prompt.",
  "value-generation-user-data": '{"fields": {fields}}',
};

const SMART_FORM_FILL_REMOTE_SETTINGS_RECORDS = [
  {
    kind: "params",
    feature: "smart-form-fill",
    model: "test-model",
    service_type: "ai",
    purpose: SMART_FORM_FILL_MODEL_PURPOSE,
    parameters: {},
    modules: Object.keys(SMART_FORM_FILL_PROMPT_MODULES).map(name => ({
      name,
      version: "v2.0",
    })),
    version: promptRecordVersion("smart-form-fill"),
    is_default: true,
  },
  ...Object.entries(SMART_FORM_FILL_PROMPT_MODULES).map(
    ([module, prompts]) => ({
      kind: "module",
      feature: "smart-form-fill",
      module,
      model: "test-model",
      prompts,
      version: "v2.0",
    })
  ),
];

/**
 * Gives each test in the enclosing `describe` a fresh tab in a shared Smart
 * Window with the Smart Form Fill autocomplete test environment, and restores
 * it after the test, including when its setup threw partway through.
 *
 * @returns {AIWindowTestPage} The running test's page, whose `engine` is its
 *   mock engine.
 */
function useSmartFormFillAutocompleteTest() {
  useHomeRegion("US");

  beforeEach(() => {
    _setRemoteClientForTesting({
      get: async () => [
        ...MOCK_RS_RECORDS,
        ...SMART_FORM_FILL_REMOTE_SETTINGS_RECORDS,
      ],
    });
  });

  afterEach(() => {
    _setRemoteClientForTesting({
      get: async () => MOCK_RS_RECORDS,
    });
  });

  useFilePrefs([
    [SMART_FORM_FILL_PREF, true],
    // The test forms are smaller than the minimum the feature ships with.
    [MIN_FORM_FIELDS_PREF, 1],
    // Once the password manager has processed a form, it closes the popup
    // of a focused username field. Tests with a saved login turn it on with
    // `openFormWithSavedLogin`.
    ["signon.rememberSignons", false],
  ]);

  return useSharedAIWindow({ engine: true, blankTab: true });
}

/**
 * Gives each test in the enclosing `describe` the test form in a shared window
 * switched to Classic Window, for a signed-in user who accepted the Terms of
 * Use, with Smart Form Fill turned on there.
 *
 * @returns {AIWindowTestPage & {isSignedIn: ?object}} The running test's page,
 *   with the stub of `AuthProvider.isSignedIn`.
 */
function useClassicWindowForm() {
  const page = useSmartFormFillAutocompleteTest();
  page.isSignedIn = null;
  const sandbox = useSandbox();
  usePrefs([
    [ENABLE_IN_CLASSIC_PREF, true],
    [TOU_CONSENT_PREF, 1],
  ]);

  beforeEach(async () => {
    page.isSignedIn = sandbox.stub(AuthProvider, "isSignedIn").resolves(true);
    AIWindow.toggleAIWindow(page.win, false);
    await promiseNavigateAndLoad(page.win.gBrowser.selectedBrowser, FORM_URL);
  });

  return page;
}

/**
 * Saves a login for the test form, then opens the form in a new tab and waits
 * until the password manager has processed it.
 *
 * @param {Window} win Window to open the form in.
 */
async function openFormWithSavedLogin(win) {
  const { LoginTestUtils } = ChromeUtils.importESModule(
    "resource://testing-common/LoginTestUtils.sys.mjs"
  );
  const { LoginManagerParent } = ChromeUtils.importESModule(
    "resource://gre/modules/LoginManagerParent.sys.mjs"
  );
  await SpecialPowers.pushPrefEnv({
    set: [
      ["signon.rememberSignons", true],
      ["signon.showAutoCompleteFooter", true],
      // Autofilling writes to the field asynchronously, which cancels an
      // autocomplete search that is already in flight.
      ["signon.autofillForms", false],
    ],
  });
  onTestFinished(() => SpecialPowers.popPrefEnv());

  const savedLogin = LoginTestUtils.testData.formLogin({
    origin: "https://example.com",
    formActionOrigin: "https://example.com",
    username: "saved@example.com",
    password: "password",
    usernameField: "email",
    passwordField: "password",
  });
  await Services.logins.addLoginAsync(savedLogin);
  onTestFinished(() => Services.logins.removeLoginAsync(savedLogin));

  const processed = Promise.withResolvers();
  LoginManagerParent.setListenerForTests((message, { browsingContext }) => {
    if (
      message === "FormProcessed" &&
      browsingContext.top.embedderElement === win.gBrowser.selectedBrowser
    ) {
      processed.resolve();
    }
  });
  onTestFinished(() => LoginManagerParent.setListenerForTests(null));

  // Private tabs send no tab change.
  const tabUpdated = PrivateBrowsingUtils.isWindowPrivate(win)
    ? null
    : waitForTabChange("TabAttrModified");
  await BrowserTestUtils.openNewForegroundTab(win.gBrowser, FORM_URL);
  await Promise.all([tabUpdated, processed.promise]);
}

/**
 * Gets the structured-response schema requested by a model call.
 *
 * @param {object} request Captured model request.
 *
 * @returns {string} Requested schema name.
 */
function getModelRequestSchema(request) {
  return request.inferenceParams.response_format.json_schema.name;
}

/**
 * Parses the test data from a model request's user prompt.
 *
 * @param {object} request Captured model request.
 *
 * @returns {object} Parsed request data.
 */
function getModelRequestData(request) {
  const userMessage = request.args.findLast(message => message.role === "user");

  if (!userMessage || typeof userMessage.content !== "string") {
    throw new Error("Smart Form Fill request has no user prompt");
  }

  return JSON.parse(userMessage.content);
}

/**
 * Responds to one field-classification or relevant-tabs request.
 *
 * @param {string} schemaName Requested schema name.
 * @param {object} requestData Parsed request data.
 * @param {(response: string) => void} respond Resolves the model request.
 * @param {string | null | undefined} selectedSourceUrl Source tab to select.
 */
function respondToMetadataRequest(
  schemaName,
  requestData,
  respond,
  selectedSourceUrl
) {
  switch (schemaName) {
    case FIELD_CLASSIFICATION_SCHEMA:
      respond(
        JSON.stringify({
          fields: requestData.fields.map(field => ({
            id: field.id,
            type: field.inputType,
            confidence: "high",
          })),
        })
      );
      return;

    case RELEVANT_TABS_SCHEMA: {
      const selectedSourceToken = selectedSourceUrl
        ? new UrlTokenizer().encodeToken(selectedSourceUrl, false)
        : null;
      const source = requestData.tabs.find(
        tab => tab.url === selectedSourceToken
      );
      respond(
        JSON.stringify({
          selectedTabs: source
            ? [
                {
                  id: source.id,
                  relevance: "high",
                  reason: "Test source",
                },
              ]
            : [],
        })
      );
      return;
    }
  }

  throw new Error(`Unexpected Smart Form Fill schema: ${schemaName}`);
}

/**
 * Captures and answers metadata requests made through the Smart Form Fill
 * model integration.
 *
 * @param {MockEngineManager} engine Mock model manager.
 * @param {object} [options] Request capture options.
 * @param {Array<string>} [options.expectedSchemas] Schemas to capture.
 * @param {string | null} [options.selectedSourceUrl] Source tab to select.
 * @param {Array<string>} [options.failedSchemas] Schemas to reject.
 * @param {boolean} [options.ignoreOtherSchemas] Leaves other requests pending
 *   for the caller to handle.
 *
 * @returns {Promise<Map<string, object>>} Request data by schema.
 */
async function captureMetadataRequests(
  engine,
  {
    expectedSchemas = [FIELD_CLASSIFICATION_SCHEMA, RELEVANT_TABS_SCHEMA],
    selectedSourceUrl = null,
    failedSchemas = [],
    ignoreOtherSchemas = false,
  } = {}
) {
  const requestDataBySchema = new Map();

  while (requestDataBySchema.size < expectedSchemas.length) {
    const { request, reject, respond } = await engine.captureRequest({
      purpose: SMART_FORM_FILL_MODEL_PURPOSE,
      predicate: pending =>
        !ignoreOtherSchemas ||
        expectedSchemas.includes(getModelRequestSchema(pending)),
    });
    const schemaName = getModelRequestSchema(request);
    const expected = expectedSchemas.includes(schemaName);
    const unique = !requestDataBySchema.has(schemaName);
    Assert.ok(expected, `The ${schemaName} request should be expected`);
    Assert.ok(unique, `The ${schemaName} request should only run once`);
    if (!expected || !unique) {
      const captured = [...requestDataBySchema.keys()].join(", ") || "none";
      const error = new Error(
        `Unexpected Smart Form Fill metadata request: ${schemaName}, ` +
          `after: ${captured}, with: ${request.args.at(-1).content}`
      );
      reject(error);
      throw error;
    }
    const requestData = getModelRequestData(request);
    requestDataBySchema.set(schemaName, requestData);
    if (failedSchemas.includes(schemaName)) {
      reject(new Error(`Test failure for ${schemaName}`));
    } else {
      respondToMetadataRequest(
        schemaName,
        requestData,
        respond,
        selectedSourceUrl
      );
    }
  }

  return requestDataBySchema;
}

/**
 * Resolves expected metadata requests and waits for the refreshed row.
 *
 * @param {XULPopupElement} popup Autocomplete popup.
 * @param {MockEngineManager} engine Mock model manager.
 * @param {Array<string>} expectedSchemas Schemas expected by the test.
 * @param {string | null | undefined} selectedSourceUrl Source tab to select.
 * @param {Array<string>} failedSchemas Schemas whose requests should fail.
 *
 * @returns {Promise<{
 *   row: HTMLElement,
 *   requestDataBySchema: Map<string, object>
 * }>} Updated row and metadata request data handled while waiting.
 */
async function waitForMetadataAndUpdatedRow(
  popup,
  engine,
  expectedSchemas,
  selectedSourceUrl,
  failedSchemas
) {
  const requestDataBySchema = await captureMetadataRequests(engine, {
    expectedSchemas,
    selectedSourceUrl,
    failedSchemas,
    ignoreOtherSchemas: true,
  });
  // A tab change can ask for the same metadata again before the row loads,
  // and the row stays loading until that repeat is answered too.
  let loaded = false;
  (async () => {
    while (!loaded) {
      const { request, reject, respond } = await engine.captureRequest({
        purpose: SMART_FORM_FILL_MODEL_PURPOSE,
        predicate: pending =>
          expectedSchemas.includes(getModelRequestSchema(pending)),
      });
      if (loaded) {
        return;
      }
      const schemaName = getModelRequestSchema(request);
      if (failedSchemas.includes(schemaName)) {
        reject(new Error(`Test failure for ${schemaName}`));
      } else {
        respondToMetadataRequest(
          schemaName,
          getModelRequestData(request),
          respond,
          selectedSourceUrl
        );
      }
    }
  })();
  const row = await waitForLoadedSmartFormFillRow(popup);
  loaded = true;
  return { row, requestDataBySchema };
}

/**
 * Hovers the Smart Form Fill row until autocomplete pointer-selects it. The
 * popup drops a mousemove before it opens or within 30ms of the last one, and
 * a refresh can replace the row, so each attempt finds the current row.
 *
 * @param {Window} win
 * @param {XULPopupElement} popup
 * @returns {Promise<HTMLElement>} The selected row.
 */
async function pointerSelectSmartFormFillRow(win, popup) {
  let row;
  await TestUtils.waitForCondition(() => {
    const item = popup.querySelector(
      '[originaltype="smartFormFill"]:not([collapsed="true"])'
    );
    row = item?.querySelector("autocomplete-row-item");
    if (!row || popup.state != "open") {
      return false;
    }
    popup.mLastMoveTime = 0;
    EventUtils.synthesizeMouseAtCenter(row, { type: "mousemove" }, win);
    return item.hasAttribute("selected");
  }, "Waiting for the Smart Form Fill row to be pointer-selected");
  return row;
}

/**
 * Waits for autocomplete to render the active Smart Form Fill result.
 *
 * @param {XULPopupElement} popup
 * @returns {Promise<HTMLElement>}
 */
async function waitForLoadedSmartFormFillRow(popup) {
  const row = await waitForChange(
    popup.richlistbox,
    () => {
      const item = popup.querySelector(
        '[originaltype="smartFormFill"]:not([collapsed="true"])'
      );
      const candidate = item?.querySelector("autocomplete-row-item");
      return (
        candidate?.type === "smartFormFill" && !candidate.loading && candidate
      );
    },
    "The Smart Form Fill row shows its loaded result"
  );
  await row.updateComplete;
  return row;
}

/**
 * Observes a matching message after it has run in the real parent actor.
 *
 * @param {SmartFormFillParent} actor
 * @param {string} name - Message name.
 * @param {Function} [matches] - Checks the message payload.
 * @returns {Promise<void>}
 */
function waitForFormFillMessage(actor, name, matches = () => true) {
  const received = Promise.withResolvers();
  const receiveMessage = actor.receiveMessage;
  const spy = sinon.stub(actor, "receiveMessage").callsFake(function (message) {
    const result = receiveMessage.call(this, message);
    if (message.name === name && matches(message.data)) {
      received.resolve(result);
    }
    return result;
  });
  const restore = () => {
    if (actor.receiveMessage === spy) {
      spy.restore();
    }
  };
  onTestFinished(restore);
  return received.promise.finally(restore);
}

/**
 * Waits for a Smart Form Fill dialog to open. A caller inspecting a
 * completed round can also match an already open dialog.
 *
 * @param {SubDialogManager} manager
 * @param {string} selector - Element identifying the dialog document.
 * @param {object} [options]
 * @param {boolean} [options.includeOpen] - Accept an existing dialog.
 * @returns {Promise<SubDialog>}
 */
async function waitForFormFillDialog(
  manager,
  selector,
  { includeOpen = false } = {}
) {
  const matches = dialog =>
    dialog._frame.contentDocument?.querySelector(selector);
  let dialog = includeOpen && manager.dialogs.find(matches);
  if (!dialog) {
    const opened = Promise.withResolvers();
    const controller = new AbortController();
    onTestFinished(() => controller.abort());
    manager._dialogStack.addEventListener(
      "dialogopen",
      ({ detail }) => {
        if (matches(detail.dialog)) {
          controller.abort();
          opened.resolve(detail.dialog);
        }
      },
      { signal: controller.signal }
    );
    dialog = await opened.promise;
  }
  await dialog._dialogReady;
  return dialog;
}

/**
 * Waits until the isolated review component renders the requested state.
 *
 * @param {MozBrowser} reviewBrowser - Browser hosting the review component.
 * @param {string} expectedState - Review state to wait for.
 * @returns {Promise<void>}
 */
async function waitForFormReviewState(reviewBrowser, expectedState) {
  await SpecialPowers.spawn(reviewBrowser, [expectedState], async state => {
    const review = Cu.waiveXrays(
      content.document.querySelector("ai-sff-form-review")
    );

    await ContentTaskUtils.waitForMutationCondition(
      Cu.unwaiveXrays(review.renderRoot),
      { attributes: true, childList: true, subtree: true },
      () => review.state === state
    );

    await review.updateComplete;
    const hasFocus = () =>
      review.renderRoot.activeElement ===
      review.renderRoot.querySelector(".form-review-dialog");
    if (!hasFocus()) {
      await ContentTaskUtils.waitForEvent(
        Cu.unwaiveXrays(review.renderRoot),
        "focusin",
        false,
        hasFocus
      );
    }
  });
}

function getSmartFormFillActor(browser) {
  return browser.browsingContext.currentWindowGlobal.getActor("SmartFormFill");
}

function getFieldsByName(formData) {
  return new Map(formData.fields.map(field => [field.name, field]));
}

function hasSmartFormFillProvider(browser, selector) {
  return SpecialPowers.spawn(browser, [selector], fieldSelector => {
    const input = content.document.querySelector(fieldSelector);
    const autocompleteActor =
      input.documentGlobal.windowGlobalChild.getActor("AutoComplete");

    return [...autocompleteActor.providersByInput(input)].some(
      provider => provider.actorName === "SmartFormFill"
    );
  });
}

async function waitForFocusedForm(browser, selector, check, message) {
  await waitForSmartFormFillProvider(browser, selector, { focus: true });

  const actor = getSmartFormFillActor(browser);
  const formData = await actor.sendQuery("SmartFormFill:GetFocusedForm");
  if (!formData || !check(formData)) {
    throw new Error(message);
  }
  return formData;
}

/**
 * Focuses the form's browser once the sidebar has loaded, since the sidebar's
 * Smartbar takes focus while it does.
 *
 * @param {MozBrowser} browser Browser containing the form.
 */
async function focusFormBrowser(browser) {
  if (AIWindow.isAIWindowActive(browser.documentGlobal)) {
    await getAichatBrowser(
      browser.documentGlobal.document.getElementById("ai-window-browser")
    );
  }
  await SimpleTest.promiseFocus(browser);
}

/**
 * Waits for Smart Form Fill to register for a field and optionally focuses it.
 *
 * @param {MozBrowser} browser Browser containing the field.
 * @param {string} selector Selector for the field.
 * @param {object} [options] Field interaction options.
 * @param {boolean} [options.focus=false] Whether to focus the field.
 *
 * @returns {Promise<string | null>} ID of the focused element, when requested.
 */
async function waitForSmartFormFillProvider(
  browser,
  selector,
  { focus: shouldFocus = false } = {}
) {
  await getSmartFormFillActor(browser).sendQuery(
    "SmartFormFill:GetFocusedForm"
  );
  if (!(await hasSmartFormFillProvider(browser, selector))) {
    throw new Error(`Smart Form Fill did not register for ${selector}`);
  }

  if (!shouldFocus) {
    return SpecialPowers.spawn(
      browser,
      [],
      () => content.document.activeElement?.id ?? null
    );
  }

  await focusFormBrowser(browser);
  return SpecialPowers.spawn(browser, [selector], fieldSelector => {
    const input = content.document.querySelector(fieldSelector);
    input.focus();
    if (
      !content.document.hasFocus() ||
      content.document.activeElement !== input
    ) {
      throw new Error(`The form field ${fieldSelector} did not receive focus`);
    }
    return input.id;
  });
}

/**
 * Gets the serialized Smart Form Fill metadata visible to content.
 *
 * @param {MozBrowser} browser Browser containing the form.
 * @param {string} selector Selector for the autocomplete field.
 * @returns {Promise<object>} Serialized Smart Form Fill metadata.
 */
async function getContentSmartFormFillMetadata(browser, selector) {
  return SpecialPowers.spawn(browser, [selector], fieldSelector => {
    const input = content.document.querySelector(fieldSelector);
    const autocompleteActor =
      input.documentGlobal.windowGlobalChild.getActor("AutoComplete");
    const result = autocompleteActor
      .getResultsFromController(autocompleteActor._input)
      .find(entry => entry.style === "smartFormFill");

    return JSON.parse(result.comment);
  });
}

/**
 * Opens Smart Form Fill autocomplete without settling its metadata requests.
 *
 * @param {Window} win Window containing the form.
 * @param {string} selector Selector for the field to focus.
 *
 * @returns {Promise<{
 *   browser: MozBrowser,
 *   popup: XULPopupElement,
 *   item: Element
 * }>} Open autocomplete elements.
 */
async function openLoadingAutocomplete(win, selector) {
  const browser = win.gBrowser.selectedBrowser;
  const popup = browser.autoCompletePopup;

  const focusedField = await waitForSmartFormFillProvider(browser, selector, {
    focus: true,
  });

  Assert.equal(
    focusedField,
    selector.replace(/^#/, ""),
    "The autocomplete field should be focused"
  );

  const shown =
    popup.state === "open"
      ? null
      : BrowserTestUtils.waitForPopupEvent(popup, "shown");
  await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
  await shown;

  let item = popup.querySelector('[originaltype="smartFormFill"]');
  if (!item) {
    item = await waitForChange(
      popup.richlistbox,
      () => popup.querySelector('[originaltype="smartFormFill"]'),
      "The Smart Form Fill autocomplete row"
    );
  }

  return { browser, popup, item };
}

/**
 * Opens Smart Form Fill autocomplete and resolves its metadata requests.
 *
 * @param {Window} win Window containing the form.
 * @param {string} selector Selector for the field to focus.
 * @param {MockEngineManager} engine Mock model manager.
 * @param {object} [options] Metadata response options.
 * @param {Array<string>} [options.expectedSchemas] Schemas expected by the
 *   test.
 * @param {Array<string>} [options.failedSchemas] Schemas whose requests
 *   should fail.
 * @param {string | null} [options.selectedSourceUrl] Source tab to select.
 *
 * @returns {Promise<{
 *   browser: MozBrowser,
 *   popup: XULPopupElement,
 *   item: Element,
 *   row: HTMLElement,
 *   requestDataBySchema: Map<string, object>
 * }>} Open autocomplete elements.
 */
async function openAutocomplete(
  win,
  selector,
  engine,
  {
    expectedSchemas = [FIELD_CLASSIFICATION_SCHEMA, RELEVANT_TABS_SCHEMA],
    failedSchemas = [],
    selectedSourceUrl = null,
  } = {}
) {
  const { browser, popup, item } = await openLoadingAutocomplete(win, selector);
  const metadata = await waitForMetadataAndUpdatedRow(
    popup,
    engine,
    expectedSchemas,
    selectedSourceUrl,
    failedSchemas
  );

  return {
    browser,
    popup,
    item,
    ...metadata,
  };
}

/**
 * Closes the autocomplete popup when it is open.
 *
 * @param {MozBrowser} browser Browser owning the popup.
 */
async function closeAutocomplete(browser) {
  const popup = browser.autoCompletePopup;
  if (!popup?.popupOpen) {
    return;
  }

  const popupHidden = BrowserTestUtils.waitForPopupEvent(popup, "hidden");
  await BrowserTestUtils.synthesizeKey("KEY_Escape", {}, browser);
  await popupHidden;
}

/**
 * Waits for the aggregated tab-change event containing a source event. It's
 * sent once the main thread is idle, and a tab opening or closing reported
 * during an autocomplete search keeps the popup from opening.
 *
 * @param {"TabOpen" | "TabClose" | "TabAttrModified"} sourceEvent Tab event
 *   to wait for.
 * @param {ChromeWindow} [win] Window whose tabs have to be among the changed.
 * @returns {Promise<Event>} The aggregated tab-change event.
 */
function waitForTabChange(sourceEvent, win) {
  const windowId = win?.windowGlobalChild.innerWindowId;
  return BrowserTestUtils.waitForEvent(
    NonPrivateTabs,
    "TabChange",
    false,
    ({ detail }) =>
      detail.sourceEvents.includes(sourceEvent) &&
      (!win || detail.windowIds.includes(windowId))
  );
}

/**
 * Opens the autocomplete popup for the focused field, for fields whose popup
 * is filled by a provider other than Smart Form Fill.
 *
 * @param {MozBrowser} browser Browser containing the focused field.
 *
 * @returns {Promise<XULPopupElement>} The open autocomplete popup.
 */
async function openFocusedFieldPopup(browser) {
  const popup = browser.autoCompletePopup;
  if (!popup.popupOpen) {
    await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
  }
  await TestUtils.waitForCondition(
    () => popup.popupOpen,
    "Waiting for the autocomplete popup to open"
  );
  return popup;
}

/**
 * Focuses a field, retrying until its document actually holds focus. Use it
 * for fields Smart Form Fill doesn't register, where
 * `waitForSmartFormFillProvider` can't focus them.
 *
 * @param {MozBrowser} browser Browser containing the field.
 * @param {string} selector Selector for the field.
 */
async function focusField(browser, selector) {
  await TestUtils.waitForCondition(async () => {
    await focusFormBrowser(browser);
    return SpecialPowers.spawn(browser, [selector], fieldSelector => {
      const input = content.document.querySelector(fieldSelector);
      input.focus();
      return (
        content.document.hasFocus() && content.document.activeElement === input
      );
    });
  }, "Waiting for the field to hold focus");
}

/**
 * Asserts that the autocomplete popup shows no Smart Form Fill entry.
 *
 * @param {XULPopupElement} popup Autocomplete popup.
 * @param {string} message Assertion message.
 */
function assertNoSmartFormFillEntry(popup, message) {
  const item = popup.querySelector('[originaltype="smartFormFill"]');
  Assert.ok(!item || item.collapsed, message);
}

/**
 * @param {string} name Glean metric name on smartWindow.
 * @returns {Array<object>} The extras of every recorded event.
 */
function recordedExtras(name) {
  return (Glean.smartWindow[name].testGetValue() ?? []).map(
    event => event.extra
  );
}
