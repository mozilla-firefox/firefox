/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the panel of `ai-grouped-chip-container`, which the chat bubble
 * shows for 3 or more context chips.
 *
 * The panel is tested with a component page rather than the chat bubble
 * because ai-chat-content autoscrolls when messages render, and panel-list
 * dismisses on any scroll outside it, which would race our assertions.
 * A static page keeps the panel reliably open.
 */

"use strict";

const GROUPED_CHIPS_PAGE =
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/smartbar/chips/test_grouped_chips_page.html";

let contentDoc;

add_setup(async function () {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    GROUPED_CHIPS_PAGE
  );
  registerCleanupFunction(() =>
    BrowserTestUtils.removeTab(tab, { skipSessionStore: true })
  );
  contentDoc = tab.linkedBrowser.contentDocument;
  await tab.linkedBrowser.contentWindow.customElements.whenDefined(
    "ai-grouped-chip-container"
  );
});

describe("Grouped chips panel", () => {
  let grouped;
  let trigger;
  let panel;
  let panelList;

  describe("with tabs", () => {
    beforeEach(async () => {
      ({ grouped, trigger, panel, panelList } = await addGroupedChips(CHIPS));
    });

    it("opens on the first click", async () => {
      Assert.ok(!panelList.hasAttribute("open"), "Panel should start closed");

      await clickTrigger(trigger, panelList, "shown");
      await grouped.updateComplete;

      Assert.ok(
        panelList.hasAttribute("open"),
        "Panel should open on the first click"
      );
      Assert.ok(
        grouped.shadowRoot.querySelector(
          ".grouped-chips[data-is-smartwindow-panel-open]"
        ),
        "Trigger should reflect the open state via its data attribute"
      );
    });

    it("closes on the second click", async () => {
      await clickTrigger(trigger, panelList, "shown");
      await grouped.updateComplete;

      await clickTrigger(trigger, panelList, "hidden");
      await grouped.updateComplete;

      Assert.ok(
        !panelList.hasAttribute("open"),
        "Panel should close on the second click"
      );
      Assert.ok(
        !grouped.shadowRoot.querySelector(
          ".grouped-chips[data-is-smartwindow-panel-open]"
        ),
        "Trigger should no longer reflect the open state"
      );
    });

    it("requests a picked chip's URL and closes", async () => {
      await clickTrigger(trigger, panelList, "shown");
      await grouped.updateComplete;
      const items = panel.shadowRoot.querySelectorAll("panel-item");
      Assert.equal(
        items.length,
        CHIPS.length,
        "Every chip should render a selectable panel-item"
      );
      const openLinkPromise = BrowserTestUtils.waitForEvent(
        contentDoc,
        "AIChatContent:OpenLink",
        false,
        null,
        true
      );
      const hiddenPromise = BrowserTestUtils.waitForEvent(
        panelList,
        "hidden",
        false,
        null,
        true
      );

      items[0].click();

      const openLinkEvent = await openLinkPromise;
      Assert.equal(
        openLinkEvent.detail.url,
        CHIPS[0].url,
        "Selecting a grouped chip should request its URL"
      );
      Assert.ok(
        openLinkEvent.detail.preferSwitchToTab,
        "Selecting a grouped chip should prefer switching to a matching tab"
      );
      await hiddenPromise;
      Assert.ok(
        !panelList.hasAttribute("open"),
        "Selecting an item should close the panel"
      );
    });
  });

  describe("with a tab group", () => {
    beforeEach(async () => {
      ({ grouped, trigger, panel, panelList } = await addGroupedChips([
        TRIP_PLANNING_GROUP,
        ...CHIPS.slice(0, 2),
      ]));
    });

    it("requests the tab group of a picked group row", async () => {
      await clickTrigger(trigger, panelList, "shown");
      await grouped.updateComplete;
      const openTabGroupPromise = BrowserTestUtils.waitForEvent(
        contentDoc,
        "AIChatContent:OpenTabGroup",
        false,
        null,
        true
      );

      panel.shadowRoot.querySelector("panel-item").click();

      const openTabGroupEvent = await openTabGroupPromise;
      Assert.equal(
        openTabGroupEvent.detail.groupId,
        TRIP_PLANNING_GROUP.groupId,
        "Selecting a tab group row should request its tab group"
      );
    });
  });
});

/**
 * Adds an `ai-grouped-chip-container` to the test page, removed after the
 * test. The chips are set
 * before it connects, so the first render shows the grouped chips rather than
 * the panel's empty state.
 *
 * @param {object[]} chips - The component's chips
 * @returns {Promise<{grouped: Element, trigger: Element, panel: Element, panelList: Element}>}
 */
async function addGroupedChips(chips) {
  const grouped = contentDoc.createElement("ai-grouped-chip-container");
  grouped.chips = chips;
  contentDoc.body.appendChild(grouped);
  await grouped.updateComplete;
  const trigger = grouped.shadowRoot.querySelector("#grouped-chips-trigger");
  const panelList = BrowserTestUtils.querySelectorDeep(
    grouped.shadowRoot,
    "panel-list"
  );
  onTestFinished(async () => {
    if (panelList.hasAttribute("open")) {
      await clickTrigger(trigger, panelList, "hidden");
    }
    grouped.remove();
  });
  return {
    grouped,
    trigger,
    panel: grouped.shadowRoot.querySelector("smartwindow-panel-list"),
    panelList,
  };
}

/**
 * Clicks the grouped chips trigger and waits for the panel to open or close.
 *
 * @param {Element} trigger
 * @param {Element} panelList
 * @param {"shown"|"hidden"} eventName - The panel event the click leads to
 */
async function clickTrigger(trigger, panelList, eventName) {
  const panelEvent = BrowserTestUtils.waitForEvent(
    panelList,
    eventName,
    false,
    null,
    true
  );
  trigger.click();
  await panelEvent;
}
