/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  SmartFormFillModel:
    "moz-src:///browser/components/aiwindow/models/SmartFormFillModel.sys.mjs",
});

const ENABLE_IN_CLASSIC_PREF =
  "browser.smartwindow.smartformfill.enableInClassic";
const TOU_CONSENT_PREF = "browser.smartwindow.tos.consentTime";
const SUPPORTED_REGIONS_PREF =
  "browser.smartwindow.smartformfill.supportedRegions";
const AI_CONTROL_SMART_WINDOW_PREF = "browser.ai.control.smartWindow";
const SMART_WINDOW_SOURCE_URL = "https://example.net/";
const SMART_WINDOW_COPY = "Smart Window copy";

describe("Smart Form Fill in a Classic Window", () => {
  const context = useSmartFormFillAutocompleteTest();
  useSmartWindowRestore(context);
  const sandbox = useSandbox();
  usePrefs([
    [ENABLE_IN_CLASSIC_PREF, true],
    [TOU_CONSENT_PREF, 1],
  ]);
  useTelemetry();
  let win;
  let engine;
  let isSignedIn;

  beforeEach(async () => {
    ({ win, engine } = context);
    isSignedIn = sandbox.stub(AuthProvider, "isSignedIn").resolves(true);
    AIWindow.toggleAIWindow(win, false);
    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, FORM_URL);
  });

  it("offers to fill a form", async () => {
    const { item } = await openAutocomplete(win, "#email", engine);

    Assert.ok(!item.collapsed, "The Smart Form Fill entry should be shown");
  });

  it("offers to fill a form next to the saved login", async () => {
    const popup = await openSavedLoginPopup(win);

    const { row } = await waitForMetadataAndUpdatedRow(
      popup,
      engine,
      [FIELD_CLASSIFICATION_SCHEMA, RELEVANT_TABS_SCHEMA],
      null,
      []
    );
    Assert.ok(row, "The Smart Form Fill entry should be shown");
  });

  it("records the Classic Window on its events", async () => {
    await openAutocomplete(win, "#email", engine);

    const [request] = recordedExtras("formFillClassifyRequest");
    Assert.equal(
      request.window_mode,
      "classic",
      "The classification request should record a Classic Window"
    );
  });

  it("records the request's window on a response that arrives after a switch", async () => {
    await openLoadingAutocomplete(win, "#email");
    await TestUtils.waitForCondition(
      () => recordedExtras("formFillClassifyRequest").length,
      "Waiting for the classification request"
    );

    AIWindow.toggleAIWindow(win, true);
    await captureMetadataRequests(engine, {
      expectedSchemas: [FIELD_CLASSIFICATION_SCHEMA],
      ignoreOtherSchemas: true,
    });
    await TestUtils.waitForCondition(
      () => recordedExtras("formFillClassifyResponse").length,
      "Waiting for the classification response"
    );

    const [response] = recordedExtras("formFillClassifyResponse");
    Assert.equal(
      response.window_mode,
      "classic",
      "The response should record the window its request was sent in"
    );
  });

  it("reads source tabs from Classic Windows only", async () => {
    const sourceTab = BrowserTestUtils.addTab(win.gBrowser, SOURCE_URL);
    await BrowserTestUtils.browserLoaded(
      sourceTab.linkedBrowser,
      false,
      SOURCE_URL
    );
    await openSmartWindowWithTab(SMART_WINDOW_SOURCE_URL);
    await SimpleTest.promiseFocus(win);

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#email",
      engine
    );

    const offeredUrls = getOfferedTabUrls(requestDataBySchema);
    Assert.ok(
      offeredUrls.includes(tokenize(SOURCE_URL)),
      "A Classic Window tab should be offered as a source"
    );
    Assert.ok(
      !offeredUrls.includes(tokenize(SMART_WINDOW_SOURCE_URL)),
      "A Smart Window tab should not be offered as a source"
    );
  });

  it("reads a source tab's text from Classic Windows only", async () => {
    const sourceTab = BrowserTestUtils.addTab(win.gBrowser, SOURCE_URL);
    await BrowserTestUtils.browserLoaded(
      sourceTab.linkedBrowser,
      false,
      SOURCE_URL
    );
    const smartWin = await openSmartWindowWithTab(SOURCE_URL);
    await SpecialPowers.spawn(
      smartWin.gBrowser.selectedBrowser,
      [SMART_WINDOW_COPY],
      text => {
        content.document.body.textContent = text;
      }
    );
    await SimpleTest.promiseFocus(win);
    const generateRequest = new Promise(resolve =>
      sandbox
        .stub(lazy.SmartFormFillModel, "generateFormValues")
        .callsFake(async request => {
          resolve(request);
          return {
            memories_used: [],
            tabs_used: [],
            fields: [],
            batches: { total: 1, failed: 0 },
          };
        })
    );
    const { item } = await openAutocomplete(win, "#email", engine, {
      selectedSourceUrl: SOURCE_URL,
    });

    EventUtils.synthesizeMouseAtCenter(item, {}, win);
    const {
      context: {
        relevantTabs: [source],
      },
    } = await generateRequest;

    Assert.ok(
      source.tabContent,
      "The Classic Window tab's text should be sent"
    );
    Assert.ok(
      !source.tabContent.includes(SMART_WINDOW_COPY),
      "The Smart Window copy of the page should not be read"
    );
  });

  it("offers a window's tabs as sources once it switches to Classic Window", async () => {
    const smartWin = await openSmartWindowWithTab(SMART_WINDOW_SOURCE_URL);
    await SimpleTest.promiseFocus(win);
    const { popup } = await openAutocomplete(win, "#email", engine);

    AIWindow.toggleAIWindow(smartWin, false);

    const { requestDataBySchema } = await waitForMetadataAndUpdatedRow(
      popup,
      engine,
      [RELEVANT_TABS_SCHEMA],
      null,
      []
    );
    Assert.ok(
      getOfferedTabUrls(requestDataBySchema).includes(
        tokenize(SMART_WINDOW_SOURCE_URL)
      ),
      "The switched window's tab should be offered as a source"
    );
  });

  describe("when switching to Smart Window doesn't open the sidebar", () => {
    usePrefs([["browser.smartwindow.sidebar.openByDefault", false]]);

    it("reads source tabs from Smart Windows once its own window switches to Smart Window", async () => {
      await openSmartWindowWithTab(SMART_WINDOW_SOURCE_URL);
      await SimpleTest.promiseFocus(win);
      const { popup } = await openAutocomplete(win, "#email", engine);

      AIWindow.toggleAIWindow(win, true);

      const { requestDataBySchema } = await waitForMetadataAndUpdatedRow(
        popup,
        engine,
        [RELEVANT_TABS_SCHEMA],
        null,
        []
      );
      Assert.ok(
        getOfferedTabUrls(requestDataBySchema).includes(
          tokenize(SMART_WINDOW_SOURCE_URL)
        ),
        "A Smart Window tab should be offered as a source"
      );
    });
  });

  it("doesn't offer to fill a form when the user is signed out", async () => {
    isSignedIn.resolves(false);
    const runSignInFlow = sandbox.stub(AuthProvider, "runSignInFlow");

    const popup = await openSavedLoginPopup(win);

    assertNoSmartFormFillEntry(
      popup,
      "Smart Form Fill should not be offered without usable auth"
    );
    Assert.ok(runSignInFlow.notCalled, "Sign-in should not be prompted");
  });

  it("stops a fill when the user signs out while its metadata loads", async () => {
    const runSignInFlow = sandbox.stub(AuthProvider, "runSignInFlow");
    const actor = getSmartFormFillActor(win.gBrowser.selectedBrowser);
    const triggerAutofill = sandbox
      .stub(actor, "triggerAutofill")
      .callThrough();
    const { popup, item } = await openLoadingAutocomplete(win, "#email");
    await captureMetadataRequests(engine, {
      expectedSchemas: [RELEVANT_TABS_SCHEMA],
      ignoreOtherSchemas: true,
    });
    await waitForLoadedSmartFormFillRow(popup);

    let signedIn = true;
    const fillChecksSignIn = new Promise(resolve =>
      isSignedIn.callsFake(async () => {
        resolve();
        return signedIn;
      })
    );
    EventUtils.synthesizeMouseAtCenter(item, {}, win);
    await fillChecksSignIn;
    signedIn = false;

    await captureMetadataRequests(engine, {
      expectedSchemas: [FIELD_CLASSIFICATION_SCHEMA],
      ignoreOtherSchemas: true,
    });
    await Promise.race([
      triggerAutofill.firstCall.returnValue,
      engine.engines.get(SMART_FORM_FILL_MODEL_PURPOSE).waitForRunRequest(),
    ]);

    Assert.ok(
      !getPendingSchemas(engine).includes(FORM_VALUES_SCHEMA),
      "No values should be requested once the user signed out"
    );
    Assert.ok(runSignInFlow.notCalled, "Sign-in should not be prompted");
  });

  it("closes the review when the user signs out while its sources are read", async () => {
    const { browser, item } = await openAutocomplete(win, "#email", engine);
    const dialogManager = win.gBrowser
      .getTabDialogBox(browser)
      .getTabDialogManager();
    // The review opens as the fill starts reading its sources.
    isSignedIn.callsFake(async () => !dialogManager.hasDialogs);
    const reviewClosed = BrowserTestUtils.waitForEvent(
      win.document,
      "dialogclose"
    );

    EventUtils.synthesizeMouseAtCenter(item, {}, win);
    await Promise.race([
      reviewClosed,
      engine.engines.get(SMART_FORM_FILL_MODEL_PURPOSE).waitForRunRequest(),
    ]);

    Assert.ok(
      !getPendingSchemas(engine).includes(FORM_VALUES_SCHEMA),
      "No values should be requested once the user signed out"
    );
    Assert.ok(!dialogManager.hasDialogs, "The review should be closed");
  });

  it("doesn't request sources when the user signs out before editing them", async () => {
    const { browser } = await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);
    isSignedIn.resolves(false);
    const tabsChanged = waitForTabChange("TabOpen");
    BrowserTestUtils.addTab(win.gBrowser, SOURCE_URL);
    await tabsChanged;

    await Promise.race([
      getSmartFormFillActor(browser).onAutoCompleteEntrySelected(
        "SmartFormFill:EditSources"
      ),
      engine.engines.get(SMART_FORM_FILL_MODEL_PURPOSE).waitForRunRequest(),
    ]);

    Assert.deepEqual(
      getPendingSchemas(engine),
      [],
      "No model request should start once the user signed out"
    );
  });

  it("doesn't offer to fill a form in a private window", async () => {
    const privateWin = await BrowserTestUtils.openNewBrowserWindow({
      private: true,
    });
    onTestFinished(async () => {
      await closeOpenPopups(privateWin);
      await BrowserTestUtils.closeWindow(privateWin);
    });

    const popup = await openSavedLoginPopup(privateWin);

    assertNoSmartFormFillEntry(
      popup,
      "Smart Form Fill should not be offered in a private window"
    );
  });

  describe("when the Classic Window pref is off", () => {
    usePrefs([[ENABLE_IN_CLASSIC_PREF, false]]);

    it("doesn't offer to fill a form", async () => {
      const popup = await openSavedLoginPopup(win);

      assertNoSmartFormFillEntry(
        popup,
        "Smart Form Fill should not be offered with the pref off"
      );
    });
  });

  describe("when the user hasn't accepted the Terms of Use", () => {
    usePrefs({ clear: [[TOU_CONSENT_PREF]] });

    beforeEach(() => {
      sandbox.stub(AuthProvider, "hasAccess").resolves(true);
    });

    it("doesn't offer to fill a form", async () => {
      const popup = await openSavedLoginPopup(win);

      assertNoSmartFormFillEntry(
        popup,
        "Smart Form Fill should not be offered without consent"
      );
    });
  });

  describe("when Smart Window is blocked in AI Controls", () => {
    usePrefs([[AI_CONTROL_SMART_WINDOW_PREF, "blocked"]]);

    it("doesn't offer to fill a form", async () => {
      const popup = await openSavedLoginPopup(win);

      assertNoSmartFormFillEntry(
        popup,
        "Smart Form Fill should not be offered when blocked"
      );
    });
  });

  describe("when the region isn't supported", () => {
    usePrefs([[SUPPORTED_REGIONS_PREF, '[["DE",["*"]]]']]);

    it("doesn't offer to fill a form", async () => {
      const popup = await openSavedLoginPopup(win);

      assertNoSmartFormFillEntry(
        popup,
        "Smart Form Fill should not be offered outside supported regions"
      );
    });
  });
});

