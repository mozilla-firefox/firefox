/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const LABEL_PREF = "extensions.formautofill.creditCards.label.enabled";

async function getLabelField(win) {
  const field = win.document.querySelector("#cc-label");
  await field?.updateComplete;
  return field;
}

async function typeLabel(win, text) {
  const field = await getLabelField(win);
  field.inputEl.focus();
  field.inputEl.select();
  if (text) {
    EventUtils.sendString(text, win);
  } else {
    EventUtils.synthesizeKey("VK_BACK_SPACE", {}, win);
  }
}

async function editStoredCard(testFn) {
  const [card] = await getCreditCards();
  await testDialog(EDIT_CREDIT_CARD_DIALOG_URL, testFn, { record: card });
  return (await getCreditCards())[0];
}

add_setup(async function () {
  await switchCreditCardStore({ rust: true });
  await SpecialPowers.pushPrefEnv({ set: [[LABEL_PREF, true]] });
  registerCleanupFunction(removeAllRecords);
});

add_task(async function test_fieldAbsentWhenPrefDisabled() {
  await SpecialPowers.pushPrefEnv({ set: [[LABEL_PREF, false]] });

  await testDialog(EDIT_CREDIT_CARD_DIALOG_URL, async win => {
    ok(!(await getLabelField(win)), "The label field is not in the form");
    ok(
      !win.document.querySelector("#cc-label-container"),
      "Nor is its container"
    );
    win.document.querySelector("#cancel").click();
  });

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_fieldAbsentWhileJsonStoreServes() {
  await switchCreditCardStore({ rust: false });

  await testDialog(EDIT_CREDIT_CARD_DIALOG_URL, async win => {
    ok(!(await getLabelField(win)), "The label field is not in the form");
    win.document.querySelector("#cancel").click();
  });

  await switchCreditCardStore({ rust: true });
});

add_task(async function test_fieldFollowsTheCardDetails() {
  await testDialog(EDIT_CREDIT_CARD_DIALOG_URL, async win => {
    const field = await getLabelField(win);
    ok(field, "The label field is in the form");
    is(
      win.document.querySelector("#cc-csc-container").nextElementSibling,
      win.document.querySelector("#cc-label-container"),
      "It comes after the expiry and security code fields"
    );
    await win.document.l10n.translateElements([field]);
    ok(field.label, "It has a label");
    ok(field.description, "It has helper text");
    is(field.value, "", "It is empty for a new card");
    win.document.querySelector("#cancel").click();
  });
});

add_task(async function test_addChangeAndClearLabel() {
  await setStorage(TEST_CREDIT_CARD_1);

  let card = await editStoredCard(async win => {
    is((await getLabelField(win)).value, "", "The card has no label yet");
    await typeLabel(win, "  Travel card ");
    win.document.querySelector("#save").click();
  });
  is(card["cc-label"], "Travel card", "The label is saved, trimmed");

  card = await editStoredCard(async win => {
    is(
      (await getLabelField(win)).value,
      "Travel card",
      "The stored label is shown"
    );
    await typeLabel(win, "Joint account");
    win.document.querySelector("#save").click();
  });
  is(card["cc-label"], "Joint account", "The label is changed");

  card = await editStoredCard(async win => {
    await typeLabel(win, "");
    is((await getLabelField(win)).value, "", "The field is emptied");
    win.document.querySelector("#save").click();
  });
  ok(!("cc-label" in card), "Emptying the field removes the label");
  is(
    card["cc-name"],
    TEST_CREDIT_CARD_1["cc-name"],
    "The rest of the card is unchanged"
  );

  await removeAllRecords();
});

add_task(async function test_longLabelIsSaved() {
  await setStorage(TEST_CREDIT_CARD_1);
  const long = "x".repeat(100);

  const card = await editStoredCard(async win => {
    await typeLabel(win, long);
    ok(!win.document.querySelector("#save").disabled, "Save is enabled");
    win.document.querySelector("#save").click();
  });
  is(card["cc-label"], long, "A label of any length is saved");

  await removeAllRecords();
});

add_task(async function test_savingWithPrefOffKeepsLabel() {
  await setStorage({ ...TEST_CREDIT_CARD_1, "cc-label": "Travel card" });
  await SpecialPowers.pushPrefEnv({ set: [[LABEL_PREF, false]] });

  const hidden = await editStoredCard(async win => {
    ok(!(await getLabelField(win)), "The form has no label field");
    const name = win.document.querySelector("#cc-name");
    await name.updateComplete;
    name.inputEl.focus();
    name.inputEl.select();
    EventUtils.sendString("Jane Roe", win);
    win.document.querySelector("#save").click();
  });
  is(hidden["cc-name"], "Jane Roe", "The edit saved");
  is(hidden["cc-label"], "Travel card", "The stored label was left alone");

  await SpecialPowers.popPrefEnv();

  await removeAllRecords();
});
