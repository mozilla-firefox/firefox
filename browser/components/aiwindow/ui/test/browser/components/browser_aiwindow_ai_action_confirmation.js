/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const CONFIRMATION_ID = "test-action-confirmation";

describe("ai-action-confirmation", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openComponentTestPage(
      "test_ai_action_confirmation_page.html",
      "ai-action-confirmation",
      "ai-action-confirmation-tab-row"
    );
    browser = tab.linkedBrowser;
  });

  afterEach(async () => {
    if (tab) {
      await BrowserTestUtils.removeTab(tab);
    }
    tab = null;
  });

  describe("label", () => {
    it("renders the localized summary", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 2 },
        items: makeTabs(2),
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-confirmation");
        const label = el.shadowRoot.querySelector(".action-confirmation-label");
        await content.document.l10n.translateFragment(label);
        Assert.equal(
          label.textContent.trim(),
          "Closed 2 tabs",
          "renders the localized summary"
        );
      });
    });

    it("sets the summary l10n id and args", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 3 },
        items: makeTabs(2),
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const label = content.document
          .getElementById("test-action-confirmation")
          .shadowRoot.querySelector(".action-confirmation-label");
        Assert.equal(
          label.getAttribute("data-l10n-id"),
          "smart-window-closed-tabs-label",
          "has the summary l10n id"
        );
        Assert.equal(
          label.getAttribute("data-l10n-args"),
          '{"count":3}',
          "has the summary l10n args"
        );
      });
    });
  });

  describe("toggle", () => {
    it("shows the list when the summary expands it", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 2 },
        items: makeTabs(2),
        isExpanded: false,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-confirmation");
        const shadow = el.shadowRoot;
        Assert.ok(
          !shadow.querySelector(".action-confirmation-items"),
          "list hidden when collapsed"
        );

        shadow.querySelector(".action-confirmation-summary").click();
        await el.updateComplete;

        Assert.ok(
          shadow.querySelector(".action-confirmation-items"),
          "list shown after expanding"
        );
        Assert.equal(el.isExpanded, true, "isExpanded true after expand");
      });
    });

    it("hides the list when the summary collapses it", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 2 },
        items: makeTabs(2),
        isExpanded: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-confirmation");
        const shadow = el.shadowRoot;

        shadow.querySelector(".action-confirmation-summary").click();
        await el.updateComplete;

        Assert.ok(
          !shadow.querySelector(".action-confirmation-items"),
          "list hidden after collapsing"
        );
        Assert.equal(el.isExpanded, false, "isExpanded false after collapse");
      });
    });

    it("fires action-confirmation-toggle with the new isExpanded value", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 2 },
        items: makeTabs(2),
        isExpanded: false,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-confirmation");
        const summary = el.shadowRoot.querySelector(
          ".action-confirmation-summary"
        );
        const events = [];
        el.addEventListener("action-confirmation-toggle", e =>
          events.push(e.detail.isExpanded)
        );

        summary.click();
        await el.updateComplete;
        summary.click();
        await el.updateComplete;

        Assert.deepEqual(
          events,
          [true, false],
          "toggle fires with the new isExpanded value"
        );
      });
    });

    it("doesn't expand without tabs", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 0 },
        items: [],
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-confirmation");
        const summary = el.shadowRoot.querySelector(
          ".action-confirmation-summary"
        );
        Assert.ok(summary.disabled, "header disabled with no tabs");

        summary.click();
        await el.updateComplete;

        Assert.equal(el.isExpanded, false, "does not expand with no tabs");
      });
    });
  });

  describe("tab rows", () => {
    let tabs;

    beforeEach(async () => {
      tabs = makeTabs(2);
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: tabs.length },
        items: tabs,
        isExpanded: true,
      });
    });

    it("renders one row per tab when expanded", async () => {
      await SpecialPowers.spawn(browser, [tabs], async expectedTabs => {
        const shadow = content.document.getElementById(
          "test-action-confirmation"
        ).shadowRoot;
        const rows = shadow.querySelectorAll("ai-action-confirmation-tab-row");
        Assert.equal(
          rows.length,
          expectedTabs.length,
          "one row per affected tab"
        );
        Assert.equal(
          rows[0].shadowRoot.querySelector(".tab-row-label").textContent,
          expectedTabs[0].title,
          "first row shows the tab title"
        );
      });
    });

    it("switches to an open tab on a plain row click", async () => {
      await SpecialPowers.spawn(browser, [tabs], async expectedTabs => {
        const el = content.document.getElementById("test-action-confirmation");
        const row = el.shadowRoot
          .querySelector("ai-action-confirmation-tab-row")
          .shadowRoot.querySelector(".tab-row");
        const events = [];
        el.addEventListener("AIChatContent:OpenLink", e =>
          events.push(e.detail)
        );

        row.click();
        await el.updateComplete;

        Assert.equal(events.length, 1, "the click requests a link open");
        Assert.equal(
          events[0].url,
          expectedTabs[0].url,
          "requests the row url"
        );
        Assert.ok(
          events[0].preferSwitchToTab,
          "a plain click switches to an already open tab"
        );
      });
    });

    it("opens a new tab on a modified row click", async () => {
      await SpecialPowers.spawn(browser, [tabs], async expectedTabs => {
        const el = content.document.getElementById("test-action-confirmation");
        const row = el.shadowRoot
          .querySelector("ai-action-confirmation-tab-row")
          .shadowRoot.querySelector(".tab-row");
        const events = [];
        el.addEventListener("AIChatContent:OpenLink", e =>
          events.push(e.detail)
        );

        row.dispatchEvent(
          new content.PointerEvent("click", {
            bubbles: true,
            cancelable: true,
            ctrlKey: true,
          })
        );
        await el.updateComplete;

        Assert.equal(events.length, 1, "the click requests a link open");
        Assert.equal(
          events[0].url,
          expectedTabs[0].url,
          "requests the row url"
        );
        Assert.ok(
          !events[0].preferSwitchToTab,
          "a modified click opens a new tab instead"
        );
      });
    });
  });

  describe("undo", () => {
    it("is hidden when canUndo is false", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 2 },
        items: makeTabs(2),
        canUndo: false,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow = content.document.getElementById(
          "test-action-confirmation"
        ).shadowRoot;
        Assert.ok(
          !shadow.querySelector(".action-confirmation-undo"),
          "undo hidden when canUndo is false"
        );
      });
    });

    it("is shown when canUndo is true and fires the undo event", async () => {
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 2 },
        items: makeTabs(2),
        canUndo: false,
      });
      await setComponentProps(browser, CONFIRMATION_ID, { canUndo: true });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-confirmation");
        const undo = el.shadowRoot.querySelector(".action-confirmation-undo");
        Assert.ok(undo, "undo shown when canUndo is true");
        let undoFired = false;
        el.addEventListener("action-confirmation-undo", () => {
          undoFired = true;
        });

        undo.click();
        await el.updateComplete;

        Assert.ok(undoFired, "undo fires the undo event");
      });
    });
  });

  describe("overflow", () => {
    beforeEach(async () => {
      const manyTabs = makeTabs(20);
      await setComponentProps(browser, CONFIRMATION_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: manyTabs.length },
        items: manyTabs,
        isExpanded: true,
      });
    });

    it("marks a list taller than its box", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const list = content.document
          .getElementById("test-action-confirmation")
          .shadowRoot.querySelector(".action-confirmation-items");
        const scroller = list.parentElement;

        list.style.maxHeight = "10px";
        await ContentTaskUtils.waitForMutationCondition(
          scroller,
          { attributes: true, attributeFilter: ["data-overflowing"] },
          () => scroller.hasAttribute("data-overflowing")
        );

        Assert.ok(
          scroller.hasAttribute("data-overflowing"),
          "overflowing when taller than its box"
        );
      });
    });

    it("clears the mark once the list fits", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const list = content.document
          .getElementById("test-action-confirmation")
          .shadowRoot.querySelector(".action-confirmation-items");
        const scroller = list.parentElement;
        const waitForOverflow = expected =>
          ContentTaskUtils.waitForMutationCondition(
            scroller,
            { attributes: true, attributeFilter: ["data-overflowing"] },
            () => scroller.hasAttribute("data-overflowing") === expected
          );
        list.style.maxHeight = "10px";
        await waitForOverflow(true);

        list.style.maxHeight = "none";
        await waitForOverflow(false);

        Assert.ok(
          !scroller.hasAttribute("data-overflowing"),
          "not overflowing when it fits"
        );
      });
    });
  });
});

/**
 * Builds tab items for the confirmation's list.
 *
 * @param {number} tabCount
 * @returns {Array<{url: string, title: string, iconSrc: string}>}
 */
function makeTabs(tabCount) {
  return Array.from({ length: tabCount }, (_, index) => ({
    url: `https://example.com/${index + 1}`,
    title: `Example tab ${index + 1}`,
    iconSrc: "",
  }));
}
