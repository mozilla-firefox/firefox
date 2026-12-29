/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedGroupingWindow();
});

describe("Auto Tab Grouping toolbar button", () => {
  useMockEngine();

  beforeEach(async () => {
    await resetGroupingWindow(win);
    setupAutoTabGroupingTest();
  });

  useTelemetry();

  afterEach(async () => {
    await closePanelIfOpen(win);
  });

  describe("viewing existing tab groups", () => {
    it("closes the list when the window is left behind", async () => {
      const panel = await openPanelWithSuggestions(win);
      const row = await showViewTabGroupsRow(panel);

      const shown = promiseGroupingFlyoutShown(panel);
      row.click();
      const flyout = await shown;

      win.dispatchEvent(new win.Event("deactivate"));
      await waitForChange(
        win.document.getElementById("mainPopupSet"),
        () => !win.document.getElementById("smartwindow-group-tabs-panel"),
        "Switching away from the window closes the panel"
      );
      Assert.ok(!flyout.isConnected, "The list goes with the panel");
    });

    it("stays open and up to date when a group is deleted from the list", async () => {
      const panel = await openPanelWithSuggestions(win);

      panel.querySelector(".swgt-create-all").click();
      const row = await waitForChange(
        panel,
        () => panel.querySelector(".swgt-view-tab-groups"),
        "The row appears once the created groups exist"
      );
      const shown = promiseGroupingFlyoutShown(panel);
      const focused = promiseGroupingFlyoutFocus(panel, ".tab-group-row");
      row.click();
      const flyout = await shown;
      const groupRows = [...flyout.querySelectorAll(".tab-group-row")];
      Assert.equal(groupRows.length, 2, "The list is open on both groups");
      await focused;
      const group = win.gBrowser.getTabGroupById(
        groupRows[0].dataset.tabGroupId
      );

      const contextMenu = win.document.getElementById(
        "open-tab-group-context-menu"
      );
      // A trusted contextmenu must be a PointerEvent (MouseEvent.cpp asserts
      // on it in debug builds).
      const contextMenuShown = BrowserTestUtils.waitForEvent(
        contextMenu,
        "popupshown"
      );
      groupRows[0].dispatchEvent(
        new win.PointerEvent("contextmenu", { bubbles: true, cancelable: true })
      );
      await contextMenuShown;
      contextMenu.dispatchEvent(
        new win.MouseEvent("mousedown", {
          bubbles: true,
        })
      );
      Assert.ok(
        win.document.getElementById("smartwindow-group-tabs-panel"),
        "Clicking in the menu the row raised is not a click outside the panel"
      );
      contextMenu.dispatchEvent(
        new win.MouseEvent("mouseup", { bubbles: true })
      );

      const removed = BrowserTestUtils.waitForEvent(group, "TabGroupRemoved");
      const remainingGroupId = groupRows[1].dataset.tabGroupId;
      const refocused = promiseGroupingFlyoutFocus(
        panel,
        ".tab-group-row[data-tab-group-id='" + remainingGroupId + "']"
      );
      contextMenu.activateItem(
        win.document.getElementById("open-tab-group-context-menu_delete")
      );
      await removed;
      Assert.ok(
        !win.gBrowser.getTabGroupById(group.id),
        "The group is deleted"
      );

      Assert.ok(
        win.document.getElementById("smartwindow-group-tabs-panel"),
        "Deleting a group leaves the panel open"
      );
      await waitForChange(
        flyout,
        () => flyout.querySelectorAll(".tab-group-row").length === 1,
        "The list updates without the group that is gone"
      );
      Assert.equal(flyout.state, "open", "The list stays open");
      await waitForChange(
        panel,
        () => panel.querySelectorAll(".swgt-recent-row").length === 1,
        "'Just created' drops it too"
      );
      const { target: remainingRow } = await refocused;
      Assert.equal(
        win.document.activeElement,
        remainingRow,
        "Focus lands back on the list the deleted row was in"
      );
    });

    it("leaves focus alone when the deletion did not take it", async () => {
      const panel = await openPanelWithSuggestions(win);

      panel.querySelector(".swgt-create-all").click();
      const row = await waitForChange(
        panel,
        () => panel.querySelector(".swgt-view-tab-groups"),
        "The row appears once the created groups exist"
      );
      const shown = promiseGroupingFlyoutShown(panel);
      const focused = promiseGroupingFlyoutFocus(panel, ".tab-group-row");
      row.click();
      const flyout = await shown;
      const groupRows = [...flyout.querySelectorAll(".tab-group-row")];
      Assert.equal(groupRows.length, 2, "The list is open on both groups");
      await focused;
      // Deleting a group closes its tabs, and closing the selected tab moves
      // focus on its own; take the group that leaves the selection alone.
      const group = groupRows
        .map(r => win.gBrowser.getTabGroupById(r.dataset.tabGroupId))
        .find(g => !g.tabs.includes(win.gBrowser.selectedTab));

      // The user is on a row of the main panel when the group goes away on
      // its own, with no context menu in between to drop their focus.
      row.focus();
      Assert.equal(win.document.activeElement, row, "The panel row has focus");

      win.gBrowser.removeTabGroup(group);
      await waitForChange(
        flyout,
        () => flyout.querySelectorAll(".tab-group-row").length === 1,
        "The list refreshes to the remaining group"
      );
      Assert.equal(flyout.state, "open", "The list stays open");
      Assert.equal(
        win.document.activeElement,
        row,
        "Focus stays on the row the user was on"
      );
    });

    it("stops watching for group changes when the window closes", async () => {
      const observers = () =>
        [
          ...Services.obs.enumerateObservers(
            "browser-tabgroup-removed-from-dom"
          ),
        ].length;

      const ownWin = await openWindowWithWebTabs();
      const beforePanel = observers();
      await openPanelWithSuggestions(ownWin);
      Assert.equal(
        observers(),
        beforePanel + 1,
        "The open panel watches for group changes"
      );

      await BrowserTestUtils.closeWindow(ownWin);
      Assert.equal(
        observers(),
        beforePanel,
        "Closing the window with the panel open stops the watching"
      );
    });
  });
});
