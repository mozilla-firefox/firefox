"use strict";

requestLongerTimeout(3);

const { AddressTelemetry } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/formautofill/shared/AutofillTelemetry.sys.mjs"
);

// Telemetry definitions
const EVENT_CATEGORY = "address";

const SCALAR_AUTOFILL_PROFILE_COUNT =
  "formautofill.addresses.autofill_profiles_count";

// Autofill UI
const MANAGE_DIALOG_URL = MANAGE_ADDRESSES_DIALOG_URL;
const EDIT_DIALOG_URL = EDIT_ADDRESS_DIALOG_URL;
const DIALOG_SIZE = "width=600,height=400";
const MANAGE_RECORD_SELECTOR = "#addresses";

// Test specific definitions
const TEST_PROFILE = TEST_ADDRESS_1;
const TEST_PROFILE_1 = TEST_ADDRESS_1;
const TEST_PROFILE_2 = TEST_ADDRESS_2;
const TEST_PROFILE_3 = TEST_ADDRESS_3;

const TEST_FOCUS_NAME_FIELD = "given-name";
const TEST_FOCUS_NAME_FIELD_SELECTOR = "#" + TEST_FOCUS_NAME_FIELD;

// Used for tests that update address fields after filling
const TEST_NEW_VALUES = {
  "#given-name": "Test User",
  "#organization": "Sesame Street",
  "#street-address": "123 Sesame Street",
  "#tel": "1-345-345-3456",
};

const TEST_UPDATE_PROFILE_2_VALUES = {
  "#email": "profile2@mozilla.org",
};
const TEST_BASIC_ADDRESS_FORM_URL = ADDRESS_FORM_URL;
const TEST_BASIC_ADDRESS_FORM_WITHOUT_AC_URL =
  ADDRESS_FORM_WITHOUT_AUTOCOMPLETE_URL;
// This should be sync with the address fields that appear in TEST_BASIC_ADDRESS_FORM
const TEST_BASIC_ADDRESS_FORM_FIELDS = [
  "street_address",
  "address_level1",
  "address_level2",
  "postal_code",
  "country",
  "given_name",
  "family_name",
  "organization",
  "email",
  "tel",
];

function buildFormExtra(list, fields, fieldValue, defaultValue, aExtra = {}) {
  let extra = {};
  for (const field of list) {
    if (aExtra[field]) {
      extra[field] = aExtra[field];
    } else {
      extra[field] = fields.includes(field) ? fieldValue : defaultValue;
    }
  }
  return extra;
}

/**
 * Utility function to generate expected value for `address_form` and `address_form_ext`
 * telemetry event.
 *
 * @param {string} method see `methods` in `address_form` event telemetry
 * @param {object} defaultExtra default extra object, this will not be overwritten
 * @param {object} fields address fields that will be set to `value` param
 * @param {string} value value to set for fields list in `fields` argument
 * @param {string} defaultValue value to set for address fields that are not listed in `fields` argument`
 */
function formArgs(
  method,
  defaultExtra,
  fields = [],
  value = undefined,
  defaultValue = null
) {
  if (["popup_shown", "filled_modified"].includes(method)) {
    return [["address", method, "address_form", undefined, defaultExtra]];
  }
  let extra = buildFormExtra(
    AddressTelemetry.SUPPORTED_FIELDS_IN_FORM,
    fields,
    value,
    defaultValue,
    defaultExtra
  );

  let extraExt = buildFormExtra(
    AddressTelemetry.SUPPORTED_FIELDS_IN_FORM_EXT,
    fields,
    value,
    defaultValue,
    defaultExtra
  );

  // The order here should sync with AutofillTelemetry.
  return [
    ["address", method, "address_form", undefined, extra],
    ["address", method, "address_form_ext", undefined, extraExt],
  ];
}

function getProfiles() {
  return getAddresses();
}

