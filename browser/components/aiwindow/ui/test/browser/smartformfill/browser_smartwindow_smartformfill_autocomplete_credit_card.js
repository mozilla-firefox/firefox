/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Form Fill autocomplete on credit card fields", () => {
  const context = useSmartFormFillAutocompleteTest();
  let win;
  let engine;

  beforeEach(async () => {
    ({ win, engine } = context);

    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, FORM_URL);
    await tabUpdated;
  });

  it("hides the entry on a credit card field", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const { browser, item } = await openAutocomplete(win, "#email", engine);
    Assert.ok(item, "Smart Form Fill should be active on the form");
    await closeAutocomplete(browser);

    await waitForSmartFormFillProvider(browser, "#cc-number", {
      focus: true,
    });
    const popup = await openFocusedFieldPopup(browser);

    assertNoSmartFormFillEntry(
      popup,
      "A credit card field should not offer Smart Form Fill"
    );
  });

  it("hides the entry on a credit card field found from its neighbors", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      FIELD_HEURISTICS_FORM_URL
    );
    await tabUpdated;
    const { browser, item } = await openAutocomplete(
      win,
      "#billing-email",
      engine
    );
    Assert.ok(item, "Smart Form Fill should be active on the form");
    await closeAutocomplete(browser);

    await waitForSmartFormFillProvider(browser, "#full-name", {
      focus: true,
    });
    const popup = await openFocusedFieldPopup(browser);

    assertNoSmartFormFillEntry(
      popup,
      "A name field after a card number should not offer Smart Form Fill"
    );
  });

  it("shows the entry on a field that only looks like a credit card field", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      FIELD_HEURISTICS_FORM_URL
    );
    await tabUpdated;

    const { item } = await openAutocomplete(win, "#graduation-year", engine);

    Assert.ok(
      item,
      "A year field outside a card form should offer Smart Form Fill"
    );
  });

  it("hides the entry on a field that becomes a credit card field", async () => {
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#name");
    await SpecialPowers.spawn(browser, [], () => {
      content.document
        .querySelector("#name")
        .setAttribute("autocomplete", "cc-number");
    });

    await waitForSmartFormFillProvider(browser, "#name", { focus: true });
    const popup = await openFocusedFieldPopup(browser);

    assertNoSmartFormFillEntry(
      popup,
      "A field changed to a credit card field should not offer Smart Form Fill"
    );
  });

  it("shows the entry on a field that stops being a credit card field", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      CREDIT_CARD_FORM_URL
    );
    await tabUpdated;
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#cc-number");
    await SpecialPowers.spawn(browser, [], () => {
      content.document
        .querySelector("#cc-number")
        .setAttribute("autocomplete", "email");
    });

    const { item } = await openAutocomplete(win, "#cc-number", engine);

    Assert.ok(
      item,
      "A field changed away from a credit card field should offer Smart Form Fill"
    );
  });

  it("shows the entry on a field whose credit card autocomplete is removed", async () => {
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#name");
    await SpecialPowers.spawn(browser, [], () => {
      const doc = content.document;
      doc.querySelector("#name").setAttribute("autocomplete", "cc-number");
      const field = doc.createElement("input");
      field.id = "added";
      field.name = "added";
      doc.querySelector("form").append(field);
    });
    await waitForSmartFormFillProvider(browser, "#added");
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("#name").removeAttribute("autocomplete");
    });

    const { item } = await openAutocomplete(win, "#name", engine);

    Assert.ok(
      item,
      "A field whose credit card autocomplete was removed should offer Smart Form Fill"
    );
  });

  describe("with a minimum of three fields", () => {
    usePrefs([[MIN_FORM_FIELDS_PREF, 3]]);

    it("doesn't offer to fill a form whose other fields are credit card fields", async () => {
      const tabUpdated = waitForTabChange("TabAttrModified");
      await promiseNavigateAndLoad(
        win.gBrowser.selectedBrowser,
        CREDIT_CARD_FORM_URL
      );
      await tabUpdated;
      const browser = win.gBrowser.selectedBrowser;
      await waitForSmartFormFillProvider(browser, "#email", { focus: true });

      const focusedForm = await getSmartFormFillActor(browser).sendQuery(
        "SmartFormFill:GetFocusedForm"
      );

      Assert.equal(
        focusedForm,
        null,
        "Credit card fields should not count toward the minimum"
      );
    });
  });

  describe("with unrecognized autocomplete values suppressed", () => {
    usePrefs([
      [
        "extensions.formautofill.suppressUnrecognizedAutocomplete.enabled",
        true,
      ],
    ]);

    it("hides the entry on a credit card field with an unrecognized autocomplete", async () => {
      const tabUpdated = waitForTabChange("TabAttrModified");
      await promiseNavigateAndLoad(
        win.gBrowser.selectedBrowser,
        CREDIT_CARD_FORM_URL
      );
      await tabUpdated;
      const { browser, item } = await openAutocomplete(win, "#email", engine);
      Assert.ok(item, "Smart Form Fill should be active on the form");
      await closeAutocomplete(browser);
      await SpecialPowers.spawn(browser, [], () => {
        content.document
          .querySelector("#cc-number")
          .setAttribute("autocomplete", "shopify checkout");
      });

      await focusField(browser, "#cc-number");
      const popup = await openFocusedFieldPopup(browser);

      assertNoSmartFormFillEntry(
        popup,
        "A credit card field with an unrecognized autocomplete should not offer Smart Form Fill"
      );
    });

    it("shows the entry on a field whose unrecognized autocomplete is fixed after load", async () => {
      const tabUpdated = waitForTabChange("TabAttrModified");
      await promiseNavigateAndLoad(
        win.gBrowser.selectedBrowser,
        FIELD_HEURISTICS_FORM_URL
      );
      await tabUpdated;
      const browser = win.gBrowser.selectedBrowser;
      await waitForSmartFormFillProvider(browser, "#email");
      await SpecialPowers.spawn(browser, [], () => {
        content.document
          .querySelector("#postal-code")
          .setAttribute("autocomplete", "postal-code");
      });

      const { item } = await openAutocomplete(win, "#postal-code", engine);

      Assert.ok(
        item,
        "A field whose autocomplete becomes valid should offer Smart Form Fill"
      );
    });

    it("hides the entry on a credit card field whose unrecognized autocomplete is removed", async () => {
      const tabUpdated = waitForTabChange("TabAttrModified");
      await promiseNavigateAndLoad(
        win.gBrowser.selectedBrowser,
        CREDIT_CARD_FORM_URL
      );
      await tabUpdated;
      const browser = win.gBrowser.selectedBrowser;
      await waitForSmartFormFillProvider(browser, "#cc-number");
      await SpecialPowers.spawn(browser, [], () => {
        content.document
          .querySelector("#cc-number")
          .setAttribute("autocomplete", "shopify checkout");
      });
      await openAutocomplete(win, "#email", engine);
      await closeAutocomplete(browser);
      await SpecialPowers.spawn(browser, [], () => {
        content.document
          .querySelector("#cc-number")
          .removeAttribute("autocomplete");
      });

      await waitForSmartFormFillProvider(browser, "#cc-number", {
        focus: true,
      });
      const popup = await openFocusedFieldPopup(browser);

      assertNoSmartFormFillEntry(
        popup,
        "A credit card field should not offer Smart Form Fill once its unrecognized autocomplete is removed"
      );
    });
  });
});
