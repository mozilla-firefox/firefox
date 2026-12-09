/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const CC_FORM_URL =
  CROSS_ORIGIN_BASE_URL + "autocomplete_creditcard_basic.html";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["extensions.formautofill.skipProgrammaticCheckForTests", false]],
  });
  await setStorage(TEST_CREDIT_CARD_1);
  registerCleanupFunction(async () => {
    await removeAllRecords();
  });
});

add_task(async function test_programmatic_focus_does_not_open_popup() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CC_FORM_URL },
    async browser => {
      await focusAndWaitForFieldsIdentified(browser, "#cc-number");
      await ensureNoAutocompletePopup(browser);
    }
  );
});

add_task(async function test_user_click_opens_popup() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CC_FORM_URL },
    async browser => {
      await waitForAutoCompletePopupOpen(browser, () =>
        BrowserTestUtils.synthesizeMouseAtCenter("#cc-number", {}, browser)
      );
      ok(
        getDisplayedPopupItems(browser).length,
        "Clicking the field opens the popup"
      );
      await closePopup(browser);
    }
  );
});

/**
 * Runs `source` as an inline script of the page, so that its event listeners
 * behave like the page's own rather than like privileged test code.
 *
 * @param {Browser} browser
 * @param {string} source
 */
async function runPageScript(browser, source) {
  await SpecialPowers.spawn(browser, [source], src => {
    const script = content.document.createElement("script");
    script.textContent = src;
    content.document.head.append(script);
    script.remove();
  });
}

/**
 * @param {Browser} browser
 * @returns {Promise<string>} the id of the focused element in `browser`.
 */
function getActiveElementId(browser) {
  return SpecialPowers.spawn(
    browser,
    [],
    () => content.document.activeElement.id
  );
}

add_task(async function test_user_key_after_programmatic_focus_opens_popup() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CC_FORM_URL },
    async browser => {
      await focusAndWaitForFieldsIdentified(browser, "#cc-number");
      await ensureNoAutocompletePopup(browser);

      await waitForAutoCompletePopupOpen(browser, () =>
        BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser)
      );
      ok(
        getDisplayedPopupItems(browser).length,
        "Pressing a key in the field opens the popup"
      );
      await closePopup(browser);
    }
  );
});

function promiseFieldsIdentified() {
  return new Promise(resolve => {
    const observer = {
      fieldsIdentified() {
        FormAutofillParent.removeMessageObserver(observer);
        resolve();
      },
    };
    FormAutofillParent.addMessageObserver(observer);
  });
}

/**
 * Focuses #cc-number from content without user input and waits for the fields
 * to be identified.
 *
 * @param {Browser} browser
 * @param {string} method "labelClick" or "select"
 */
async function focusCCNumberByScriptAndWaitForFieldsIdentified(
  browser,
  method
) {
  const fieldsIdentified = promiseFieldsIdentified();
  await SpecialPowers.spawn(browser, [method], m => {
    const input = content.document.getElementById("cc-number");
    if (m == "labelClick") {
      input.closest("label").click();
    } else {
      input.select();
    }
  });
  await fieldsIdentified;
}

add_task(async function test_label_click_by_script_does_not_open_popup() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CC_FORM_URL },
    async browser => {
      await focusCCNumberByScriptAndWaitForFieldsIdentified(
        browser,
        "labelClick"
      );
      await ensureNoAutocompletePopup(browser);
    }
  );
});

add_task(async function test_select_by_script_does_not_open_popup() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CC_FORM_URL },
    async browser => {
      await focusCCNumberByScriptAndWaitForFieldsIdentified(browser, "select");
      await ensureNoAutocompletePopup(browser);
    }
  );
});

add_task(
  async function test_script_focus_after_user_click_elsewhere_does_not_open_popup() {
    for (const method of ["labelClick", "select"]) {
      await BrowserTestUtils.withNewTab(
        { gBrowser, url: CC_FORM_URL },
        async browser => {
          await BrowserTestUtils.synthesizeMouseAtCenter("h1", {}, browser);
          ok(
            await SpecialPowers.spawn(
              browser,
              [],
              () => content.document.hasValidTransientUserGestureActivation
            ),
            "The click elsewhere gives the page user activation, which must not be enough"
          );
          await focusCCNumberByScriptAndWaitForFieldsIdentified(
            browser,
            method
          );
          await ensureNoAutocompletePopup(browser);
        }
      );
    }
  }
);

add_task(
  async function test_script_focus_after_cancelled_press_on_field_does_not_open_popup() {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: CC_FORM_URL },
      async browser => {
        await runPageScript(
          browser,
          `const input = document.getElementById("cc-number");
          input.addEventListener("mousedown", e => e.preventDefault());
          input.addEventListener("click", () => input.select());`
        );
        const fieldsIdentified = promiseFieldsIdentified();
        await BrowserTestUtils.synthesizeMouseAtCenter(
          "#cc-number",
          {},
          browser
        );
        await fieldsIdentified;
        await ensureNoAutocompletePopup(browser);
      }
    );
  }
);

add_task(
  async function test_script_focus_in_keydown_listener_does_not_open_popup() {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: CC_FORM_URL },
      async browser => {
        await runPageScript(
          browser,
          `document.addEventListener("keydown", e => {
          e.preventDefault();
          document.getElementById("cc-number").focus();
        });`
        );
        const fieldsIdentified = promiseFieldsIdentified();
        await BrowserTestUtils.synthesizeKey("x", {}, browser);
        await fieldsIdentified;
        await ensureNoAutocompletePopup(browser);
      }
    );
  }
);

add_task(async function test_user_tab_opens_popup() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CC_FORM_URL },
    async browser => {
      await focusAndWaitForFieldsIdentified(browser, "#cc-name");
      await ensureNoAutocompletePopup(browser);

      await waitForAutoCompletePopupOpen(browser, () =>
        BrowserTestUtils.synthesizeKey("VK_TAB", {}, browser)
      );
      const focusedId = await getActiveElementId(browser);
      is(focusedId, "cc-number", "Tab moves focus to the next field");
      ok(
        getDisplayedPopupItems(browser).length,
        "Moving focus with Tab opens the popup"
      );
      await closePopup(browser);
    }
  );
});

/**
 * Activates the element with the given id through the accessibility API, the
 * way a screen reader does, from the content process of `browser`.
 *
 * @param {Browser} browser
 * @param {string} id
 */
async function activateByAccessibility(browser, id) {
  await SpecialPowers.spawn(browser, [id], async elementId => {
    const accService = Cc["@mozilla.org/accessibilityService;1"].getService(
      Ci.nsIAccessibilityService
    );
    const element = content.document.getElementById(elementId);
    let accessible;
    await ContentTaskUtils.waitForCondition(
      () => (accessible = accService.getAccessibleFor(element)),
      "The element has an accessible"
    );
    accessible.doAction(0);
  });
}

add_task(async function test_accessibility_activation_opens_popup() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CC_FORM_URL },
    async browser => {
      await waitForAutoCompletePopupOpen(browser, () =>
        activateByAccessibility(browser, "cc-number")
      );
      ok(
        getDisplayedPopupItems(browser).length,
        "Activating the field from an accessibility client opens the popup"
      );
      await closePopup(browser);
    }
  );
});