async function assertTelemetry(expected) {
  for (const [, method, object, , extra] of expected) {
    const eventMethod = method.replace(/(_[a-z])/g, c => c[1].toUpperCase());
    const eventObject = object.replace(/(_[a-z])/g, c => c[1].toUpperCase());
    const eventName =
      eventMethod + eventObject[0].toUpperCase() + eventObject.substr(1);
    const events = Glean.address[eventName].testGetValue();
    Assert.equal(events.length, 1, `Expected 1 event of type ${eventName}.`);
    if (extra) {
      const eventExtra = events[0].extra;
      Assert.ok(!!eventExtra.value, "Flow id is present.");
      for (const [k, v] of Object.entries(extra)) {
        Assert.equal(v, eventExtra[k], `Extra ${k} should match.`);
      }
    }
  }
}

async function openTabAndUseAutofillProfile(
  idx,
  profile,
  { closeTab = true, submitForm = true } = {}
) {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_BASIC_ADDRESS_FORM_URL
  );
  let browser = tab.linkedBrowser;

  await openPopupOn(browser, "form " + TEST_FOCUS_NAME_FIELD_SELECTOR);

  for (let i = 0; i <= idx; i++) {
    await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
  }

  await BrowserTestUtils.synthesizeKey("VK_RETURN", {}, browser);
  await waitForAutofill(
    browser,
    TEST_FOCUS_NAME_FIELD_SELECTOR,
    profile[TEST_FOCUS_NAME_FIELD]
  );
  await focusUpdateSubmitForm(
    browser,
    {
      focusSelector: TEST_FOCUS_NAME_FIELD_SELECTOR,
      newValues: {},
    },
    submitForm
  );

  if (!closeTab) {
    return tab;
  }

  await BrowserTestUtils.removeTab(tab);
  return null;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      [ENABLED_AUTOFILL_ADDRESSES_PREF, true],
      [AUTOFILL_ADDRESSES_AVAILABLE_PREF, "on"],
      ["extensions.formautofill.addresses.capture.enabled", true],
      ["extensions.formautofill.addresses.capture.requiredFields", ""],
    ],
  });

  Services.telemetry.clearEvents();
  Services.telemetry.clearScalars();
});

add_task(async function test_popup_opened() {
  await setStorage(TEST_PROFILE);
  Services.fog.testResetFOG();

  await BrowserTestUtils.withNewTab(
    { gBrowser, url: TEST_BASIC_ADDRESS_FORM_URL },
    async function (browser) {
      const focusInput = TEST_FOCUS_NAME_FIELD_SELECTOR;

      await openPopupOn(browser, focusInput);

      // Clean up
      await closePopup(browser);
    }
  );

  const fields = TEST_BASIC_ADDRESS_FORM_FIELDS;
  await assertTelemetry([
    ...formArgs("detected", {}, fields, "true", "false"),
    ...formArgs("popup_shown", { field_name: TEST_FOCUS_NAME_FIELD }),
  ]);

  await removeAllRecords();
  Services.telemetry.clearEvents();
});

add_task(async function test_popup_opened_form_without_autocomplete() {
  await setStorage(TEST_PROFILE);
  Services.fog.testResetFOG();

  await BrowserTestUtils.withNewTab(
    { gBrowser, url: TEST_BASIC_ADDRESS_FORM_WITHOUT_AC_URL },
    async function (browser) {
      const focusInput = TEST_FOCUS_NAME_FIELD_SELECTOR;
      await openPopupOn(browser, focusInput);
      await closePopup(browser);
    }
  );

  const fields = TEST_BASIC_ADDRESS_FORM_FIELDS;
  await assertTelemetry([
    ...formArgs("detected", {}, fields, "0", "false"),
    ...formArgs("popup_shown", { field_name: TEST_FOCUS_NAME_FIELD }),
  ]);

  await removeAllRecords();
  Services.telemetry.clearEvents();
});

