/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Form Fill in a Classic Window when the user signs out", () => {
  const context = useClassicWindowForm();
  const sandbox = useSandbox();
  let engine;
  let isSignedIn;
  let win;

  beforeEach(() => {
    ({ engine, isSignedIn, win } = context);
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
});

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
