/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const ICON = "chrome://branding/content/icon16.png";

describe("smartwindow-panel-list", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openComponentTestPage(
      "test_smartwindow_panel_list_page.html",
      "smartwindow-panel-list"
    );
    browser = tab.linkedBrowser;
  });

  afterEach(() => {
    if (tab) {
      BrowserTestUtils.removeTab(tab);
    }
    tab = null;
  });

  describe("rendering", () => {
    it("renders no items without groups", async () => {
      await setPanelProps(browser, { groups: [], alwaysOpen: true });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow = content.document.getElementById("test-panel").shadowRoot;
        Assert.ok(
          shadow.querySelector("panel-list"),
          "Panel list should exist"
        );
        Assert.equal(
          shadow.querySelectorAll("panel-item:not(.panel-section-header)")
            .length,
          0,
          "Should have no items in empty state"
        );
      });
    });

    it("renders the items of a single group in order", async () => {
      await setPanelProps(browser, {
        groups: [
          {
            items: [
              { id: "current-tab", label: "Smart window chat", icon: ICON },
              { id: "closed1", label: "MDN Web Docs", icon: ICON },
            ],
          },
        ],
        alwaysOpen: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const items = Array.from(
          content.document
            .getElementById("test-panel")
            .shadowRoot.querySelectorAll(
              "panel-item:not(.panel-section-header)"
            )
        );
        Assert.equal(items.length, 2, "Should have 2 items");
        Assert.equal(
          items[0].itemId,
          "current-tab",
          "First item ID should match"
        );
        Assert.equal(items[1].itemId, "closed1", "Second item ID should match");
      });
    });

    it("renders the items of every group", async () => {
      await setPanelProps(browser, {
        groups: [
          {
            items: [
              { id: "tab1", label: "Mozilla Firefox", icon: ICON },
              { id: "tab2", label: "GitHub", icon: ICON },
            ],
          },
          { items: [{ id: "closed1", label: "MDN Web Docs", icon: ICON }] },
        ],
        alwaysOpen: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        Assert.equal(
          content.document
            .getElementById("test-panel")
            .shadowRoot.querySelectorAll(
              "panel-item:not(.panel-section-header)"
            ).length,
          3,
          "Should have 3 items total"
        );
      });
    });

    it("renders tab group rows with an icon showing the group's initial and color", async () => {
      await setPanelProps(browser, {
        groups: [
          {
            headerL10nId: "smartbar-mentions-list-tab-groups-label",
            items: [
              {
                id: "group-1",
                type: "tabGroup",
                label: "Trip planning",
                color: "blue",
              },
              {
                id: "group-2",
                type: "tabGroup",
                label: "work docs",
                color: "red",
              },
            ],
          },
          {
            headerL10nId: "smartbar-mentions-list-recent-tabs-label",
            items: [{ id: "tab1", label: "Mozilla", icon: ICON }],
          },
        ],
        alwaysOpen: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow = content.document.getElementById("test-panel").shadowRoot;
        const groupRows = Array.from(
          shadow.querySelectorAll(".panel-tab-group-item")
        );
        Assert.equal(groupRows.length, 2, "Both tab group rows render");
        const [first] = groupRows;
        const icon = first.querySelector(".panel-tab-group-icon");
        Assert.ok(icon, "Group row has a colored tab group icon");
        Assert.equal(
          icon.shadowRoot.textContent.trim(),
          "T",
          "The icon shows the group label's initial"
        );
        Assert.equal(
          icon.getAttribute("color"),
          "blue",
          "The icon takes the group color, which it maps to the palette itself"
        );
        Assert.equal(
          first.querySelector(".panel-tab-group-label").textContent.trim(),
          "Trip planning",
          "Group label renders"
        );
        Assert.equal(
          shadow.querySelectorAll("panel-item:not(.panel-section-header)")
            .length,
          3,
          "Both groups and the tab render a selectable panel-item"
        );
      });
    });

    it("sets the icon attribute only on items with an icon", async () => {
      await setPanelProps(browser, {
        groups: [
          {
            items: [
              { id: "tab-with-icon", label: "Tab with icon", icon: ICON },
              { id: "tab-without-icon", label: "Tab without icon" },
            ],
          },
        ],
        alwaysOpen: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const items = Array.from(
          content.document
            .getElementById("test-panel")
            .shadowRoot.querySelectorAll(
              "panel-item:not(.panel-section-header)"
            )
        );
        Assert.equal(
          items[0].hasAttribute("icon"),
          true,
          "First item should have icon attribute"
        );
        Assert.equal(
          items[1].hasAttribute("icon"),
          false,
          "Second item should not have icon attribute"
        );
      });
    });
  });

  describe("selecting an item", () => {
    it("dispatches item-selected with the clicked tab's ID and label", async () => {
      await setPanelProps(browser, {
        groups: [
          { items: [{ id: "test-tab", label: "Test Tab", icon: ICON }] },
        ],
        alwaysOpen: true,
      });

      const detail = await clickFirstItem(browser, "panel-item");

      Assert.equal(detail.id, "test-tab", "Selected item ID should match");
      Assert.equal(
        detail.label,
        "Test Tab",
        "Selected item label should match"
      );
    });

    it("reports a tab group row's mention ID, type, label and color", async () => {
      await setPanelProps(browser, {
        groups: [
          {
            headerL10nId: "smartbar-mentions-list-tab-groups-label",
            items: [
              {
                id: "group:group-1",
                type: "tabGroup",
                label: "Trip planning",
                color: "blue",
              },
            ],
          },
        ],
        alwaysOpen: true,
      });

      const detail = await clickFirstItem(
        browser,
        ".panel-tab-group-item panel-item"
      );

      Assert.deepEqual(
        detail,
        {
          id: "group:group-1",
          type: "tabGroup",
          label: "Trip planning",
          color: "blue",
        },
        "Selecting a tab group row reports its mention ID, type, label and color"
      );
    });
  });

  it("forwards keydown on the panel list as panel-keydown", async () => {
    await setPanelProps(browser, {
      groups: [{ items: [{ id: "test-tab", label: "Test Tab" }] }],
      alwaysOpen: true,
    });

    await SpecialPowers.spawn(browser, [], async () => {
      const panel = content.document.getElementById("test-panel");
      const keydown = new Promise(resolve =>
        panel.addEventListener("panel-keydown", e => resolve(e.detail), {
          once: true,
        })
      );

      panel.shadowRoot
        .querySelector("panel-list")
        .dispatchEvent(
          new content.KeyboardEvent("keydown", { key: "ArrowDown" })
        );
      const detail = await keydown;

      Assert.ok(
        detail.originalEvent,
        "panel-keydown should include original event"
      );
      Assert.equal(
        detail.originalEvent.key,
        "ArrowDown",
        "Original event key should match"
      );
    });
  });

  describe("in sidebar mode", () => {
    it("keeps the panel inside the viewport", async () => {
      await setPanelProps(browser, {
        groups: [{ items: [{ id: "tab1", label: "Tab 1" }] }],
        sidebarMode: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const panelEl = content.document.getElementById("test-panel");
        const panelList = panelEl.shadowRoot.querySelector("panel-list");
        // #clampToViewport() is registered in firstUpdated() and fires first,
        // so by the time this resolves the position has already been corrected.
        const shown = new Promise(resolve =>
          panelList.addEventListener("shown", resolve, { once: true })
        );

        await panelEl.show();
        await shown;

        // getBoundingClientRect() forces a synchronous layout flush, reflecting
        // the corrected style.left / style.top / maxWidth set by #clampToViewport().
        const rect = panelList.getBoundingClientRect();
        Assert.greaterOrEqual(rect.left, 0, "Panel left edge within viewport");
        Assert.greaterOrEqual(rect.top, 0, "Panel top edge within viewport");
        Assert.lessOrEqual(
          rect.right,
          content.innerWidth,
          "Panel right edge within viewport"
        );
        Assert.lessOrEqual(
          rect.bottom,
          content.innerHeight,
          "Panel bottom edge within viewport"
        );
      });
    });

    it("repositions when the groups shrink", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const panelEl = content.document.getElementById("test-panel");
        const panelList = panelEl.shadowRoot.querySelector("panel-list");
        // Position near the bottom so setAlign() picks valign=top (panel opens
        // above anchor). This is the condition where repositioning is necessary.
        panelEl.style.position = "fixed";
        panelEl.style.bottom = "10px";
        panelEl.style.left = "10px";
        panelEl.sidebarMode = true;
        panelEl.anchor = panelEl;
        panelEl.groups = [
          {
            items: [
              { id: "tab1", label: "Tab 1" },
              { id: "tab2", label: "Tab 2" },
              { id: "tab3", label: "Tab 3" },
              { id: "tab4", label: "Tab 4" },
            ],
          },
        ];
        await panelEl.updateComplete;
        const shown = new Promise(resolve =>
          panelList.addEventListener("shown", resolve, { once: true })
        );
        await panelEl.show();
        await shown;
        const topBefore = parseFloat(panelList.style.top);

        panelEl.groups = [{ items: [{ id: "tab1", label: "Tab 1" }] }];
        await panelEl.updateComplete;

        await ContentTaskUtils.waitForCondition(
          () => parseFloat(panelList.style.top) !== topBefore,
          "Wait for the panel to move"
        );
        Assert.notEqual(
          parseFloat(panelList.style.top),
          topBefore,
          "Panel should reposition when groups shrink in sidebar mode"
        );
      });
    });
  });

  // The persistent highlight only renders in command mode.
  describe("in command mode", () => {
    beforeEach(async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const panel = content.document.getElementById("test-panel");
        panel.setAttribute("data-triggered-by", "inline-command");
        panel.groups = [
          {
            items: [
              { id: "a", label: "A" },
              { id: "b", label: "B" },
              { id: "c", label: "C" },
            ],
          },
        ];
        await panel.updateComplete;
      });
    });

    it("selects the first item by default", async () => {
      const { selectedItemId, selectedItem } = await getSelection(browser);

      Assert.equal(selectedItemId, "a", "First item selected by default");
      Assert.equal(selectedItem, "a", "getSelectedItem is the first");
    });

    it("moves the selection to the next item", async () => {
      await moveSelection(browser, [1]);

      const { selectedItemId } = await getSelection(browser);
      Assert.equal(selectedItemId, "b", "Moves to the second item");
    });

    it("wraps the selection to the first item past the end", async () => {
      await moveSelection(browser, [1, 1, 1]);

      const { selectedItemId } = await getSelection(browser);
      Assert.equal(selectedItemId, "a", "Wraps to the first past the end");
    });

    it("wraps the selection to the last item from the first and highlights it", async () => {
      await moveSelection(browser, [-1]);

      const { selectedItemId, highlightedItemId } = await getSelection(browser);
      Assert.equal(selectedItemId, "c", "Wraps to the last from the first");
      Assert.ok(
        highlightedItemId,
        "The active item carries the selected class"
      );
      Assert.equal(
        highlightedItemId,
        "c",
        "Selected class is on the active item"
      );
    });

    it("resets the selection to the first item when the items change", async () => {
      await moveSelection(browser, [1]);

      await SpecialPowers.spawn(browser, [], async () => {
        const panel = content.document.getElementById("test-panel");
        panel.groups = [
          {
            items: [
              { id: "x", label: "X" },
              { id: "y", label: "Y" },
            ],
          },
        ];
        await panel.updateComplete;
      });

      const { selectedItemId } = await getSelection(browser);
      Assert.equal(
        selectedItemId,
        "x",
        "Selection resets to the first item when the item set changes"
      );
    });
  });
});

