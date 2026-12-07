/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

add_setup(() =>
  SpecialPowers.pushPrefEnv({
    set: [["test.wait300msAfterTabSwitch", true]],
  })
);

async function assertContentActiveElement(browser, selector, message) {
  await SpecialPowers.spawn(browser, [selector, message], async (sel, msg) => {
    await ContentTaskUtils.waitForCondition(
      () =>
        content.document.activeElement === content.document.querySelector(sel),
      msg
    );
  });
}

add_task(async function test_WorkspacePanelActivationAndDrag() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.startup.page", 0],
      ["browser.engagement.ctrlTab.has-used", true],
      ["browser.ctrlTab.sortByRecentlyUsed", true],
      ["browser.tabs.remote.tabCacheSize", 2],
      ["sidebar.openTabsPanel.enabled", true],
      ["devtools.everOpened", false],
      ["devtools.toolbox.selectedTool", "webconsole"],
    ],
  });
  const win = await BrowserTestUtils.openNewBrowserWindow();
  const tabbrowser = win.gBrowser;
  try {
    const first = tabbrowser.selectedTab;
    const firstURL =
      "data:text/html,<!doctype html><title>First page</title><input>";
    const firstLoaded = BrowserTestUtils.browserLoaded(
      first.linkedBrowser,
      false,
      firstURL
    );
    BrowserTestUtils.startLoadingURIString(first.linkedBrowser, firstURL);
    await firstLoaded;
    const second = await BrowserTestUtils.openNewForegroundTab(
      tabbrowser,
      "data:text/html,<!doctype html><title>Second page</title><input>"
    );
    const browsers = [first.linkedBrowser, second.linkedBrowser];
    const panels = browsers.map(browser => tabbrowser.getPanel(browser));
    const deck = tabbrowser.tabpanels;
    const assertLive = async () => {
      await TestUtils.waitForCondition(
        () =>
          browsers.every(
            browser =>
              browser.docShellIsActive &&
              browser.renderLayers &&
              browser.hasLayers
          ),
        "Both workspace browsers are active and have layers"
      );
      const workspacePanels = deck.querySelectorAll(
        ":scope > [workspace-panel]"
      );
      Assert.equal(workspacePanels.length, 2, "Two panels are admitted");
      for (const [i, tab] of [first, second].entries()) {
        Assert.equal(
          tab.linkedBrowser,
          browsers[i],
          "The tab keeps its browser"
        );
        Assert.equal(
          workspacePanels[i],
          panels[i],
          "The panel keeps its deck position"
        );
      }
      const selectedPanels = deck.querySelectorAll(":scope > .deck-selected");
      Assert.equal(
        selectedPanels.length,
        1,
        "Exactly one panel is deck-selected"
      );
      Assert.equal(
        selectedPanels[0],
        tabbrowser.getPanel(tabbrowser.selectedBrowser),
        "The selected browser's panel is deck-selected"
      );
    };

    await assertLive();
    win.minimize();
    try {
      await TestUtils.waitForCondition(
        () =>
          win.document.hidden &&
          browsers.every(browser => !browser.docShellIsActive),
        "Minimizing hides the window and releases the workspace browsers"
      );
    } finally {
      win.restore();
      win.focus();
    }
    await TestUtils.waitForCondition(
      () => !win.document.hidden,
      "Restoring makes the workspace visible again"
    );
    await assertLive();

    const titleBar = panels[0].querySelector(".workspace-title");
    Assert.equal(
      titleBar.textContent,
      first.label,
      "The title mirrors the tab label"
    );
    await SpecialPowers.spawn(browsers[0], [], () => {
      content.document.title = "Renamed page";
    });
    await TestUtils.waitForCondition(
      () => titleBar.textContent == "Renamed page",
      "The title bar follows page title changes"
    );

    const [inputX, inputY] = await SpecialPowers.spawn(browsers[0], [], () => {
      const { left, top, width, height } = content.document
        .querySelector("input")
        .getBoundingClientRect();
      return [left + width / 2, top + height / 2];
    });
    const browserRect = browsers[0].getBoundingClientRect();
    const clickX = browserRect.left + inputX;
    const clickY = browserRect.top + inputY;
    Assert.equal(
      win.document.elementFromPoint(clickX, clickY),
      browsers[0],
      "The rear input is under an exposed part of the panel"
    );
    EventUtils.synthesizeMouseAtPoint(clickX, clickY, {}, win);
    await TestUtils.waitForCondition(
      () => tabbrowser.selectedTab == first,
      "Clicking the rear page selects its tab"
    );
    await assertContentActiveElement(
      browsers[0],
      "input",
      "The clicked input retains focus"
    );
    Assert.greater(
      Number(win.getComputedStyle(panels[0]).zIndex),
      Number(win.getComputedStyle(panels[1]).zIndex),
      "The clicked panel rises above the other panel"
    );

    await BrowserTestUtils.switchTab(tabbrowser, second);
    const titleRect = titleBar.getBoundingClientRect();
    const x = titleRect.left + 20;
    const y = titleRect.top + titleRect.height / 2;
    const pointerId = win.windowUtils.DEFAULT_MOUSE_POINTER_ID;
    EventUtils.synthesizeMouseAtPoint(x, y, { type: "mousedown" }, win);
    Assert.equal(
      tabbrowser.selectedTab,
      first,
      "Dragging the title selects its tab"
    );
    Assert.ok(
      titleBar.hasPointerCapture(pointerId),
      "The title bar captures the pointer"
    );
    EventUtils.synthesizeMouseAtPoint(
      x + 24,
      y + 40,
      { type: "mousemove" },
      win
    );
    EventUtils.synthesizeMouseAtPoint(x + 24, y + 40, { type: "mouseup" }, win);
    await TestUtils.waitForCondition(
      () => win.document.activeElement == browsers[0],
      "The page receives focus after title-bar activation"
    );
    Assert.ok(
      !titleBar.hasPointerCapture(pointerId),
      "Pointer-up releases capture"
    );
    Assert.greater(
      titleBar.getBoundingClientRect().left,
      titleRect.left,
      "The panel moves right"
    );
    Assert.greater(
      titleBar.getBoundingClientRect().top,
      titleRect.top,
      "The panel moves down"
    );

    let clearedLayers = 0;
    const onLayersCleared = event => {
      if (browsers.includes(event.originalTarget)) {
        clearedLayers++;
      }
    };
    win.addEventListener("MozLayerTreeCleared", onLayersCleared);
    for (const tab of [second, first, second, first]) {
      await BrowserTestUtils.switchTab(tabbrowser, tab);
      await assertLive();
    }
    win.removeEventListener("MozLayerTreeCleared", onLayersCleared);
    Assert.equal(clearedLayers, 0, "Switching leaves both layer trees intact");

    Assert.ok(
      tabbrowser._tabLayerCache.includes(second),
      "The rear tab is cached"
    );
    await BrowserTestUtils.reloadTab(second);
    Assert.ok(
      !tabbrowser._tabLayerCache.includes(second),
      "Reloading the rear tab evicts its cache entry"
    );
    await assertLive();

    for (const fullscreen of [true, false]) {
      const changed = BrowserTestUtils.waitForEvent(win, "fullscreen");
      EventUtils.synthesizeKey("KEY_F11", {}, win);
      await changed;
      Assert.equal(
        win.fullScreen,
        fullscreen,
        "F11 toggles browser fullscreen"
      );
      await assertLive();
    }

    Assert.ok(
      win.document.getElementById("TabsToolbar").collapsed,
      "The regular horizontal tab selector is hidden"
    );
    const opened = BrowserTestUtils.waitForEvent(
      tabbrowser.tabContainer,
      "TabOpen"
    );
    win.document.getElementById("workspace-new-tab-button").doCommand();
    const { target: third } = await opened;
    const thirdPanel = tabbrowser.getPanel(third.linkedBrowser);
    Assert.ok(
      thirdPanel.hasAttribute("workspace-panel"),
      "A new tab immediately gets a window"
    );
    const thirdURL =
      "data:text/html,<!doctype html><title>Third page</title>Third page";
    const thirdLoaded = BrowserTestUtils.browserLoaded(
      third.linkedBrowser,
      false,
      thirdURL
    );
    BrowserTestUtils.startLoadingURIString(third.linkedBrowser, thirdURL);
    await thirdLoaded;
    await TestUtils.waitForCondition(
      () => third.selected && third.linkedBrowser.hasLayers,
      "The new tab's page is visible"
    );
    Assert.ok(
      browsers.every(browser => browser.docShellIsActive),
      "The two other pages stay active"
    );
    Assert.ok(
      !win.SidebarController.sidebars.has("viewOpenTabsSidebar"),
      "The open-tabs sidebar is unavailable in the workspace"
    );
    await BrowserTestUtils.switchTab(tabbrowser, () => {
      EventUtils.synthesizeKey("KEY_Tab", { ctrlKey: true }, win);
    });
    Assert.notEqual(
      tabbrowser.selectedTab,
      third,
      "Ctrl+Tab switches panels directly"
    );

    const unloaded = tabbrowser.addTrustedTab("https://example.com/", {
      createLazyBrowser: true,
      lazyTabTitle: "Unloaded page",
    });
    const unloadedTitle = [...deck.querySelectorAll(".workspace-title")].find(
      title => title.textContent == unloaded.label
    );
    Assert.ok(
      unloadedTitle,
      "An unloaded tab has a window with its saved title"
    );
    Assert.ok(!unloaded.linkedPanel, "The tab stays unloaded until activation");
    const restored = BrowserTestUtils.waitForEvent(unloaded, "SSTabRestored");
    await BrowserTestUtils.switchTab(tabbrowser, () => unloadedTitle.click());
    await restored;
    Assert.ok(
      unloaded.linkedPanel,
      "Activating the title restores the browser"
    );
    Assert.equal(
      tabbrowser
        .getPanel(unloaded.linkedBrowser)
        .querySelector(".workspace-title"),
      unloadedTitle,
      "Restoring the browser retains the window title bar"
    );

    await BrowserTestUtils.switchTab(tabbrowser, third);
    const closed = BrowserTestUtils.waitForTabClosing(third);
    const closeButton = thirdPanel.querySelector(".workspace-close");
    await win.document.l10n.translateElements([closeButton]);
    Assert.ok(closeButton.ariaLabel, "The close button has a localized label");
    closeButton.click();
    await closed;
    Assert.ok(
      !thirdPanel.hasAttribute("workspace-panel"),
      "Closing the window removes it from the workspace"
    );
    if (tabbrowser.selectedTab != first) {
      await BrowserTestUtils.switchTab(tabbrowser, first);
    }
    const { require } = ChromeUtils.importESModule(
      "resource://devtools/shared/loader/Loader.sys.mjs"
    );
    const { gDevTools } = require("devtools/client/framework/devtools");
    const toolbox = await gDevTools.showToolboxForTab(first, {
      toolId: "webconsole",
      hostType: "bottom",
    });
    try {
      await SpecialPowers.spawn(browsers[1], [], async () => {
        const page = content.document.documentElement;
        for (const color of ["red", "blue", "green"]) {
          await new Promise(resolve => {
            content.requestAnimationFrame(() => {
              content.addEventListener("MozAfterPaint", resolve, {
                once: true,
              });
              page.style.backgroundColor = color;
            });
          });
        }
      });
      Assert.equal(
        tabbrowser.selectedTab,
        first,
        "The rear page repaints while the Toolbox is open"
      );
    } finally {
      await toolbox.destroy();
    }

    await SpecialPowers.pushPrefEnv({ set: [["sidebar.verticalTabs", true]] });
    try {
      await TestUtils.waitForCondition(
        () => tabbrowser.tabContainer.verticalMode
      );
      Assert.equal(
        win.document.getElementById("vertical-tabs").getBoundingClientRect()
          .width,
        0,
        "The vertical tab selector stays hidden in vertical mode"
      );
      Assert.ok(deck.hasAttribute("workspace"), "The workspace stays visible");
    } finally {
      await SpecialPowers.popPrefEnv();
    }
  } finally {
    await BrowserTestUtils.closeWindow(win);
    await SpecialPowers.popPrefEnv();
  }
});