describe("Smart Form Fill in a Smart Window", () => {
  const context = useSmartFormFillAutocompleteTest();
  useSmartWindowRestore(context);
  usePrefs([[ENABLE_IN_CLASSIC_PREF, true]]);
  useTelemetry();
  let win;
  let engine;

  beforeEach(async () => {
    ({ win, engine } = context);
    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, FORM_URL);
  });

  describe("when the Classic Window pref is off", () => {
    usePrefs([[ENABLE_IN_CLASSIC_PREF, false]]);

    it("stops offering to fill a form once its window switches to Classic Window", async () => {
      AIWindow.toggleAIWindow(win, false);

      const popup = await openSavedLoginPopup(win);

      assertNoSmartFormFillEntry(
        popup,
        "Smart Form Fill should not be offered after switching to Classic Window"
      );
    });
  });

  it("offers to fill a form", async () => {
    const { item } = await openAutocomplete(win, "#email", engine);

    Assert.ok(!item.collapsed, "The Smart Form Fill entry should be shown");
  });

  it("records the Smart Window on its events", async () => {
    await openAutocomplete(win, "#email", engine);

    const [request] = recordedExtras("formFillClassifyRequest");
    Assert.equal(
      request.window_mode,
      "smart",
      "The classification request should record a Smart Window"
    );
  });
});

