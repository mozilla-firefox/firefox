/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Form Fill autocomplete reclassification", () => {
  const context = useSmartFormFillAutocompleteTest();
  let win;
  let engine;

  beforeEach(async () => {
    ({ win, engine } = context);

    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, FORM_URL);
    await tabUpdated;
  });

  it("classifies the form again when a field's autocomplete changes", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const { browser } = await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);
    await SpecialPowers.spawn(browser, [], () => {
      content.document
        .querySelector("#reference")
        .setAttribute("autocomplete", "email");
    });

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#reference",
      engine
    );

    const changedField = requestDataBySchema
      .get(FIELD_CLASSIFICATION_SCHEMA)
      .fields.find(field => field.name === "reference");
    Assert.equal(
      changedField.localGuess,
      "email",
      "The new classification request should carry the field's new local guess"
    );
  });

  it("classifies the form again when a field's name changes", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const { browser } = await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("#reference").name = "email";
    });

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#reference",
      engine
    );

    const changedField = requestDataBySchema
      .get(FIELD_CLASSIFICATION_SCHEMA)
      .fields.find(field => field.label === "Reference");
    Assert.equal(
      changedField.localGuess,
      "email",
      "The new classification request should carry the field's new local guess"
    );
  });

  it("asks the model again when a field's autocomplete section changes", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#reference");
    await SpecialPowers.spawn(browser, [], () => {
      content.document
        .querySelector("#reference")
        .setAttribute("autocomplete", "section-shipping email");
    });
    await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);
    await SpecialPowers.spawn(browser, [], () => {
      content.document
        .querySelector("#reference")
        .setAttribute("autocomplete", "section-billing email");
    });

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#reference",
      engine
    );

    const changedField = requestDataBySchema
      .get(FIELD_CLASSIFICATION_SCHEMA)
      .fields.find(field => field.label === "Reference");
    Assert.equal(
      changedField.autocomplete,
      "section-billing email",
      "The new classification request should carry the field's new autocomplete"
    );
  });

  it("keeps its model results when a field turns autocomplete off on focus", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#reference");
    await SpecialPowers.spawn(browser, [], () => {
      const field = content.document.querySelector("#reference");
      field.setAttribute("autocomplete", "email");
      field.addEventListener("focus", () =>
        field.setAttribute("autocomplete", "off")
      );
      field.addEventListener("blur", () =>
        field.setAttribute("autocomplete", "email")
      );
    });
    await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);

    const { item } = await openAutocomplete(win, "#reference", engine, {
      expectedSchemas: [],
    });

    Assert.ok(item, "The field should offer Smart Form Fill");
    Assert.equal(
      engine.engines.get(SMART_FORM_FILL_MODEL_PURPOSE).runRequests.size,
      0,
      "Focusing the field should not ask the model again"
    );
  });

  it("classifies a field again when its autocomplete returns from off", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#reference");
    await SpecialPowers.spawn(browser, [], () => {
      const field = content.document.querySelector("#reference");
      field.setAttribute("autocomplete", "email");
      field.addEventListener("focus", () => {
        field.setAttribute("autocomplete", "off");
        field.setAttribute("aria-label", "Reference, required");
      });
      field.addEventListener("blur", () =>
        field.setAttribute("autocomplete", "email")
      );
    });
    await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);
    await openAutocomplete(win, "#reference", engine);
    await closeAutocomplete(browser);

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#email",
      engine
    );

    const restoredField = requestDataBySchema
      .get(FIELD_CLASSIFICATION_SCHEMA)
      .fields.find(field => field.label === "Reference");
    Assert.equal(
      restoredField.localGuess,
      "email",
      "The new classification request should use the restored autocomplete"
    );
  });

  it("asks the model again when a field's autocomplete returns from off", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#email");
    await SpecialPowers.spawn(browser, [], () => {
      const field = content.document.querySelector("#email");
      field.setAttribute("autocomplete", "email");
      field.addEventListener("focus", () =>
        field.setAttribute("autocomplete", "off")
      );
      field.addEventListener("blur", () =>
        field.setAttribute("autocomplete", "email")
      );
    });
    await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#reference",
      engine
    );

    const restoredField = requestDataBySchema
      .get(FIELD_CLASSIFICATION_SCHEMA)
      .fields.find(field => field.label === "Email");
    Assert.equal(
      restoredField.autocomplete,
      "email",
      "The new classification request should carry the restored autocomplete"
    );
  });

  it("asks the model again when a field's maxlength changes", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const { browser } = await openAutocomplete(win, "#email", engine);
    await closeAutocomplete(browser);
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("#reference").maxLength = 10;
    });

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#reference",
      engine
    );

    const changedField = requestDataBySchema
      .get(FIELD_CLASSIFICATION_SCHEMA)
      .fields.find(field => field.label === "Reference");
    Assert.equal(
      changedField.maxlength,
      10,
      "The new classification request should carry the field's new maxlength"
    );
  });
});
