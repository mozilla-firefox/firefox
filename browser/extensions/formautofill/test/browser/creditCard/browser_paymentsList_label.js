/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { FormAutofillPreferences } = ChromeUtils.importESModule(
  "resource://autofill/FormAutofillPreferences.sys.mjs"
);

const LABEL_PREF = "extensions.formautofill.creditCards.label.enabled";
const CVV_SUPPORTED_PREF = "extensions.formautofill.creditCards.cvv.supported";
const CVV_PREF = "extensions.formautofill.creditCards.cvv.enabled";
const GENERIC_ICON = "chrome://browser/skin/payment-methods-16.svg";
const VISA_LOGO = "chrome://formautofill/content/third-party/cc-logo-visa.svg";

// The Rust store reads a number back as a mask of its last four digits.
const MASKED_NUMBER = "•".repeat(12) + "1111";
const EXPIRY = `04/${TEST_CREDIT_CARD_1["cc-exp-year"]}`;

async function getPaymentRow() {
  await FormAutofillPreferences.prototype.initializePaymentsStorage();
  const items = await FormAutofillPreferences.prototype.makePaymentsListItems();
  const rows = items.filter(item => item.id == "payment-item");
  is(rows.length, 1, "One payment method is listed");
  return rows[0];
}

add_setup(async function () {
  await switchCreditCardStore({ rust: true });
  await SpecialPowers.pushPrefEnv({
    set: [
      [LABEL_PREF, true],
      [CVV_SUPPORTED_PREF, "on"],
      [CVV_PREF, true],
    ],
  });
  await removeAllRecords();
  registerCleanupFunction(removeAllRecords);
});

add_task(async function test_labelIsTheRowLabel() {
  const withoutExpiry = {
    "cc-name": TEST_CREDIT_CARD_1["cc-name"],
    "cc-number": TEST_CREDIT_CARD_1["cc-number"],
  };
  const number = `Visa ${MASKED_NUMBER}`;
  const cases = [
    {
      card: withoutExpiry,
      l10nId: "payment-moz-box-item-with-label",
      cardDetails: number,
    },
    {
      card: TEST_CREDIT_CARD_1,
      l10nId: "payment-moz-box-item-with-label",
      cardDetails: `${number} | ${EXPIRY}`,
    },
    {
      card: { ...withoutExpiry, "cc-csc": "123" },
      l10nId: "payment-moz-box-item-with-label-saved",
      cardDetails: `${number} | CVV`,
    },
    {
      card: { ...TEST_CREDIT_CARD_1, "cc-csc": "123" },
      l10nId: "payment-moz-box-item-with-label-saved",
      cardDetails: `${number} | ${EXPIRY} | CVV`,
    },
  ];

  for (const { card, l10nId, cardDetails } of cases) {
    await setStorage({ ...card, "cc-label": "Travel card" });
    const row = await getPaymentRow();
    is(row.l10nId, l10nId, "The row uses the string for a card with a label");
    Assert.deepEqual(
      row.l10nArgs,
      { label: "Travel card", cardDetails },
      "The label and the card details are passed to Fluent"
    );
    is(row.iconSrc, VISA_LOGO, "The row shows the card's network");
    await removeAllRecords();
  }
});

add_task(async function test_cardWithoutLabelKeepsItsRow() {
  await setStorage(TEST_CREDIT_CARD_1);

  const row = await getPaymentRow();
  is(row.l10nId, "payment-moz-box-item", "The row uses today's string");
  Assert.deepEqual(
    row.l10nArgs,
    { cardNumber: MASKED_NUMBER, expDate: EXPIRY, securityCode: "" },
    "With today's arguments"
  );
  is(row.iconSrc, VISA_LOGO, "The row shows the card's network");

  await removeAllRecords();
});

add_task(async function test_clearingLabelRestoresTheNumber() {
  await setStorage({ ...TEST_CREDIT_CARD_1, "cc-label": "Travel card" });
  const [card] = await getCreditCards();
  await formAutofillStorage.creditCards.update(card.guid, {
    ...TEST_CREDIT_CARD_1,
    "cc-label": "",
  });

  const row = await getPaymentRow();
  is(row.l10nId, "payment-moz-box-item", "The row is back to today's string");
  ok(!("label" in row.l10nArgs), "And has no label");

  await removeAllRecords();
});

add_task(async function test_nothingChangesWhilePrefIsOff() {
  await setStorage({ ...TEST_CREDIT_CARD_1, "cc-label": "Travel card" });
  await SpecialPowers.pushPrefEnv({ set: [[LABEL_PREF, false]] });

  const row = await getPaymentRow();
  is(row.l10nId, "payment-moz-box-item", "The row uses today's string");
  ok(!("label" in row.l10nArgs), "The label is not shown");
  is(row.iconSrc, GENERIC_ICON, "The row keeps the generic icon");

  await SpecialPowers.popPrefEnv();
  await removeAllRecords();
});

add_task(async function test_labelIsRenderedInSettings() {
  await setStorage({ ...TEST_CREDIT_CARD_1, "cc-label": "Travel card" });

  await BrowserTestUtils.withNewTab(
    { gBrowser, url: "about:preferences#privacy" },
    async browser => {
      await SpecialPowers.spawn(
        browser,
        [`Visa ${MASKED_NUMBER} | ${EXPIRY}`],
        async description => {
          const doc = content.document;
          await ContentTaskUtils.waitForMutationCondition(
            doc.documentElement,
            { childList: true, subtree: true },
            () => doc.querySelector("#savedPaymentsButton")
          );
          doc.querySelector("#savedPaymentsButton").click();
          const page = doc.querySelector(
            '[data-category="paneManagePayments"]'
          );
          await ContentTaskUtils.waitForMutationCondition(
            page,
            { childList: true, subtree: true, attributeFilter: ["hidden"] },
            () =>
              !page.hidden && page.querySelector("moz-button[action='edit']")
          );
          const row = page.querySelector(
            "moz-button[action='edit']"
          ).parentNode;
          await ContentTaskUtils.waitForMutationCondition(
            row,
            { attributeFilter: ["label"] },
            () => row.label
          );
          is(row.label, "Travel card", "The row is labelled with the label");
          is(
            row.description,
            description,
            "And described by the card's details"
          );
        }
      );
    }
  );

  await removeAllRecords();
});
