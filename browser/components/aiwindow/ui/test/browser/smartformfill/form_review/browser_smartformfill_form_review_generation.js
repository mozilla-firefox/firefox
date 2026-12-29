/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Form Fill form review generation", () => {
  const context = useFormReviewTest();

  it("shows progress while suggestions are generated", async () => {
    const { dialog, reviewBrowser } = await openFormReview(context);
    const snapshot = await getFormReviewSnapshot(reviewBrowser);

    Assert.equal(
      snapshot.state,
      FORM_REVIEW_STATES.PROGRESS,
      "The review should initially show progress"
    );
    Assert.ok(
      snapshot.l10nIds.includes("ai-smart-form-fill-finding-suggestions"),
      "The progress message should be rendered"
    );
    await tabToFormReviewElement(reviewBrowser, ".form-review-stop");

    await respondWithGeneratedFields(context.engine, []);
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.FINAL);

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-close-review-button"
    );
    await dialogClosed;
  });

  it("shows generated suggestions for review", async () => {
    const { dialog, reviewBrowser } = await openFormReview(context);

    const [generatedField] = await respondWithGeneratedFields(context.engine, [
      {
        action: "generate",
        value: "generated@example.com",
        confidence: "high",
      },
    ]);
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.REVIEW);

    const snapshot = await getFormReviewSnapshot(reviewBrowser);
    Assert.deepEqual(
      snapshot.fields,
      [
        {
          id: generatedField.id,
          label: "Email",
          placeholder: "",
          name: "email",
          value: "generated@example.com",
        },
      ],
      "The review should receive generated values and detected field metadata"
    );
    Assert.ok(
      snapshot.l10nIds.includes("ai-smart-form-fill-review-heading"),
      "The review heading should be rendered"
    );
    await tabToFormReviewElement(reviewBrowser, "moz-input-text");

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await BrowserTestUtils.synthesizeKey("KEY_Escape", {}, reviewBrowser);
    await dialogClosed;
  });

  it("enables filling after all suggestions have been reviewed", async () => {
    const { dialog, reviewBrowser } = await openFormReview(context);

    await makeFormReviewFieldsScrollable(reviewBrowser);
    await respondWithGeneratedFields(context.engine, [
      {
        action: "generate",
        value: "generated@example.com",
        confidence: "high",
      },
    ]);
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.REVIEW);

    let snapshot = await getFormReviewSnapshot(reviewBrowser);
    Assert.ok(
      snapshot.fillButtonDisabled,
      "Fill should be disabled before the suggestions are fully reviewed"
    );

    await scrollFormReviewFieldsToBottom(reviewBrowser);

    snapshot = await getFormReviewSnapshot(reviewBrowser);
    Assert.ok(
      !snapshot.fillButtonDisabled,
      "Fill should be enabled after scrolling through all suggestions"
    );

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-cancel-review-button"
    );
    await dialogClosed;
  });

  it("shows the no-suggestions result", async () => {
    const { dialog, reviewBrowser } = await openFormReview(context);

    await respondWithGeneratedFields(context.engine, []);
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.FINAL);

    const snapshot = await getFormReviewSnapshot(reviewBrowser);
    Assert.equal(
      snapshot.errorType,
      FORM_REVIEW_ERRORS.NO_SUGGESTIONS,
      "The final state should identify that no suggestions were generated"
    );
    Assert.ok(
      snapshot.l10nIds.includes("ai-smart-form-fill-no-suggestions-heading"),
      "The no-suggestions heading should be rendered"
    );
    await tabToFormReviewElement(reviewBrowser, ".form-review-close");

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-close-review-button"
    );
    await dialogClosed;
  });

  it("requests page extraction with boilerplate removed", async () => {
    const getTextStub = sinon
      .stub(PageExtractorParent.prototype, "getText")
      .resolves({ text: "extracted page text", links: [] });
    onTestFinished(() => getTextStub.restore());

    const { dialog, reviewBrowser } = await openFormReview(context);

    await respondWithGeneratedFields(context.engine, []);
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.FINAL);

    Assert.ok(
      getTextStub.called,
      "Smart Form Fill should request page extraction"
    );
    Assert.ok(
      getTextStub
        .getCalls()
        .every(call => call.args[0]?.removeBoilerplate === true),
      "Every extraction call should request boilerplate removal"
    );

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-close-review-button"
    );
    await dialogClosed;
  });

  it("shows the generation-failure result", async () => {
    const { dialog, reviewBrowser } = await openFormReview(context);

    const { reject } = await captureFormReviewRequest(
      context.engine,
      FORM_VALUES_SCHEMA
    );
    reject(new Error("Generation failed"));
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.FINAL);

    const snapshot = await getFormReviewSnapshot(reviewBrowser);
    Assert.equal(
      snapshot.errorType,
      FORM_REVIEW_ERRORS.GENERATION_FAILED,
      "The final state should identify a generation failure"
    );
    Assert.ok(
      snapshot.l10nIds.includes("ai-smart-form-fill-error-heading"),
      "The general error heading should be rendered"
    );

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-close-review-button"
    );
    await dialogClosed;
  });

  it("closes correctly when tab closes before the review loaded", async () => {
    const { row } = await openAutocomplete(
      context.win,
      "#email",
      context.engine,
      { selectedSourceUrl: SOURCE_URL }
    );
    const selectedRow = await pointerSelectSmartFormFillRow(
      context.win,
      row.closest("panel")
    );
    const dialogLoaded = TestUtils.topicObserved(
      "subdialog-loaded",
      subject =>
        subject.location.href ===
        "chrome://browser/content/aiwindow/smartformfill-form-review.html"
    );
    EventUtils.synthesizeMouseAtCenter(selectedRow, {}, context.win);
    await dialogLoaded;

    const dialogClosed = BrowserTestUtils.waitForEvent(
      context.win.document,
      "dialogclose"
    );
    BrowserTestUtils.removeTab(context.win.gBrowser.selectedTab);
    await dialogClosed;
  });
});
