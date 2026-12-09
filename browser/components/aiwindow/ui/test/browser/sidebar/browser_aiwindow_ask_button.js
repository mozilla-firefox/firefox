/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);
// AI chat content loads Fluent strings asynchronously, which may not complete
// before the test finishes. This is expected and doesn't affect test behavior.
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Missing message.*smartwindow-messages-document-title/
);

const EXAMPLE_URL = "https://example.com/";

let win;

add_setup(async function setup() {
  win = await openSidebarTestWindow();
});

describe("Smart Window Ask button", () => {
  let mockEngine;
  let askButton;
  let sidebar;

  beforeEach(() => {
    mockEngine = new MockEngineManager();
    askButton = win.document.getElementById("smartwindow-ask-button-inner");
    sidebar = win.document.getElementById("ai-window-box");
  });

  afterEach(async () => {
    await mockEngine.cleanupMocks();
  });

  describe("on a new Smart Window tab", () => {
    it("is hidden in the immersive view", async () => {
      await openOnlyAIWindowTab(win);

      await assertHiddenInImmersiveView(win);
    });
  });

  describe("on a web page", () => {
    let browser;

    beforeEach(async () => {
      await openOnlyAIWindowTab(win);
      browser = win.gBrowser.selectedBrowser;
      await promiseNavigateAndLoad(browser, EXAMPLE_URL);
      // Navigation away from aiWindow.html may auto-open the sidebar via
      // AIWindowTabStatesManager, wait for it to settle.
      await TestUtils.waitForCondition(
        () => AIWindowUI.isSidebarOpen(win),
        "Wait for sidebar to auto-open after navigation"
      );
    });

    it("is shown", () => {
      Assert.equal(
        browser.currentURI.spec,
        EXAMPLE_URL,
        "Example url tab should be open"
      );
      Assert.ok(askButton, "Ask button exists in the toolbar");
      Assert.ok(
        BrowserTestUtils.isVisible(askButton),
        "Ask button is initially visible for AI Window"
      );
    });

    it("is unchecked once the sidebar's close button closes it", async () => {
      Assert.ok(!sidebar.collapsed, "Sidebar is open");
      const aiWindow = await waitForSidebarAIWindow(win);
      await TestUtils.waitForCondition(
        () => aiWindow.shadowRoot,
        "Wait for ai-window shadow root to be ready"
      );
      const closeButton = aiWindow.shadowRoot.querySelector(
        ".close-sidebar-button"
      );
      Assert.ok(closeButton, "Close button exists in the sidebar header");

      closeButton.click();
      await waitForSidebarClosed(win);

      Assert.ok(
        sidebar.collapsed,
        "Sidebar is closed after clicking close button"
      );
      Assert.ok(
        !askButton.hasAttribute("checked"),
        "Ask button is unchecked after sidebar close"
      );
      Assert.equal(
        askButton.getAttribute("aria-expanded"),
        "false",
        "Ask button has aria-expanded=false after sidebar close"
      );
    });

    describe("with the sidebar closed", () => {
      beforeEach(async () => {
        AIWindowUI.closeSidebar(win);
        await TestUtils.waitForCondition(
          () => !AIWindowUI.isSidebarOpen(win),
          "Wait for sidebar to close"
        );
        // The window switcher feature callout gets in front of the Ask
        // button if it exists, so close it before clicking the button.
        const switcherFeatureCallout = win.document.querySelector(
          "#feature-callout .SMARTWINDOW_SWITCHER_BUTTON_CALLOUT"
        );
        if (switcherFeatureCallout) {
          const closeBtn =
            switcherFeatureCallout.querySelector(".dismiss-button");
          EventUtils.synthesizeMouseAtCenter(closeBtn, {}, win);
        }
      });

      it("opens and closes the sidebar on click", async () => {
        EventUtils.synthesizeMouseAtCenter(askButton, {}, win);
        await waitForAriaExpanded(askButton, "true");

        Assert.equal(
          askButton.getAttribute("aria-expanded"),
          "true",
          "Ask button has aria-expanded=true after click"
        );
        Assert.ok(!sidebar.collapsed, "AI Sidebar exists and is not hidden");

        EventUtils.synthesizeMouseAtCenter(askButton, {}, win);
        await waitForAriaExpanded(askButton, "false");

        Assert.equal(
          askButton.getAttribute("aria-expanded"),
          "false",
          "Ask button has aria-expanded=false after second click"
        );
        await waitForSidebarClosed(win);
        Assert.ok(sidebar.collapsed, "AI Sidebar is hidden after second click");
      });

      describe("from the keyboard", () => {
        beforeEach(() => {
          askButton.setAttribute("tabindex", "-1");
        });

        afterEach(() => {
          askButton.removeAttribute("tabindex");
        });

        it("opens and closes the sidebar on Enter", async () => {
          focusAskButton(askButton);
          EventUtils.synthesizeKey("KEY_Enter", {}, win);
          await waitForAriaExpanded(askButton, "true");

          Assert.equal(
            askButton.getAttribute("aria-expanded"),
            "true",
            "Ask button has aria-expanded=true after tab enter"
          );
          Assert.ok(
            !sidebar.hidden,
            "AI Sidebar is not hidden after tab enter"
          );

          focusAskButton(askButton);
          EventUtils.synthesizeKey("KEY_Enter", {}, win);
          await waitForAriaExpanded(askButton, "false");

          Assert.equal(
            askButton.getAttribute("aria-expanded"),
            "false",
            "Ask button has aria-expanded=false after second tab enter"
          );
          await waitForSidebarClosed(win);
          Assert.ok(
            sidebar.collapsed,
            "AI Sidebar is hidden after second tab enter"
          );
        });

        it("opens and closes the sidebar on Space", async () => {
          focusAskButton(askButton);
          EventUtils.synthesizeKey(" ", {}, win);
          await waitForAriaExpanded(askButton, "true");

          Assert.equal(
            askButton.getAttribute("aria-expanded"),
            "true",
            "Ask button has aria-expanded=true after space"
          );
          Assert.ok(!sidebar.hidden, "AI Sidebar is not hidden after space");

          focusAskButton(askButton);
          EventUtils.synthesizeKey(" ", {}, win);
          await waitForAriaExpanded(askButton, "false");

          Assert.equal(
            askButton.getAttribute("aria-expanded"),
            "false",
            "Ask button has aria-expanded=false after second space"
          );
          await waitForSidebarClosed(win);
          Assert.ok(
            sidebar.collapsed,
            "AI Sidebar is hidden after second space"
          );
        });
      });
    });
  });

  describe("in a Smart Window with vertical tabs", () => {
    let verticalTabsWin;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["sidebar.verticalTabs", true]],
      });
      verticalTabsWin = await openAIWindow();
    });

    afterEach(async () => {
      if (verticalTabsWin) {
        await BrowserTestUtils.closeWindow(verticalTabsWin);
        verticalTabsWin = null;
      }
      await SpecialPowers.popPrefEnv();
    });

    it("is hidden in the immersive view", async () => {
      await assertHiddenInImmersiveView(verticalTabsWin);
    });
  });

  describe("in a Classic window", () => {
    let classicWin;

    beforeEach(async () => {
      // The Smart Window the file shares would otherwise pass on its mode.
      classicWin = await BrowserTestUtils.openNewBrowserWindow({
        aiWindow: false,
      });
    });

    afterEach(async () => {
      if (classicWin) {
        await BrowserTestUtils.closeWindow(classicWin);
        classicWin = null;
      }
    });

    it("is hidden", () => {
      const classicAskButton = classicWin.document.getElementById(
        "smartwindow-ask-button-inner"
      );

      Assert.ok(
        BrowserTestUtils.isHidden(classicAskButton),
        "Ask button is not visible in the toolbar for classic window"
      );
    });
  });
});

