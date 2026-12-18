/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  LoginTestUtils: "resource://testing-common/LoginTestUtils.sys.mjs",
});

describe("Smart Form Fill autocomplete on password fields", () => {
  const context = useSmartFormFillAutocompleteTest();
  let win;

  beforeEach(async () => {
    ({ win } = context);

    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(win.gBrowser.selectedBrowser, FORM_URL);
    await tabUpdated;
  });

  it("doesn't offer to fill a one-time code field", async () => {
    const tabUpdated = waitForTabChange("TabAttrModified");
    await promiseNavigateAndLoad(
      win.gBrowser.selectedBrowser,
      FIELD_HEURISTICS_FORM_URL
    );
    await tabUpdated;
    const browser = win.gBrowser.selectedBrowser;

    const formData = await waitForFocusedForm(
      browser,
      "#code",
      data => data.emptyFieldIds.size,
      "Smart Form Fill should handle the form"
    );

    Assert.ok(
      !formData.emptyFieldIds.has(formData.focusedFieldId),
      "A one-time code field should not be offered for filling"
    );
  });

  it("hides the entry on a password field the user revealed", async () => {
    const savedLogin = lazy.LoginTestUtils.testData.formLogin({
      origin: "https://example.com",
      formActionOrigin: "https://example.com",
      username: "saved@example.com",
      password: "password",
      usernameField: "email",
      passwordField: "password",
    });
    await Services.logins.addLoginAsync(savedLogin);
    onTestFinished(() => Services.logins.removeLoginAsync(savedLogin));
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#email");
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("#password").type = "text";
    });

    await focusField(browser, "#password");
    const popup = await openFocusedFieldPopup(browser);

    Assert.ok(
      popup.querySelector('[originaltype="loginWithOrigin"]'),
      "The saved login should be offered on the revealed password field"
    );
    assertNoSmartFormFillEntry(
      popup,
      "A revealed password field should not offer Smart Form Fill"
    );
  });

  it("keeps a revealed password field out when the form changes", async () => {
    const browser = win.gBrowser.selectedBrowser;
    await waitForSmartFormFillProvider(browser, "#email");
    await SpecialPowers.spawn(browser, [], () => {
      content.document.querySelector("#password").type = "text";
    });

    await SpecialPowers.spawn(browser, [], () => {
      const field = content.document.createElement("input");
      field.id = "added";
      field.name = "added";
      content.document.querySelector("form").append(field);
    });
    await waitForSmartFormFillProvider(browser, "#added");

    Assert.ok(
      !(await hasSmartFormFillProvider(browser, "#password")),
      "A revealed password field should not be registered for Smart Form Fill"
    );
  });
});
