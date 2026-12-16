/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MAX_SELECTED_TABS } = ChromeUtils.importESModule(
  "chrome://browser/content/aiwindow/modules/SmartFormFillConstants.mjs"
);
const { formAutofillStorage } = ChromeUtils.importESModule(
  "resource://autofill/FormAutofillStorage.sys.mjs"
);

const OTHER_SOURCE_URL = "https://example.net/";

async function getSmartFormFillRow(popup) {
  const item = await BrowserTestUtils.waitForMutationCondition(
    popup.richlistbox,
    {
      attributes: true,
      attributeFilter: ["originaltype"],
      childList: true,
      subtree: true,
    },
    () => popup.querySelector('[originaltype="smartFormFill"]'),
    { msg: "Waiting for the Smart Form Fill autocomplete row" }
  );

  const row = item.querySelector("autocomplete-row-item");
  await row.updateComplete;
  return row;
}

async function openTabSelector(win, browser, row) {
  const editButton = row.renderRoot.querySelector(
    "moz-button.secondary-action"
  );

  Assert.ok(editButton, "The edit-sources button should be available");

  const item = row.closest("richlistitem");
  Assert.ok(item, "The Smart Form Fill autocomplete item should be available");

  EventUtils.synthesizeMouseAtCenter(row, { type: "mousemove" }, win);
  await waitForAttribute(
    item,
    "selected",
    () => item.hasAttribute("selected"),
    "Waiting for the Smart Form Fill row to be pointer-selected"
  );
  EventUtils.synthesizeMouseAtCenter(editButton.buttonEl, {}, win);

  return waitForTabSelector(win, browser);
}

/**
 * Waits for the source editor to open and finish rendering.
 *
 * @param {Window} win AI Window containing the form.
 * @param {MozBrowser} browser Browser containing the form.
 * @returns {Promise<object>} The dialog manager, window, and tab selector.
 */
async function waitForTabSelector(win, browser) {
  const dialogManager = win.gBrowser
    .getTabDialogBox(browser)
    .getTabDialogManager();
  await TestUtils.waitForCondition(
    () => dialogManager._dialogs.length === 1,
    "Waiting for the tab-selector dialog"
  );

  const dialog = dialogManager._dialogs[0];
  await dialog._dialogReady;

  const dialogWindow = dialog._frame.contentWindow;
  const tabSelector = dialogWindow.document.querySelector(
    "ai-sff-tab-selector"
  );

  Assert.ok(tabSelector, "The tab-selector component should be rendered");
  await tabSelector.updateComplete;

  return { dialogManager, dialogWindow, tabSelector };
}

/**
 * @param {HTMLElement} tabSelector The source selector.
 * @param {string} url The URL displayed by the tab row.
 * @returns {HTMLElement} The tab row's toggle.
 */
function getTabToggleByUrl(tabSelector, url) {
  const row = [...tabSelector.renderRoot.querySelectorAll("moz-box-item")].find(
    item => item.description === url
  );
  const toggle = row?.querySelector("moz-toggle");
  if (!toggle) {
    throw new Error(`Could not find dialog tab toggle for ${url}`);
  }
  return toggle;
}

/**
 * @param {HTMLElement} address The default address row.
 */
function assertDefaultAddressShown(address) {
  Assert.equal(address.label, "Ana Souza", "Shows the saved full name");
  Assert.equal(
    address.description,
    "1234 Address Way",
    "Shows the saved street address"
  );
  Assert.equal(
    address.iconSrc,
    "chrome://browser/skin/fxa/avatar-empty.svg",
    "Uses the Form Autofill profile icon"
  );
}

async function toggleTab(tabSelector, url) {
  const toggle = getTabToggleByUrl(tabSelector, url);
  await toggle.updateComplete;
  Assert.ok(!toggle.disabled, `The toggle for ${url} should be enabled`);
  const previousPressed = toggle.pressed;

  const toggled = BrowserTestUtils.waitForEvent(toggle, "toggle");
  toggle.buttonEl.click();
  await toggled;
  await tabSelector.updateComplete;

  Assert.notEqual(
    getTabToggleByUrl(tabSelector, url).pressed,
    previousPressed,
    `The pressed state for ${url} should change`
  );
}

