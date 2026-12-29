/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { require: devtoolsRequire } = ChromeUtils.importESModule(
  "resource://devtools/shared/loader/Loader.sys.mjs"
);
const { gDevTools } = devtoolsRequire(
  "resource://devtools/client/framework/devtools.js"
);

useFilePrefs([["browser.smartwindow.sidebar.openByDefault", true]]);

add_setup(async function () {
  // Closing the sidebar and opening the devtools toolbox set prefs at runtime.
  registerCleanupFunction(() => {
    for (const pref of [
      "browser.smartwindow.sidebar.emptyCloseCount",
      "devtools.everOpened",
      "devtools.toolsidebar-width.inspector",
      "devtools.toolsidebar-height.inspector",
      "devtools.toolsidebar-width.inspector.splitsidebar",
    ]) {
      Services.prefs.clearUserPref(pref);
    }
  });
});

// The window's sidebar width and docked toolbox can't be reset reliably, so
// these tests use a window each.
describe("Smart Window sidebar splitter", () => {
  const splitter = useAIWindowPerTest();
  let splitterWin;

  beforeEach(async () => {
    ({ win: splitterWin } = await splitter.openSidebar("https://example.com/"));
    await waitForSidebarOpen(splitterWin);
  });

  // Attempting to overdrag the sidebar does not extend into the content area.
  it("clamps at the sidebar's max width", async () => {
    const { box } = AIWindowUI._getSidebarElements(splitterWin);
    const sidebarMaxWidth = parseInt(
      splitterWin.getComputedStyle(box).maxWidth
    );

    overdragSplitter(splitterWin);

    Assert.equal(
      box.getBoundingClientRect().width,
      sidebarMaxWidth,
      "The sidebar can’t be dragged past its max width."
    );
  });

  describe("with a side-docked devtools toolbox", () => {
    let toolbox;

    beforeEach(async () => {
      toolbox = await gDevTools.showToolboxForTab(
        splitterWin.gBrowser.selectedTab,
        { hostType: "right" }
      );
    });

    afterEach(async () => {
      await toolbox?.destroy();
      toolbox = null;
    });

    it("doesn't drag over the toolbox", async () => {
      const toolboxWidth = toolbox.win.innerWidth;
      const browserStack = splitterWin.gBrowser
        .getPanel()
        .querySelector(".browserStack");
      const contentAreaMin = parseInt(
        splitterWin.getComputedStyle(browserStack).minWidth
      );

      overdragSplitter(splitterWin);

      Assert.equal(
        browserStack.getBoundingClientRect().width,
        contentAreaMin,
        "The page content keeps its minimum width."
      );
      Assert.equal(
        Math.abs(toolbox.win.innerWidth - toolboxWidth),
        0,
        "The devtools toolbox is not covered by the sidebar."
      );
    });
  });
});

/**
 * Drags the sidebar splitter 1px further than the window is wide.
 *
 * @param {ChromeWindow} chromeWin
 */
function overdragSplitter(chromeWin) {
  const { splitter } = AIWindowUI._getSidebarElements(chromeWin);
  const maxDragDistance = -1 * chromeWin.innerWidth;
  AccessibilityUtils.setEnv({ mustHaveAccessibleRule: false });
  EventUtils.synthesizeMouseAtCenter(
    splitter,
    { type: "mousedown" },
    chromeWin
  );
  EventUtils.synthesizeMouse(
    splitter,
    maxDragDistance - 1,
    0,
    { type: "mousemove" },
    chromeWin
  );
  EventUtils.synthesizeMouse(splitter, 0, 0, { type: "mouseup" }, chromeWin);
  AccessibilityUtils.resetEnv();
}
