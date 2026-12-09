/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PROGRAMMATIC_TABS = [
  {
    linkedPanel: "prog-1",
    title: "Programmatic Tab 1",
    iconSrc: "chrome://branding/content/icon16.png",
    url: "https://prog1.example",
    checked: false,
  },
  {
    linkedPanel: "prog-2",
    title: "Programmatic Tab 2",
    iconSrc: "chrome://branding/content/icon16.png",
    url: "https://prog2.example",
    checked: false,
  },
];

describe("ai-website-confirmation", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openComponentTestPage(
      "test_website_confirmation_page.html",
      "ai-website-confirmation"
    );
    browser = tab.linkedBrowser;
  });

  afterEach(async () => {
    if (tab) {
      await BrowserTestUtils.removeTab(tab);
    }
    tab = null;
  });

  it("renders the tabs it was given", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const emptyConfirmation = content.document.getElementById(
        "test-confirmation-empty"
      );
      const mixedConfirmation = content.document.getElementById(
        "test-confirmation-mixed"
      );
      const allCheckedConfirmation = content.document.getElementById(
        "test-confirmation-all-checked"
      );
      Assert.ok(emptyConfirmation, "Empty confirmation component exists");
      Assert.ok(mixedConfirmation, "Mixed confirmation component exists");
      Assert.ok(
        allCheckedConfirmation,
        "All-checked confirmation component exists"
      );
      Assert.equal(
        emptyConfirmation.tabs.length,
        0,
        "Empty confirmation has no tabs"
      );
      Assert.equal(
        mixedConfirmation.tabs.length,
        4,
        "Mixed confirmation has 4 tabs"
      );
      Assert.equal(
        allCheckedConfirmation.tabs.length,
        2,
        "All-checked confirmation has 2 tabs"
      );
      const mixedTabs = mixedConfirmation.tabs;
      Assert.equal(mixedTabs[0].checked, true, "First tab is checked");
      Assert.equal(mixedTabs[1].checked, false, "Second tab is unchecked");
      Assert.equal(mixedTabs[2].checked, true, "Third tab is checked");
      Assert.equal(mixedTabs[3].checked, false, "Fourth tab is unchecked");
    });
  });

  describe("toggle all button", () => {
    it("selects every tab when some are unchecked", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const confirmation = content.document.getElementById(
          "test-confirmation-mixed"
        );
        const selectAllButton =
          confirmation.shadowRoot.querySelectorAll("moz-button")[1];
        Assert.ok(selectAllButton, "Select all button exists");
        Assert.equal(
          selectAllButton.getAttribute("data-l10n-id"),
          "smart-window-confirm-select-all",
          "Button shows 'Select all' when some unchecked"
        );
        const selectionChange = ContentTaskUtils.waitForEvent(
          confirmation,
          "ai-website-confirmation:selection-change",
          false,
          null,
          true
        );
        const toggleAll = ContentTaskUtils.waitForEvent(
          confirmation,
          "ai-website-confirmation:toggle-all",
          false,
          null,
          true
        );

        selectAllButton.click();
        const event = await selectionChange;
        await confirmation.updateComplete;

        Assert.equal(
          (await toggleAll).detail.allSelected,
          true,
          "Toggle all event reports a select all"
        );
        Assert.ok(
          confirmation.tabs.every(t => t.checked),
          "All tabs are checked after select all"
        );
        Assert.equal(
          event.detail.selectedTabs.length,
          4,
          "Event shows 4 selected tabs"
        );
        Assert.equal(
          selectAllButton.getAttribute("data-l10n-id"),
          "smart-window-confirm-deselect-all",
          "Button shows 'Deselect all' when all checked"
        );
      });
    });

    it("deselects every tab once all are selected", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const confirmation = content.document.getElementById(
          "test-confirmation-mixed"
        );
        const selectAllButton =
          confirmation.shadowRoot.querySelectorAll("moz-button")[1];
        const selected = ContentTaskUtils.waitForEvent(
          confirmation,
          "ai-website-confirmation:toggle-all",
          false,
          null,
          true
        );
        selectAllButton.click();
        await selected;
        await confirmation.updateComplete;
        const selectionChange = ContentTaskUtils.waitForEvent(
          confirmation,
          "ai-website-confirmation:selection-change",
          false,
          null,
          true
        );
        const toggleAll = ContentTaskUtils.waitForEvent(
          confirmation,
          "ai-website-confirmation:toggle-all",
          false,
          null,
          true
        );

        selectAllButton.click();
        await selectionChange;

        Assert.equal(
          (await toggleAll).detail.allSelected,
          false,
          "Toggle all event reports a deselect all"
        );
        Assert.ok(
          confirmation.tabs.every(t => !t.checked),
          "All tabs are unchecked after deselect all"
        );
      });
    });

    it("offers and reports Select all without tabs", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const confirmation = content.document.getElementById(
          "test-confirmation-empty"
        );
        const toggleButton =
          confirmation.shadowRoot.querySelectorAll("moz-button")[1];
        Assert.equal(
          toggleButton.getAttribute("data-l10n-id"),
          "smart-window-confirm-select-all",
          "Button shows 'Select all' when there are no tabs"
        );
        const toggleAll = ContentTaskUtils.waitForEvent(
          confirmation,
          "ai-website-confirmation:toggle-all",
          false,
          null,
          true
        );

        toggleButton.click();

        Assert.equal(
          (await toggleAll).detail.allSelected,
          true,
          "Toggle all event matches the 'Select all' label"
        );
      });
    });

    it("offers Deselect all and counts every tab when all start checked", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const confirmation = content.document.getElementById(
          "test-confirmation-all-checked"
        );
        const buttons = confirmation.shadowRoot.querySelectorAll("moz-button");
        Assert.ok(
          confirmation.tabs.every(t => t.checked),
          "All tabs initially checked"
        );
        Assert.equal(
          buttons[1].getAttribute("data-l10n-id"),
          "smart-window-confirm-deselect-all",
          "Button shows 'Deselect all' when all initially checked"
        );
        const l10nArgs = JSON.parse(buttons[2].getAttribute("data-l10n-args"));
        Assert.equal(l10nArgs.count, 2, "Close button shows count of 2");
        Assert.equal(buttons[2].disabled, false, "Close button is enabled");
      });
    });
  });

  describe("close tabs button", () => {
    it("shows the count of selected tabs", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const confirmation = content.document.getElementById(
          "test-confirmation-mixed"
        );
        const closeButton =
          confirmation.shadowRoot.querySelectorAll("moz-button")[2];
        Assert.ok(closeButton, "Close button exists");
        Assert.equal(
          confirmation.tabs.filter(t => t.checked).length,
          2,
          "Initially 2 tabs are selected"
        );
        Assert.equal(
          closeButton.getAttribute("data-l10n-id"),
          "smart-window-confirm-close-tabs",
          "Close button has correct l10n id"
        );
        const l10nArgs = JSON.parse(closeButton.getAttribute("data-l10n-args"));
        Assert.equal(l10nArgs.count, 2, "Close button shows count of 2");
        Assert.equal(
          closeButton.disabled,
          false,
          "Close button is enabled with selections"
        );
      });
    });

    it("is disabled without a count once nothing is selected", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const confirmation = content.document.getElementById(
          "test-confirmation-mixed"
        );
        const closeButton =
          confirmation.shadowRoot.querySelectorAll("moz-button")[2];

        confirmation.deselectAll();
        await confirmation.updateComplete;

        Assert.equal(
          closeButton.disabled,
          true,
          "Close button is disabled with no selections"
        );
        const l10nArgsAttr = closeButton.getAttribute("data-l10n-args");
        Assert.ok(
          !l10nArgsAttr || l10nArgsAttr === "",
          "Close button has no data-l10n-args when disabled"
        );
        Assert.equal(
          closeButton.getAttribute("data-l10n-id"),
          "smart-window-confirm-close-tab",
          "Close button shows 'Close' without count when disabled"
        );
      });
    });
  });

  it("updates its tabs when one is checked", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const confirmation = content.document.getElementById(
        "test-confirmation-mixed"
      );
      const websiteSelects =
        confirmation.shadowRoot.querySelectorAll("ai-website-select");
      Assert.equal(websiteSelects.length, 4, "Has 4 website select components");
      const secondSelect = websiteSelects[1];
      Assert.equal(
        secondSelect.checked,
        false,
        "Second tab initially unchecked"
      );
      const selectionChange = ContentTaskUtils.waitForEvent(
        confirmation,
        "ai-website-confirmation:selection-change",
        false,
        null,
        true
      );

      secondSelect.shadowRoot.querySelector("moz-checkbox").click();
      const event = await selectionChange;

      Assert.equal(secondSelect.checked, true, "Second tab is now checked");
      Assert.equal(
        event.detail.selectedTabs.length,
        3,
        "Event shows 3 selected tabs after checking one more"
      );
      Assert.equal(
        confirmation.tabs[1].checked,
        true,
        "Confirmation tabs array updated correctly"
      );
    });
  });

  it("fires a bubbling, composed close event from the X button", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const confirmation = content.document.getElementById(
        "test-confirmation-mixed"
      );
      const closeXButton = confirmation.shadowRoot.querySelector(
        "moz-button.close-button"
      );
      Assert.ok(closeXButton, "Close X button exists");
      const closeEvent = ContentTaskUtils.waitForEvent(
        confirmation,
        "ai-website-confirmation:close",
        false,
        null,
        true
      );

      closeXButton.click();
      const event = await closeEvent;

      Assert.ok(event, "Close event was dispatched");
      Assert.equal(
        event.type,
        "ai-website-confirmation:close",
        "Event has correct type"
      );
      Assert.ok(event.bubbles, "Close event bubbles");
      Assert.ok(event.composed, "Close event is composed");
    });
  });

  describe("programmatic methods", () => {
    it("checks every tab with selectAll", async () => {
      await SpecialPowers.spawn(browser, [PROGRAMMATIC_TABS], async tabs => {
        const confirmation = content.document.getElementById(
          "test-confirmation-empty"
        );
        confirmation.tabs = tabs;
        Assert.equal(confirmation.tabs.length, 2, "Tabs set programmatically");
        let eventFired = false;
        confirmation.addEventListener(
          "ai-website-confirmation:selection-change",
          () => {
            eventFired = true;
          },
          { once: true }
        );

        confirmation.selectAll();

        Assert.ok(eventFired, "Selection event fired after selectAll");
        Assert.ok(
          confirmation.tabs.every(t => t.checked),
          "All tabs checked after selectAll"
        );
        const selected = confirmation.getSelectedTabs();
        Assert.equal(
          selected.length,
          2,
          "getSelectedTabs returns all tabs when all selected"
        );
        Assert.equal(
          selected[0].linkedPanel,
          "prog-1",
          "First selected tab has correct ID"
        );
        Assert.equal(
          selected[1].linkedPanel,
          "prog-2",
          "Second selected tab has correct ID"
        );
      });
    });

    it("unchecks every tab with deselectAll", async () => {
      await SpecialPowers.spawn(browser, [PROGRAMMATIC_TABS], async tabs => {
        const confirmation = content.document.getElementById(
          "test-confirmation-empty"
        );
        confirmation.tabs = tabs;
        confirmation.selectAll();
        let eventFired = false;
        confirmation.addEventListener(
          "ai-website-confirmation:selection-change",
          () => {
            eventFired = true;
          },
          { once: true }
        );

        confirmation.deselectAll();

        Assert.ok(eventFired, "Selection event fired after deselectAll");
        Assert.ok(
          confirmation.tabs.every(t => !t.checked),
          "All tabs unchecked after deselectAll"
        );
        Assert.equal(
          confirmation.getSelectedTabs().length,
          0,
          "getSelectedTabs returns empty array when none selected"
        );
      });
    });
  });

  it("scrolls a long list between fade overlays", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const confirmation = content.document.getElementById(
        "test-confirmation-mixed"
      );
      const manyTabs = Array.from({ length: 20 }, (_, i) => ({
        linkedPanel: `scroll-tab-${i}`,
        title: `Scroll Test Tab ${i}`,
        iconSrc: "chrome://global/skin/icons/defaultFavicon.svg",
        url: `https://scroll${i}.example`,
        checked: i % 2 === 0,
      }));

      confirmation.tabs = manyTabs;
      await confirmation.updateComplete;

      const shadowRoot = confirmation.shadowRoot;
      const tabsList = shadowRoot.querySelector(".tabs-list");
      Assert.ok(tabsList, "Tabs list exists");
      Assert.ok(
        shadowRoot.querySelector(".fade-top"),
        "Top fade overlay exists"
      );
      Assert.ok(
        shadowRoot.querySelector(".fade-bottom"),
        "Bottom fade overlay exists"
      );
      Assert.equal(
        tabsList.style.overflowY ||
          content.getComputedStyle(tabsList).overflowY,
        "auto",
        "Tabs list has overflow-y: auto"
      );
      Assert.equal(
        shadowRoot.querySelectorAll("ai-website-select").length,
        20,
        "All 20 tabs are rendered"
      );
    });
  });
});