/**
 * Sets properties on the test page's panel and waits for it to render them.
 *
 * @param {MozBrowser} browser
 * @param {object} props
 */
async function setPanelProps(browser, props) {
  await SpecialPowers.spawn(browser, [props], async properties => {
    const panel = content.document.getElementById("test-panel");
    Object.assign(panel, properties);
    await panel.updateComplete;
  });
}

/**
 * Clicks the first panel item matching a selector.
 *
 * @param {MozBrowser} browser
 * @param {string} selector - Selects panel-item elements in the panel.
 * @returns {Promise<object>} The item-selected event's ID, type, label and
 *   color.
 */
function clickFirstItem(browser, selector) {
  return SpecialPowers.spawn(browser, [selector], async itemSelector => {
    const panel = content.document.getElementById("test-panel");
    const selected = new Promise(resolve =>
      panel.addEventListener("item-selected", e => resolve(e.detail), {
        once: true,
      })
    );
    panel.shadowRoot
      .querySelector(`${itemSelector}:not(.panel-section-header)`)
      .click();
    const { id, type, label, color } = await selected;
    return { id, type, label, color };
  });
}

/**
 * Moves the panel's selection by each step in turn.
 *
 * @param {MozBrowser} browser
 * @param {number[]} steps - Offsets passed to moveSelection.
 */
async function moveSelection(browser, steps) {
  await SpecialPowers.spawn(browser, [steps], async offsets => {
    const panel = content.document.getElementById("test-panel");
    for (const offset of offsets) {
      panel.moveSelection(offset);
    }
    await panel.updateComplete;
  });
}

/**
 * @param {MozBrowser} browser
 * @returns {Promise<{selectedItemId: string, selectedItem: string, highlightedItemId: ?string}>}
 *   The panel's selected item ID, the ID getSelectedItem returns, and the ID
 *   of the item carrying the selected class.
 */
function getSelection(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    const panel = content.document.getElementById("test-panel");
    return {
      selectedItemId: panel.selectedItemId,
      selectedItem: panel.getSelectedItem().id,
      highlightedItemId:
        panel.shadowRoot.querySelector("panel-item.selected")?.itemId ?? null,
    };
  });
}
