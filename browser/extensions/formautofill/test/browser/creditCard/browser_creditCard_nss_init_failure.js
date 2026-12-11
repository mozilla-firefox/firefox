"use strict";

// When PSM cannot initialize NSS, opening the Rust autofill store fails with an
// exception instead of crashing (bug 2103265). The credit card flows keep
// working as far as the browser is concerned: the page, the popup and the
// preferences stay usable, and the failure only shows up as an error.

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);
const { RustAutofillStore } = ChromeUtils.importESModule(
  "resource://autofill/RustAutofillStore.sys.mjs"
);
const { RustAutofillCreditCardsAdapter } = ChromeUtils.importESModule(
  "resource://autofill/RustAutofillCreditCardStorage.sys.mjs"
);

const PSM_ERROR = /NSS could not be initialized/;

let psmFails = false;

function waitForPSMError() {
  return new Promise(resolve => {
    const listener = {
      observe(message) {
        if (PSM_ERROR.test(message.message)) {
          Services.console.unregisterListener(listener);
          resolve();
        }
      },
    };
    Services.console.registerListener(listener);
  });
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["toolkit.osKeyStore.unofficialBuildOnlyLogin", ""]],
  });
  await switchCreditCardStore({ rust: true });
  // Saved while NSS works, so the failure is the only thing in the way.
  await removeAllRecords();
  await setStorage(TEST_CREDIT_CARD_1);

  // The open of the store is started when the adapter is built, and fails
  // before an operation awaits it.
  PromiseTestUtils.allowMatchingRejectionsGlobally(PSM_ERROR);
  // Native code on other threads also gets PSM, so only the JS call the store
  // makes before opening is made to fail. The stub cannot be restored from a
  // native wrapper, so it stays and stops failing instead; a sandbox of its own
  // keeps the head's sinon.restore() from trying.
  const getServiceOrig = Cc["@mozilla.org/psm;1"].getService;
  psmFails = true;
  sinon
    .createSandbox()
    .stub(Cc["@mozilla.org/psm;1"], "getService")
    .callsFake(function (...args) {
      if (psmFails) {
        throw Components.Exception(
          "NSS could not be initialized",
          Cr.NS_ERROR_FAILURE
        );
      }
      return getServiceOrig.apply(this, args);
    });
  // The store and the adapter keep the outcome of the first open.
  RustAutofillStore._instance = null;
  RustAutofillCreditCardsAdapter._instance = null;

  registerCleanupFunction(() => {
    psmFails = false;
    RustAutofillStore._instance = null;
    RustAutofillCreditCardsAdapter._instance = null;
  });
});

add_task(async function test_autocomplete() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CREDITCARD_FORM_URL },
    async function (browser) {
      await SimpleTest.promiseFocus(browser);
      const failed = waitForPSMError();
      await focusAndWaitForFieldsIdentified(browser, "#cc-name");
      await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
      await failed;
    }
  );
});

add_task(async function test_capture() {
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: CREDITCARD_FORM_URL },
    async function (browser) {
      const failed = waitForPSMError();
      await focusUpdateSubmitForm(browser, {
        focusSelector: "#cc-name",
        newValues: {
          "#cc-name": TEST_CREDIT_CARD_2["cc-name"],
          "#cc-number": TEST_CREDIT_CARD_2["cc-number"],
          "#cc-exp-month": TEST_CREDIT_CARD_2["cc-exp-month"],
          "#cc-exp-year": TEST_CREDIT_CARD_2["cc-exp-year"],
        },
      });
      await failed;
    }
  );
});

add_task(async function test_settings_page() {
  // The dialog never finishes loading its list, so it is not waited for.
  const failed = waitForPSMError();
  const win = window.openDialog(
    MANAGE_CREDIT_CARDS_DIALOG_URL,
    null,
    "width=600,height=600",
    { l10nStrings: ManageAddresses.getAddressL10nStrings() }
  );
  await failed;
  const unloaded = BrowserTestUtils.waitForEvent(win, "unload");
  win.close();
  await unloaded;
});

add_task(async function test_psm_recovers() {
  // The cleanup of the earlier tasks reads the store, which needs NSS again.
  psmFails = false;
  RustAutofillStore._instance = null;
  RustAutofillCreditCardsAdapter._instance = null;
  is(
    (await formAutofillStorage.creditCards.getAll()).length,
    1,
    "The card saved before the failure is still there"
  );
});