/**
 * Switches the shared window back to Smart Window after each test of the
 * enclosing `describe`.
 *
 * @param {AIWindowTestPage} context The shared window's test page.
 */
function useSmartWindowRestore(context) {
  afterEach(async () => {
    // An open form would react to the switch with a new tabs request.
    await openOnlyTab(context.win, "about:blank");
    AIWindow.toggleAIWindow(context.win, true);
  });
}

/**
 * Opens the test form with a saved login, then the login's popup on the email
 * field, where Smart Form Fill adds its entry when it's allowed.
 *
 * @param {Window} win Window to open the form in.
 * @returns {Promise<XULPopupElement>} The open popup, showing the saved login.
 */
async function openSavedLoginPopup(win) {
  await openFormWithSavedLogin(win);
  const browser = win.gBrowser.selectedBrowser;
  await focusField(browser, "#email");
  const popup = await openFocusedFieldPopup(browser);
  await TestUtils.waitForCondition(
    () => popup.querySelector('[originaltype^="login"]'),
    "Waiting for the saved login entry"
  );
  return popup;
}

/**
 * Opens a Smart Window holding only a tab on a page, closed after the test.
 * Without its Smart Window page tab, switching it to Classic Window leaves its
 * tabs unchanged.
 *
 * @param {string} url Page to open in the Smart Window.
 * @returns {Promise<ChromeWindow>} The Smart Window.
 */
