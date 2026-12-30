/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const ENABLE_IN_CLASSIC_PREF =
  "browser.smartwindow.smartformfill.enableInClassic";
const TOU_CONSENT_PREF = "browser.smartwindow.tos.consentTime";

describe("Smart Form Fill window mode telemetry", () => {
  const formPage = useFormPage({ contextTabs: ["https://example.net/"] });
  const sandbox = useSandbox();
  usePrefs([
    [ENABLE_IN_CLASSIC_PREF, true],
    [TOU_CONSENT_PREF, 1],
  ]);

  it("records the window a fill's values were generated in on its field events", async () => {
    const { win, browser, actor } = formPage;
    await runRoundOnForm(browser, actor);
    const { reviewBrowser } = await getFormReview(win, browser);

    AIWindow.toggleAIWindow(win, false);
    await fillReviewedForm(reviewBrowser);
    const fields = await waitForEvents("formFillField", CONTACT_FIELDS);
    await closeFormReview(win, browser);
    await SimpleTest.promiseFocus(browser);
    await focusField(browser, "#email");
    await blurField(browser, "#email");
    const [outcome] = await waitForEvents("formFillFieldOutcome", 1);

    Assert.deepEqual(
      fields.map(field => field.window_mode),
      Array(CONTACT_FIELDS).fill("smart"),
      "Field decisions should record the Smart Window the values came from"
    );
    Assert.equal(
      outcome.window_mode,
      "smart",
      "A field outcome should record the Smart Window the value came from"
    );
  });

  it("records a Classic Window on the events of a fill run there", async () => {
    const { win, browser, actor } = formPage;
    sandbox.stub(AuthProvider, "isSignedIn").resolves(true);
    formPage.fake({ findRelevantTabs: selectTheFirstTab });
    AIWindow.toggleAIWindow(win, false);

    await fillContactForm(win, browser, actor);
    const [tabsOutcome] = await waitForEvents("formRelevantTabsOutcome", 1);

    Assert.equal(
      tabsOutcome.window_mode,
      "classic",
      "The tab outcome should record the Classic Window"
    );
    Assert.deepEqual(
      recordedExtras("formFillField").map(field => field.window_mode),
      Array(CONTACT_FIELDS).fill("classic"),
      "Field decisions should record the Classic Window"
    );
  });
});
