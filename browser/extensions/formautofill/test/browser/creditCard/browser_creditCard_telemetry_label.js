/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/extensions/formautofill/test/browser/creditCard/browser_telemetry_utils.js",
  this
);

const LABEL_PREF = "extensions.formautofill.creditCards.label.enabled";

add_setup(async function () {
  // head.js force-enables OS auth for this directory; turn it off so filling
  // does not block on a reauth prompt.
  sinon.restore();
  const oldOSAuth = FormAutofillUtils.getOSAuthEnabled();
  FormAutofillUtils.setOSAuthEnabled(false);
  registerCleanupFunction(() => {
    FormAutofillUtils.setOSAuthEnabled(oldOSAuth);
  });

  await switchCreditCardStore({ rust: true });
  await SpecialPowers.pushPrefEnv({
    set: [
      [ENABLED_AUTOFILL_CREDITCARDS_PREF, true],
      [LABEL_PREF, true],
      ["extensions.formautofill.heuristics.fillOnDynamicFormChanges", false],
    ],
  });
  registerCleanupFunction(removeAllRecords);
});

/**
 * Fill the form with the only saved card and return the extras of the fill
 * event.
 *
 * @param {object} card The card to save and then fill.
 * @returns {Promise<object>}
 */
async function fillAndGetExtra(card) {
  await removeAllRecords();
  await setStorage(card);
  await clearGleanTelemetry();

  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CREDITCARD_FORM_URL },
    async function (browser) {
      await openPopupOn(browser, "form #cc-name");
      await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
      await BrowserTestUtils.synthesizeKey("VK_RETURN", {}, browser);
      await waitForAutofill(browser, "#cc-number", card["cc-number"]);
      await TestUtils.waitForCondition(async () => {
        await Services.fog.testFlushAllChildren();
        return Glean.creditcard.filledCcFormV2.testGetValue()?.length;
      }, "Wait for the filled event");
    }
  );

  const events = Glean.creditcard.filledCcFormV2.testGetValue();
  is(events.length, 1, "One fill is recorded");
  return events[0].extra;
}

add_task(async function test_fillingACardWithALabel() {
  const extra = await fillAndGetExtra({
    ...TEST_CREDIT_CARD_1,
    "cc-label": "Travel card",
  });
  is(extra.has_label, "true", "The fill is of a card with a label");
  ok(
    !Object.values(extra).includes("Travel card"),
    "The label itself is not recorded"
  );
});

add_task(async function test_fillingACardWithoutALabel() {
  const extra = await fillAndGetExtra(TEST_CREDIT_CARD_1);
  is(extra.has_label, "false", "The fill is of a card without a label");
});

add_task(async function test_notRecordedWhileLabelsAreUnavailable() {
  await SpecialPowers.pushPrefEnv({ set: [[LABEL_PREF, false]] });
  const extra = await fillAndGetExtra({
    ...TEST_CREDIT_CARD_1,
    "cc-label": "Travel card",
  });
  ok(!("has_label" in extra), "The extra is left out");
  await SpecialPowers.popPrefEnv();
});