/**
 * Asserts that a window shows a new Smart Window tab in the immersive view,
 * without the Ask button.
 *
 * @param {ChromeWindow} targetWin
 */
async function assertHiddenInImmersiveView(targetWin) {
  const chromeRoot = targetWin.document.documentElement;
  await TestUtils.waitForCondition(
    () => chromeRoot.hasAttribute("aiwindow-immersive-view"),
    "Wait for the immersive view"
  );
  Assert.ok(
    chromeRoot.hasAttribute("aiwindow-immersive-view"),
    "Chrome window has the aiwindow-immersive-view attribute"
  );

  const button = targetWin.document.getElementById(
    "smartwindow-ask-button-inner"
  );
  Assert.ok(button, "Ask button exists in the toolbar");
  Assert.ok(
    BrowserTestUtils.isHidden(button),
    "Ask button is not visible for a new tab (immersive view) in Smart Window"
  );
}

/**
 * Focuses the Ask button as a keyboard user would.
 *
 * @param {Element} button
 */
function focusAskButton(button) {
  button.focus();
  Services.focus.setFocus(button, Services.focus.FLAG_BYKEY);
}

/**
 * @param {Element} button - The Ask button
 * @param {string} expanded - The aria-expanded value to wait for
 */
async function waitForAriaExpanded(button, expanded) {
  await BrowserTestUtils.waitForMutationCondition(
    button,
    { attributes: true, attributeFilter: ["aria-expanded"] },
    () => button.getAttribute("aria-expanded") === expanded
  );
}
