/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const LABEL_PREF = "extensions.formautofill.creditCards.label.enabled";
const LABEL = "Travel card";

function getRows(browser) {
  return getDisplayedPopupItems(browser, "[originaltype='autofill']").map(
    item => {
      const row = item.querySelector("autocomplete-row-item");
      return [row.label, row.description, item.getAttribute("aria-label")];
    }
  );
}

// The rows in a fixed order, whichever card the dropdown lists first.
function getSortedRows(browser) {
  return getRows(browser).sort(([, , a], [, , b]) => a.localeCompare(b));
}

add_setup(async function () {
  // head.js force-enables OS auth for this directory. Turn it off: shippable
  // builds can't fake the reauth prompt, so filling would block on it.
  sinon.restore();
  const oldOSAuth = FormAutofillUtils.getOSAuthEnabled();
  FormAutofillUtils.setOSAuthEnabled(false);
  registerCleanupFunction(() => {
    FormAutofillUtils.setOSAuthEnabled(oldOSAuth);
  });

  await switchCreditCardStore({ rust: true });
  await SpecialPowers.pushPrefEnv({ set: [[LABEL_PREF, true]] });
  await removeAllRecords();
  await setStorage(TEST_CREDIT_CARD_2, {
    ...TEST_CREDIT_CARD_1,
    "cc-label": LABEL,
  });
  registerCleanupFunction(removeAllRecords);
});

add_task(async function test_labelOnTheCardNumberField() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CREDITCARD_FORM_URL },
    async function (browser) {
      await openPopupOn(browser, "#cc-number");
      Assert.deepEqual(
        getSortedRows(browser),
        [
          [LABEL, "Visa ••••1111", `${LABEL} Visa 1111`],
          ["••••1045", "Timothy Berners-Lee", "Visa 1045 Timothy Berners-Lee"],
        ],
        "The label names its card, and the other card is unchanged"
      );
      await closePopup(browser);
    }
  );
});

add_task(async function test_labelOnAnotherField() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CREDITCARD_FORM_URL },
    async function (browser) {
      await openPopupOn(browser, "#cc-name");
      Assert.deepEqual(
        getSortedRows(browser),
        [
          [
            "John Doe",
            `${LABEL} · ••••1111`,
            `${LABEL} Visa John Doe ••••1111`,
          ],
          [
            "Timothy Berners-Lee",
            "••••1045",
            "Visa Timothy Berners-Lee ••••1045",
          ],
        ],
        "The label joins the secondary text of its card"
      );
      await closePopup(browser);
    }
  );
});

add_task(async function test_labelIsNotFilled() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CREDITCARD_FORM_URL },
    async function (browser) {
      await openPopupOn(browser, "#cc-number");
      const index = getRows(browser).findIndex(([label]) => label == LABEL);
      for (let i = 0; i <= index; i++) {
        await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
      }
      await BrowserTestUtils.synthesizeKey("VK_RETURN", {}, browser);
      await waitForAutofill(
        browser,
        "#cc-number",
        TEST_CREDIT_CARD_1["cc-number"]
      );
      const values = await SpecialPowers.spawn(browser, [], () =>
        Array.from(
          content.document.querySelectorAll("input, select"),
          field => field.value
        )
      );
      ok(values.includes("John Doe"), "The card is filled");
      ok(!values.includes(LABEL), "The label is not");
    }
  );
});

add_task(async function test_noLabelWhilePrefIsOff() {
  await SpecialPowers.pushPrefEnv({ set: [[LABEL_PREF, false]] });
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CREDITCARD_FORM_URL },
    async function (browser) {
      await openPopupOn(browser, "#cc-number");
      Assert.deepEqual(
        getRows(browser).find(([label]) => label.endsWith("1111")),
        ["••••1111", "John Doe", "Visa 1111 John Doe"],
        "The card with a label is listed as it is today"
      );
      await closePopup(browser);
    }
  );
  await SpecialPowers.popPrefEnv();
});