function getDialogButton(tabSelector, l10nId) {
  return tabSelector.renderRoot.querySelector(
    `moz-button[data-l10n-id="${l10nId}"]`
  );
}

function activateDialogButton(tabSelector, l10nId, dialogWindow) {
  const button = getDialogButton(tabSelector, l10nId);
  Assert.ok(button, `The ${l10nId} button should be rendered`);
  EventUtils.synthesizeMouseAtCenter(button.buttonEl, {}, dialogWindow);
}

function getSourceLabels(row) {
  return [...row.renderRoot.querySelectorAll(".source-label")].map(label =>
    label.textContent.trim()
  );
}

async function closeDialogAndWaitForAutocomplete(
  dialogManager,
  popup,
  closeDialog
) {
  const popupShown = BrowserTestUtils.waitForPopupEvent(popup, "shown");
  closeDialog();

  await TestUtils.waitForCondition(
    () => !dialogManager._dialogs.length,
    "Waiting for the tab-selector dialog to close"
  );
  await popupShown;

  return getSmartFormFillRow(popup);
}

function activateDialogButtonAndWaitForAutocomplete(
  dialogManager,
  popup,
  tabSelector,
  l10nId,
  dialogWindow
) {
  return closeDialogAndWaitForAutocomplete(dialogManager, popup, () =>
    activateDialogButton(tabSelector, l10nId, dialogWindow)
  );
}

async function openForm(win) {
  const tabUpdated = waitForTabChange("TabAttrModified");
  await BrowserTestUtils.openNewForegroundTab(win.gBrowser, FORM_URL);
  await tabUpdated;
}