add_task(async function test_submit_autofill_profile_new() {
  async function test_per_command(command, idx, expectChanged = undefined) {
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: TEST_BASIC_ADDRESS_FORM_URL },
      async function (browser) {
        let onPopupShown = waitForPopupShown();
        let onChanged;
        if (expectChanged !== undefined) {
          onChanged = TestUtils.topicObserved("formautofill-storage-changed");
        }

        await focusUpdateSubmitForm(browser, {
          focusSelector: TEST_FOCUS_NAME_FIELD_SELECTOR,
          newValues: TEST_NEW_VALUES,
        });

        await onPopupShown;
        await clickDoorhangerButton(command, idx);
        if (expectChanged !== undefined) {
          await onChanged;
          Assert.equal(
            Glean.formautofillAddresses.autofillProfilesCount.testGetValue(),
            expectChanged,
            `There should be ${expectChanged} profile(s) stored.`
          );
        }
      }
    );

    await removeAllRecords();
  }

  Services.telemetry.clearEvents();
  Services.telemetry.clearScalars();

  const fields = TEST_BASIC_ADDRESS_FORM_FIELDS;
  const expected_parent = [
    ...formArgs("detected", {}, fields, "true", "false"),
    ...formArgs(
      "submitted",
      {
        street_address: "user_filled",
        address_level1: "not_filled",
        address_level2: "not_filled",
        postal_code: "not_filled",
        country: "not_filled",
        given_name: "user_filled",
        family_name: "not_filled",
        organization: "user_filled",
        email: "not_filled",
        tel: "user_filled",
      },
      [],
      "",
      "unavailable"
    ),
  ];

  Services.fog.testResetFOG();
  await test_per_command(MAIN_BUTTON, undefined, 1);
  await assertTelemetry([
    ...expected_parent,
    [EVENT_CATEGORY, "show", "capture_doorhanger"],
    [EVENT_CATEGORY, "save", "capture_doorhanger"],
  ]);

  await removeAllRecords();
  Services.telemetry.clearEvents();
});

add_task(async function test_submit_autofill_profile_update() {
  async function test_per_command(command, idx, expectChanged = undefined) {
    await setStorage(TEST_PROFILE_2);
    let profiles = await getProfiles();
    Assert.equal(profiles.length, 1, "1 entry in storage");

    await BrowserTestUtils.withNewTab(
      { gBrowser, url: TEST_BASIC_ADDRESS_FORM_URL },
      async function (browser) {
        let onPopupShown = waitForPopupShown();
        let onChanged;
        if (expectChanged !== undefined) {
          onChanged = TestUtils.topicObserved("formautofill-storage-changed");
        }

        await openPopupOn(browser, TEST_FOCUS_NAME_FIELD_SELECTOR);
        await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
        await BrowserTestUtils.synthesizeKey("VK_RETURN", {}, browser);

        await waitForAutofill(
          browser,
          TEST_FOCUS_NAME_FIELD_SELECTOR,
          TEST_PROFILE_2[TEST_FOCUS_NAME_FIELD]
        );
        await focusUpdateSubmitForm(browser, {
          focusSelector: TEST_FOCUS_NAME_FIELD_SELECTOR,
          newValues: TEST_UPDATE_PROFILE_2_VALUES,
        });
        await onPopupShown;
        await clickDoorhangerButton(command, idx);
        if (expectChanged !== undefined) {
          await onChanged;
          Assert.equal(
            Glean.formautofillAddresses.autofillProfilesCount.testGetValue(),
            expectChanged,
            `There should be ${expectChanged} profile(s) stored.`
          );
        }
      }
    );

    SpecialPowers.clearUserPref(ENABLED_AUTOFILL_ADDRESSES_PREF);

    await removeAllRecords();
  }
  Services.telemetry.clearEvents();
  Services.telemetry.clearScalars();

  const fields = TEST_BASIC_ADDRESS_FORM_FIELDS;
  const expected_parent = [
    ...formArgs("detected", {}, fields, "true", "false"),
    ...formArgs("popup_shown", { field_name: TEST_FOCUS_NAME_FIELD }),
    ...formArgs(
      "filled",
      {
        given_name: "filled",
        street_address: "filled",
        country: "filled",
      },
      fields,
      "not_filled",
      "unavailable"
    ),
    ...formArgs(
      "submitted",
      {
        given_name: "autofilled",
        street_address: "autofilled",
        country: "autofilled",
        email: "user_filled",
      },
      fields,
      "not_filled",
      "unavailable"
    ),
  ];

  Services.fog.testResetFOG();
  await test_per_command(MAIN_BUTTON, undefined, 1);
  await assertTelemetry([
    ...expected_parent,
    [EVENT_CATEGORY, "show", "update_doorhanger"],
    [EVENT_CATEGORY, "update", "update_doorhanger"],
  ]);

  Services.fog.testResetFOG();
  await test_per_command(SECONDARY_BUTTON);
  await assertTelemetry([
    ...expected_parent,
    [EVENT_CATEGORY, "show", "update_doorhanger"],
    [EVENT_CATEGORY, "cancel", "update_doorhanger"],
  ]);

  await removeAllRecords();
});

