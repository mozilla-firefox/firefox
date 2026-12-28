/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

async function openEditableFormReview(context) {
  const review = await openFormReview(context);

  await respondWithGeneratedFields(context.engine, [
    {
      action: "generate",
      value: "generated@example.com",
      confidence: "high",
    },
  ]);
  await waitForFormReviewState(review.reviewBrowser, FORM_REVIEW_STATES.REVIEW);

  return review;
}

describe("Smart Form Fill form review editing", () => {
  const context = useFormReviewTest();

  it("renders generated values as editable fields", async () => {
    const { dialog, reviewBrowser } = await openEditableFormReview(context);

    Assert.deepEqual(
      await getFormReviewInputs(reviewBrowser),
      [
        {
          label: "Email",
          value: "generated@example.com",
        },
      ],
      "The detected label and generated value should be rendered"
    );

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-cancel-review-button"
    );
    await dialogClosed;
  });

  it("fills an edited suggestion", async () => {
    const { dialog, reviewBrowser } = await openEditableFormReview(context);

    await editFormReviewInput(reviewBrowser, 0, "edited@example.com");
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-fill-form-button"
    );
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.FINAL);

    const snapshot = await getFormReviewSnapshot(reviewBrowser);
    Assert.equal(
      snapshot.errorType,
      null,
      "The fill operation should finish successfully"
    );
    Assert.equal(
      await getFormFieldValue(context.win.gBrowser.selectedBrowser, "#email"),
      "edited@example.com",
      "The edited suggestion should be filled into the form"
    );

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-close-review-button"
    );
    await dialogClosed;
  });

  it("does not fill reviewed values after cancellation", async () => {
    const { dialog, reviewBrowser } = await openEditableFormReview(context);

    await editFormReviewInput(reviewBrowser, 0, "edited@example.com");

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-cancel-review-button"
    );
    await dialogClosed;

    Assert.equal(
      await getFormFieldValue(context.win.gBrowser.selectedBrowser, "#email"),
      "",
      "Cancelling should leave the form field empty"
    );
  });
});

describe("Smart Form Fill form review labels", () => {
  const formUrl = new URL("form_review/test_form_review_labels.html", FORM_URL)
    .href;
  const context = useFormReviewTest(formUrl);

  it("uses nearby labels as a fallback and excludes aria-hidden text", async () => {
    const { dialog, reviewBrowser } = await openFormReview(context, "#city");
    const expectedInputs = [
      { label: "City / Town / Village", value: "Toronto" },
      { label: "State / Province", value: "Ontario" },
      { label: "Postal code", value: "M5V 2T6" },
      { label: "Street address", value: "100 King Street" },
      { label: "Country", value: "Canada" },
      { label: "First name", value: "Alex" },
    ];
    await respondWithGeneratedFields(
      context.engine,
      expectedInputs.map(({ value }) => ({
        action: "generate",
        value,
        confidence: "high",
      }))
    );
    await waitForFormReviewState(reviewBrowser, FORM_REVIEW_STATES.REVIEW);

    Assert.deepEqual(
      await getFormReviewInputs(reviewBrowser),
      expectedInputs,
      "Review should resolve nearby and explicit labels and exclude aria-hidden text"
    );

    const dialogClosed = waitForFormReviewClose(context.win, dialog);
    await activateFormReviewButton(
      reviewBrowser,
      "ai-smart-form-fill-cancel-review-button"
    );
    await dialogClosed;
  });
});
