/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const SUPPORTED_REGIONS_PREF =
  "browser.smartwindow.smartformfill.supportedRegions";
const AI_CONTROL_SMART_WINDOW_PREF = "browser.ai.control.smartWindow";

describe("Smart Form Fill in a Classic Window", () => {
  const context = useClassicWindowForm();
  const sandbox = useSandbox();
  useTelemetry();
  let engine;
  let isSignedIn;
  let win;

  beforeEach(() => {
    ({ engine, isSignedIn, win } = context);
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