add_task(async function test_removingAutofillProfilesViaKeyboardDelete() {
  await setStorage(TEST_PROFILE);
  Services.fog.testResetFOG();

  let win = window.openDialog(MANAGE_DIALOG_URL, null, DIALOG_SIZE);
  await waitForFocusAndFormReady(win);

  let selRecords = win.document.querySelector(MANAGE_RECORD_SELECTOR);
  Assert.equal(selRecords.length, 1, "One entry");

  EventUtils.synthesizeMouseAtCenter(selRecords.children[0], {}, win);
  EventUtils.synthesizeKey("VK_DELETE", {}, win);
  await BrowserTestUtils.waitForEvent(selRecords, "RecordsRemoved");
  Assert.equal(selRecords.length, 0, "No entry left");

  win.close();

  await assertTelemetry([
    [EVENT_CATEGORY, "show", "manage"],
    [EVENT_CATEGORY, "delete", "manage"],
  ]);

  await removeAllRecords();
});

add_task(async function test_saveAutofillProfile() {
  Services.fog.testResetFOG();

  await testDialog(EDIT_DIALOG_URL, win => {
    // TODP: Default to US because the layout will be different
    EventUtils.synthesizeKey("VK_TAB", {}, win);
    EventUtils.synthesizeKey(TEST_PROFILE["given-name"], {}, win);
    EventUtils.synthesizeKey("VK_TAB", {}, win);
    EventUtils.synthesizeKey("VK_TAB", {}, win);
    EventUtils.synthesizeKey(TEST_PROFILE["family-name"], {}, win);
    EventUtils.synthesizeKey("VK_TAB", {}, win);
    EventUtils.synthesizeKey(TEST_PROFILE["street-address"], {}, win);
    EventUtils.synthesizeKey("VK_TAB", {}, win);
    EventUtils.synthesizeKey(TEST_PROFILE["address-level2"], {}, win);
    EventUtils.synthesizeKey("VK_TAB", {}, win);
    EventUtils.synthesizeKey("VK_TAB", {}, win);
    EventUtils.synthesizeKey(TEST_PROFILE["postal-code"], {}, win);
    info("saving one entry");
    win.document.querySelector("#save").click();
  });

  await assertTelemetry([[EVENT_CATEGORY, "add", "manage"]]);

  await removeAllRecords();
  Services.telemetry.clearEvents();
  Services.telemetry.clearScalars();
});

add_task(async function test_editAutofillProfile() {
  Services.fog.testResetFOG();

  await setStorage(TEST_PROFILE);

  let profiles = await getProfiles();
  Assert.equal(profiles.length, 1, "1 entry in storage");
  await testDialog(
    EDIT_DIALOG_URL,
    win => {
      EventUtils.synthesizeKey("VK_TAB", {}, win);
      EventUtils.synthesizeKey("VK_RIGHT", {}, win);
      EventUtils.synthesizeKey("test", {}, win);
      win.document.querySelector("#save").click();
    },
    {
      record: profiles[0],
    }
  );

  await assertTelemetry([
    [EVENT_CATEGORY, "show_entry", "manage"],
    [EVENT_CATEGORY, "edit", "manage"],
  ]);

  await removeAllRecords();
});