describe("Smart Form Fill tab selector", () => {
  const context = useSmartFormFillAutocompleteTest();
  let engine;
  let otherTab;
  let sourceTab;
  let win;

  beforeEach(async () => {
    ({ win, engine } = context);

    const sourceTabUpdated = waitForTabChange("TabAttrModified");
    sourceTab = await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      SOURCE_URL
    );
    await sourceTabUpdated;

    const otherTabUpdated = waitForTabChange("TabAttrModified");
    otherTab = await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      OTHER_SOURCE_URL
    );
    await otherTabUpdated;
  });

  it("renders the initial tab selection", async () => {
    await openForm(win);

    const { browser, popup, row } = await openAutocomplete(
      win,
      "#email",
      engine,
      { selectedSourceUrl: SOURCE_URL }
    );
    const { dialogManager, dialogWindow, tabSelector } = await openTabSelector(
      win,
      browser,
      row
    );

    Assert.deepEqual(
      tabSelector.suggestedTabs.map(tab => tab.url),
      [SOURCE_URL],
      "The relevant source should be shown as suggested"
    );
    Assert.ok(
      getTabToggleByUrl(tabSelector, SOURCE_URL).pressed,
      "The suggested tab should initially be selected"
    );
    Assert.ok(
      tabSelector.otherTabs.some(tab => tab.url === OTHER_SOURCE_URL),
      "The other open tab should be shown"
    );
    Assert.ok(
      !getTabToggleByUrl(tabSelector, OTHER_SOURCE_URL).pressed,
      "The other tab should initially be unselected"
    );
    Assert.ok(
      ![...tabSelector.suggestedTabs, ...tabSelector.otherTabs].some(
        tab => tab.url === FORM_URL
      ),
      "The form tab should not be shown"
    );

    await activateDialogButtonAndWaitForAutocomplete(
      dialogManager,
      popup,
      tabSelector,
      "ai-smart-form-fill-cancel-tab-select-button",
      dialogWindow
    );
    await closeAutocomplete(browser);
  });

  describe("with saved addresses", () => {
    const guids = [];
    let editor;

    usePrefs([
      ["extensions.formautofill.addresses.supported", "on"],
      ["extensions.formautofill.addresses.enabled", true],
    ]);

    beforeEach(async () => {
      await formAutofillStorage.initialize();
      const addresses = formAutofillStorage.addresses;
      guids.push(
        await addresses.add({
          name: "Ana Souza",
          "street-address": "1234 Address Way",
          email: "ana@example.com",
          country: "US",
        })
      );
      guids.push(
        await addresses.add({
          name: "Sam Rivera",
          "street-address": "4321 Address Way",
          email: "sam@example.com",
          country: "US",
        })
      );
      await addresses.notifyUsed(guids[0]);

      await openForm(win);
      const { browser, popup, row } = await openAutocomplete(
        win,
        "#email",
        engine,
        { selectedSourceUrl: SOURCE_URL }
      );
      editor = {
        browser,
        popup,
        ...(await openTabSelector(win, browser, row)),
      };
    });

    afterEach(async () => {
      for (const guid of guids.splice(0)) {
        await formAutofillStorage.addresses.remove(guid);
      }
    });

    it("shows saved addresses before tabs and lets the user switch the selection", async () => {
      const { browser, popup, dialogManager, dialogWindow, tabSelector } =
        editor;
      const [addressGroup, suggestedGroup] =
        tabSelector.renderRoot.querySelectorAll("moz-box-group");
      Assert.ok(
        addressGroup.matches(".ai-smart-form-fill-saved-addresses") &&
          suggestedGroup.matches(".ai-smart-form-fill-suggested-tabs"),
        "Saved addresses section precede Suggested tabs section"
      );

      const toggles = addressGroup.querySelectorAll("moz-toggle");
      Assert.equal(toggles.length, 2, "Both saved addresses have a toggle");

      const [firstToggle, secondToggle] = toggles;
      assertDefaultAddressShown(firstToggle.closest("moz-box-item"));

      Assert.deepEqual(
        [firstToggle.pressed, secondToggle.pressed],
        [true, false],
        "Only the most recently used address is initially selected"
      );

      await secondToggle.updateComplete;
      secondToggle.buttonEl.click();
      await tabSelector.updateComplete;

      Assert.ok(
        !firstToggle.pressed,
        "Selecting another address clears the default selection"
      );
      Assert.ok(secondToggle.pressed, "The second address can be selected");
      Assert.ok(
        getTabToggleByUrl(tabSelector, SOURCE_URL).pressed,
        "Selecting an address doesn't affect the suggested tab selection"
      );

      await activateDialogButtonAndWaitForAutocomplete(
        dialogManager,
        popup,
        tabSelector,
        "ai-smart-form-fill-cancel-tab-select-button",
        dialogWindow
      );
      await closeAutocomplete(browser);
    });

    it("enables the Done button with an address as the only source and saves it", async () => {
      const { browser, popup, dialogManager, tabSelector } = editor;
      const [firstToggle, secondToggle] =
        tabSelector.renderRoot.querySelectorAll(
          'moz-toggle[data-l10n-id="ai-smart-form-fill-address-select-toggle"]'
        );
      const done = getDialogButton(
        tabSelector,
        "ai-smart-form-fill-accept-tab-select-button"
      );

      await toggleTab(tabSelector, SOURCE_URL);
      await firstToggle.updateComplete;
      firstToggle.buttonEl.click();
      await tabSelector.updateComplete;
      Assert.ok(done.disabled, "Done is disabled with every toggle off");

      await secondToggle.updateComplete;
      secondToggle.buttonEl.click();
      await tabSelector.updateComplete;
      await done.updateComplete;
      Assert.ok(!done.disabled, "An address alone enables Done");

      const restoredRow = await closeDialogAndWaitForAutocomplete(
        dialogManager,
        popup,
        () => done.buttonEl.click()
      );
      Assert.deepEqual(
        getSourceLabels(restoredRow),
        ["Sam Rivera"],
        "The popup shows the saved address as its only source"
      );
      await closeAutocomplete(browser);
    });
  });

  it("disables Done when no tabs are selected", async () => {
    await openForm(win);

    const { browser, popup, row } = await openAutocomplete(
      win,
      "#email",
      engine,
      { selectedSourceUrl: SOURCE_URL }
    );
    const { dialogManager, dialogWindow, tabSelector } = await openTabSelector(
      win,
      browser,
      row
    );

    await toggleTab(tabSelector, SOURCE_URL, dialogWindow);

    Assert.ok(
      getDialogButton(
        tabSelector,
        "ai-smart-form-fill-accept-tab-select-button"
      ).disabled,
      "Done should be disabled"
    );

    await activateDialogButtonAndWaitForAutocomplete(
      dialogManager,
      popup,
      tabSelector,
      "ai-smart-form-fill-cancel-tab-select-button",
      dialogWindow
    );
    await closeAutocomplete(browser);
  });

  it("saves source changes when Done is pressed", async () => {
    await openForm(win);

    const { browser, popup, row } = await openAutocomplete(
      win,
      "#email",
      engine,
      { selectedSourceUrl: SOURCE_URL }
    );
    const { dialogManager, dialogWindow, tabSelector } = await openTabSelector(
      win,
      browser,
      row
    );

    await toggleTab(tabSelector, SOURCE_URL, dialogWindow);
    await toggleTab(tabSelector, OTHER_SOURCE_URL, dialogWindow);
    const restoredRow = await activateDialogButtonAndWaitForAutocomplete(
      dialogManager,
      popup,
      tabSelector,
      "ai-smart-form-fill-accept-tab-select-button",
      dialogWindow
    );

    const sourceLabels = getSourceLabels(restoredRow);
    Assert.equal(
      sourceLabels.length,
      1,
      "The reopened row should show one saved source"
    );
    Assert.stringContains(
      sourceLabels[0],
      otherTab.label,
      "The reopened row should show the saved source"
    );

    await closeAutocomplete(browser);
  });

  it("keeps Edit Sources usable by keyboard when tab titles change", async () => {
    await openForm(win);

    const { browser, popup, row } = await openAutocomplete(
      win,
      "#email",
      engine,
      { selectedSourceUrl: SOURCE_URL }
    );

    await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
    await TestUtils.waitForCondition(() => row.selected);
    await BrowserTestUtils.synthesizeKey("VK_TAB", {}, browser);
    await TestUtils.waitForCondition(
      () => row.subfocused,
      "Tab moves the selection to Edit Sources"
    );

    const sourceTitleBeforeOpen = "Source title while autocomplete is open";
    const sourceTitleChanged = BrowserTestUtils.waitForEvent(
      NonPrivateTabs,
      "TabChange",
      false,
      event =>
        event.detail.sourceEvents.includes("TabAttrModified") &&
        sourceTab.label === sourceTitleBeforeOpen
    );
    await SpecialPowers.spawn(
      sourceTab.linkedBrowser,
      [sourceTitleBeforeOpen],
      title => {
        content.document.title = title;
      }
    );
    await sourceTitleChanged;
    Assert.ok(
      row.subfocused,
      "Edit Sources should keep its keyboard selection"
    );

    await BrowserTestUtils.synthesizeKey("VK_RETURN", {}, browser);
    const { dialogManager, dialogWindow, tabSelector } =
      await waitForTabSelector(win, browser);
    const [dialog] = dialogManager._dialogs;
    await toggleTab(tabSelector, SOURCE_URL);
    await toggleTab(tabSelector, OTHER_SOURCE_URL);

    const formTab = win.gBrowser.getTabForBrowser(browser);
    const formTitle = "Form title with a notification";
    const sourceTitle = "Updated source title";
    const titlesChanged = BrowserTestUtils.waitForEvent(
      NonPrivateTabs,
      "TabChange",
      false,
      event =>
        event.detail.sourceEvents.includes("TabAttrModified") &&
        event.detail.windowIds.includes(win.windowGlobalChild.innerWindowId) &&
        formTab.label === formTitle &&
        otherTab.label === sourceTitle
    );
    await Promise.all([
      SpecialPowers.spawn(browser, [formTitle], title => {
        content.document.title = title;
      }),
      SpecialPowers.spawn(otherTab.linkedBrowser, [sourceTitle], title => {
        content.document.title = title;
      }),
    ]);
    await titlesChanged;

    Assert.equal(
      dialogManager._dialogs[0],
      dialog,
      "Title updates should leave the source editor open"
    );
    const restoredRow = await activateDialogButtonAndWaitForAutocomplete(
      dialogManager,
      popup,
      tabSelector,
      "ai-smart-form-fill-accept-tab-select-button",
      dialogWindow
    );
    const sourceLabels = getSourceLabels(restoredRow);
    Assert.equal(
      sourceLabels.length,
      1,
      "The reopened row should show one saved source"
    );
    Assert.stringContains(
      sourceLabels[0],
      sourceTitle,
      "The reopened row should show the saved source with its updated title"
    );
    await closeAutocomplete(browser);
  });

  it("enforces the five-tab selection limit", async () => {
    const otherURLs = [OTHER_SOURCE_URL];
    for (let index = 1; index < MAX_SELECTED_TABS; index++) {
      const url = `${OTHER_SOURCE_URL}?source=${index}`;
      const tabUpdated = waitForTabChange("TabAttrModified");
      otherURLs.push(url);
      await BrowserTestUtils.openNewForegroundTab(win.gBrowser, url);
      await tabUpdated;
    }

    await openForm(win);

    const { browser, popup, row } = await openAutocomplete(
      win,
      "#email",
      engine,
      { selectedSourceUrl: SOURCE_URL }
    );
    const { dialogManager, dialogWindow, tabSelector } = await openTabSelector(
      win,
      browser,
      row
    );

    for (let index = 0; index < MAX_SELECTED_TABS - 1; index++) {
      await toggleTab(tabSelector, otherURLs[index]);
    }

    const lastOtherURL = otherURLs.at(-1);
    Assert.ok(
      getTabToggleByUrl(tabSelector, lastOtherURL).disabled,
      "An unselected tab should be disabled at the limit"
    );

    await toggleTab(tabSelector, SOURCE_URL);
    Assert.ok(
      !getTabToggleByUrl(tabSelector, lastOtherURL).disabled,
      "An unselected tab should be enabled after another is deselected"
    );

    await activateDialogButtonAndWaitForAutocomplete(
      dialogManager,
      popup,
      tabSelector,
      "ai-smart-form-fill-cancel-tab-select-button",
      dialogWindow
    );
    await closeAutocomplete(browser);
  });

  it("preserves source selection when Cancel is pressed", async () => {
    await openForm(win);

    const { browser, popup, row } = await openAutocomplete(
      win,
      "#email",
      engine,
      { selectedSourceUrl: SOURCE_URL }
    );
    const { dialogManager, dialogWindow, tabSelector } = await openTabSelector(
      win,
      browser,
      row
    );

    await toggleTab(tabSelector, SOURCE_URL);
    await toggleTab(tabSelector, OTHER_SOURCE_URL);
    const restoredRow = await activateDialogButtonAndWaitForAutocomplete(
      dialogManager,
      popup,
      tabSelector,
      "ai-smart-form-fill-cancel-tab-select-button",
      dialogWindow
    );

    const sourceLabels = getSourceLabels(restoredRow);
    Assert.equal(
      sourceLabels.length,
      1,
      "The reopened row should show one source"
    );
    Assert.stringContains(
      sourceLabels[0],
      sourceTab.label,
      "The reopened row should retain the original source"
    );

    await closeAutocomplete(browser);
  });

  it("preserves source selection when Escape is pressed", async () => {
    await openForm(win);

    const { browser, popup, row } = await openAutocomplete(
      win,
      "#email",
      engine,
      { selectedSourceUrl: SOURCE_URL }
    );
    const { dialogManager, dialogWindow, tabSelector } = await openTabSelector(
      win,
      browser,
      row
    );

    await toggleTab(tabSelector, SOURCE_URL);
    await toggleTab(tabSelector, OTHER_SOURCE_URL);
    const restoredRow = await closeDialogAndWaitForAutocomplete(
      dialogManager,
      popup,
      () => EventUtils.synthesizeKey("KEY_Escape", {}, dialogWindow)
    );

    const sourceLabels = getSourceLabels(restoredRow);
    Assert.equal(
      sourceLabels.length,
      1,
      "The reopened row should show one source"
    );
    Assert.stringContains(
      sourceLabels[0],
      sourceTab.label,
      "The reopened row should retain the original source"
    );

    await closeAutocomplete(browser);
  });
});