async function openSmartWindowWithTab(url) {
  const smartWin = await openAIWindow();
  onTestFinished(() => BrowserTestUtils.closeWindow(smartWin));
  const tab = await BrowserTestUtils.openNewForegroundTab(
    smartWin.gBrowser,
    url
  );
  for (const other of smartWin.gBrowser.tabs.filter(t => t !== tab)) {
    BrowserTestUtils.removeTab(other, { skipSessionStore: true });
  }
  return smartWin;
}

/**
 * @param {Map<string, object>} requestDataBySchema Captured request data.
 * @returns {Array<string>} The tokenized urls of the tabs offered as sources.
 */
function getOfferedTabUrls(requestDataBySchema) {
  return requestDataBySchema.get(RELEVANT_TABS_SCHEMA).tabs.map(tab => tab.url);
}

/**
 * @param {string} url
 * @returns {string} The url as the relevant-tabs request sends it.
 */
function tokenize(url) {
  return new UrlTokenizer().encodeToken(url, false);
}

/**
 * @param {MockEngineManager} engine Mock model manager.
 * @returns {Array<string>} Schemas of the pending Smart Form Fill requests.
 */
function getPendingSchemas(engine) {
  const purposeEngine = engine.engines.get(SMART_FORM_FILL_MODEL_PURPOSE);
  return [...(purposeEngine?.runRequests.values() ?? [])].map(({ request }) =>
    getModelRequestSchema(request)
  );
}