add_task(async function test_histogram() {
  await setStorage(TEST_PROFILE_1, TEST_PROFILE_2, TEST_PROFILE_3);
  let profiles = await getProfiles();
  Assert.equal(profiles.length, 3, "3 entry in storage");

  await openTabAndUseAutofillProfile(0, TEST_PROFILE_1);

  await openTabAndUseAutofillProfile(1, TEST_PROFILE_2);

  await openTabAndUseAutofillProfile(0, TEST_PROFILE_2);

  await openTabAndUseAutofillProfile(1, TEST_PROFILE_1);

  await openTabAndUseAutofillProfile(2, TEST_PROFILE_3);

  await removeAllRecords();
});

add_task(async function test_click_doorhanger_menuitems() {
  const TESTS = [
    {
      button: ADDRESS_MENU_BUTTON,
      menuItem: ADDRESS_MENU_LEARN_MORE,
      expectedEvt: "learn_more",
    },
    {
      button: ADDRESS_MENU_BUTTON,
      menuItem: ADDRESS_MENU_PREFENCE,
      expectedEvt: "pref",
    },
  ];

  const fields = TEST_BASIC_ADDRESS_FORM_FIELDS;
  for (const TEST of TESTS) {
    Services.fog.testResetFOG();
    await BrowserTestUtils.withNewTab(
      { gBrowser, url: TEST_BASIC_ADDRESS_FORM_URL },
      async function (browser) {
        await showAddressDoorhanger(browser);

        const tabOpenPromise = BrowserTestUtils.waitForNewTab(gBrowser);
        await clickAddressDoorhangerButton(TEST.button, TEST.menuItem);
        gBrowser.removeTab(await tabOpenPromise);
      }
    );

    const expected_parent = [
      ...formArgs("detected", {}, fields, "true", "false"),
      ...formArgs(
        "submitted",
        {
          street_address: "user_filled",
          address_level1: "not_filled",
          address_level2: "not_filled",
          postal_code: "not_filled",
          country: "not_filled",
          given_name: "user_filled",
          family_name: "user_filled",
          organization: "user_filled",
          email: "not_filled",
          tel: "not_filled",
        },
        [],
        "",
        "unavailable"
      ),
    ];

    await assertTelemetry([
      ...expected_parent,
      [EVENT_CATEGORY, "show", "capture_doorhanger"],
      [EVENT_CATEGORY, TEST.expectedEvt, "capture_doorhanger"],
    ]);
  }
});

add_task(async function test_show_edit_doorhanger() {
  Services.fog.testResetFOG();
  await BrowserTestUtils.withNewTab(
    { gBrowser, url: TEST_BASIC_ADDRESS_FORM_URL },
    async function (browser) {
      await showAddressDoorhanger(browser);

      const onEditPopupShown = waitForPopupShown();
      await clickAddressDoorhangerButton(EDIT_ADDRESS_BUTTON);
      await onEditPopupShown;

      await clickAddressDoorhangerButton(MAIN_BUTTON);
    }
  );

  const fields = TEST_BASIC_ADDRESS_FORM_FIELDS;
  const expected_parent = [
    ...formArgs("detected", {}, fields, "true", "false"),
    ...formArgs(
      "submitted",
      {
        street_address: "user_filled",
        address_level1: "not_filled",
        address_level2: "not_filled",
        postal_code: "not_filled",
        country: "not_filled",
        given_name: "user_filled",
        family_name: "user_filled",
        organization: "user_filled",
        email: "not_filled",
        tel: "not_filled",
      },
      [],
      "",
      "unavailable"
    ),
  ];

  await assertTelemetry([
    ...expected_parent,
    [EVENT_CATEGORY, "show", "capture_doorhanger"],
    [EVENT_CATEGORY, "show", "edit_doorhanger"],
    [EVENT_CATEGORY, "save", "edit_doorhanger"],
  ]);

  await removeAllRecords();
});

add_task(async function test_clear_autofill_profile_autofill() {
  // Address does not have clear pref. Keep the test so we know we should implement
  // the test if we support clearing address via autocomplete.
  Assert.ok(true);
});
