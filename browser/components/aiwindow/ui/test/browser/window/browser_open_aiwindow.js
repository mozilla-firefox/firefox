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

const SMART_WINDOW_BLOCKED_PREFS = [
  ["browser.smartwindow.enabled", false],
  ["browser.ai.control.smartWindow", "blocked"],
];

describe("Opening Smart and Classic Windows", () => {
  let closeMenu;

  afterEach(async () => {
    await closeMenu?.();
    closeMenu = null;
    await closeTestWindows();
  });

  describe("in a Classic Window's menus", () => {
    describe("when Smart Window is blocked", () => {
      usePrefs(SMART_WINDOW_BLOCKED_PREFS);

      it("hides the window and chats items in the app menu", async () => {
        closeMenu = await openHamburgerMenu(window);

        checkMenuItemVisibility(
          false,
          document.getElementById("appMenu-new-ai-window-button"),
          document.getElementById("appMenu-new-classic-window-button"),
          document.getElementById("appMenu-chats-history-button")
        );
      });

      it("hides the window and chats items in the File menu", async () => {
        closeMenu = await openFileMenu(
          document.getElementById("menu_FilePopup")
        );

        checkMenuItemVisibility(
          false,
          document.getElementById("menu_newAIWindow"),
          document.getElementById("menu_newClassicWindow"),
          document.getElementById("appMenu-chats-history-button")
        );
      });

      describe("without a browser window", () => {
        let savedGBrowser;

        beforeEach(() => {
          savedGBrowser = window.gBrowser;
          window.gBrowser = undefined;
        });

        afterEach(() => {
          if (savedGBrowser) {
            window.gBrowser = savedGBrowser;
            savedGBrowser = null;
          }
        });

        // Simulates the macOS hidden window with no browser windows open.
        it("hides the window items in the File menu", async () => {
          closeMenu = await openFileMenu(
            document.getElementById("menu_FilePopup")
          );

          Assert.ok(
            document.getElementById("menu_newAIWindow").hidden,
            "AI Window item should be hidden when pref is disabled and no browser window"
          );
          Assert.ok(
            document.getElementById("menu_newClassicWindow").hidden,
            "Classic Window item should be hidden when pref is disabled and no browser window"
          );
        });
      });
    });

    describe("when Smart Window is available", () => {
      usePrefs([["browser.ai.control.smartWindow", "default"]]);

      it("shows the Smart Window item in the app menu", async () => {
        closeMenu = await openHamburgerMenu(window);

        checkMenuItemVisibility(
          true,
          document.getElementById("appMenu-new-ai-window-button"),
          document.getElementById("appMenu-new-classic-window-button"),
          document.getElementById("appMenu-chats-history-button")
        );
      });

      it("shows the Smart Window item in the File menu", async () => {
        closeMenu = await openFileMenu(
          document.getElementById("menu_FilePopup")
        );

        checkMenuItemVisibility(
          true,
          document.getElementById("menu_newAIWindow"),
          document.getElementById("menu_newClassicWindow"),
          document.getElementById("appMenu-chats-history-button")
        );
      });
    });
  });

  describe("from a Classic Window's app menu", () => {
    let restoreSignIn;

    beforeEach(() => {
      restoreSignIn = skipSignIn();
    });

    afterEach(() => {
      restoreSignIn?.();
      restoreSignIn = null;
    });

    it("opens a Smart Window from the Smart Window item", async () => {
      closeMenu = await openHamburgerMenu(window);
      const newWindowPromise = BrowserTestUtils.waitForNewWindow();

      document.getElementById("appMenu-new-ai-window-button").click();
      const newWin = closeAfterTest(await newWindowPromise);

      Assert.ok(
        AIWindowTestUtils.isAIWindow(newWin),
        "Clicking AI window button should open a AI window"
      );
    });

    it("opens a Classic Window from the New Window item", async () => {
      closeMenu = await openHamburgerMenu(window);
      const newWindowPromise = BrowserTestUtils.waitForNewWindow();

      document.getElementById("appMenu-new-window-button2").click();
      const newWin = closeAfterTest(await newWindowPromise);

      Assert.ok(
        !AIWindowTestUtils.isAIWindow(newWin),
        "New window button should open same type as current window"
      );
    });
  });

  describe("with BrowserTestUtils.openNewBrowserWindow and aiWindow: true", () => {
    let win;

    beforeEach(async () => {
      win = closeAfterTest(
        await BrowserTestUtils.openNewBrowserWindow({
          openerWindow: null,
          aiWindow: true,
        })
      );
    });

    it("opens a Smart Window", () => {
      Assert.ok(
        AIWindowTestUtils.isAIWindow(win),
        "BrowserTestUtils.openNewBrowserWindow({ aiWindow: true }) should open an AI Window"
      );
    });

    it("shows the Smart Window page in fullpage mode", async () => {
      await SpecialPowers.spawn(win.gBrowser.selectedBrowser, [], async () => {
        await content.customElements.whenDefined("ai-window");

        const aiWindowElement = content.document.querySelector("ai-window");
        Assert.ok(aiWindowElement, "ai-window element should exist");
        Assert.strictEqual(
          aiWindowElement.mode,
          "fullpage",
          `Mode should be detected as fullpage, got: ${aiWindowElement.mode}`
        );
        Assert.ok(
          !aiWindowElement.hasAttribute("classic-mode"),
          "classic-mode attribute should not be set on a Smart Window"
        );
      });
    });

    describe("and Smart Window then blocked", () => {
      usePrefs(SMART_WINDOW_BLOCKED_PREFS);
      // Closes the windows before the prefs they react to are popped.
      afterEach(closeTestWindows);

      it("opens a Classic Window from it with aiWindow: false", async () => {
        const newWin = closeAfterTest(
          await BrowserTestUtils.openNewBrowserWindow({
            openerWindow: win,
            aiWindow: false,
          })
        );

        Assert.ok(
          !AIWindowTestUtils.isAIWindow(newWin),
          "BrowserTestUtils.openNewBrowserWindow({ aiWindow: false }) should not open a new AI Window from an existing AI Window"
        );
      });
    });
  });

  // Last, so the shared window doesn't take focus from the Classic Window
  // whose menus the tests above open.
  describe("in a Smart Window's menus", () => {
    let win;

    beforeEach(async () => {
      if (!win) {
        win = await openSharedAIWindow();
        await promiseNavigateAndLoad(
          win.gBrowser.selectedBrowser,
          "https://example.com/"
        );
      }
    });

    it("shows the Classic Window and chats items in the app menu", async () => {
      closeMenu = await openHamburgerMenu(win);

      checkMenuItemVisibility(
        true,
        win.document.getElementById("appMenu-new-ai-window-button"),
        win.document.getElementById("appMenu-new-classic-window-button"),
        win.document.getElementById("appMenu-chats-history-button")
      );
    });

    // Runs after the app menu test, which moves the chats item out of its
    // view template.
    it("shows the Classic Window and chats items in the File menu", async () => {
      closeMenu = await openFileMenu(
        win.document.getElementById("menu_FilePopup")
      );

      checkMenuItemVisibility(
        true,
        win.document.getElementById("menu_newAIWindow"),
        win.document.getElementById("menu_newClassicWindow"),
        win.document.getElementById("appMenu-chats-history-button")
      );
    });
  });
});

/**
 * Checks which window-opening and chats menu items are visible, for the
 * window the items belong to.
 *
 * @param {boolean} aiWindowEnabled - Whether Smart Window is available
 * @param {?Element} aiOpenerButton
 * @param {?Element} classicOpenerButton
 * @param {?Element} chatsButton
 */
function checkMenuItemVisibility(
  aiWindowEnabled,
  aiOpenerButton,
  classicOpenerButton,
  chatsButton
) {
  const doc =
    aiOpenerButton?.ownerDocument ||
    classicOpenerButton?.ownerDocument ||
    document;
  const currentWindowIsAIWindow = doc.documentElement.hasAttribute("ai-window");

  if (!aiWindowEnabled) {
    Assert.ok(
      !aiOpenerButton || aiOpenerButton.hidden,
      `AI Window button should not be visible when Smart Window feature is blocked`
    );
    Assert.ok(
      !classicOpenerButton || classicOpenerButton.hidden,
      `Classic Window button should not be visible when Smart Window feature is blocked`
    );
    Assert.ok(
      !chatsButton || chatsButton.hidden,
      `Chats history button should not be visible when Smart Window feature is blocked`
    );
  } else if (currentWindowIsAIWindow) {
    Assert.ok(
      !aiOpenerButton || aiOpenerButton.hidden,
      `AI Window button should be hidden in AI Window when browser.smartwindow.enabled is true`
    );
    Assert.ok(
      classicOpenerButton && !classicOpenerButton.hidden,
      `Classic Window button should be visible in AI Window when browser.smartwindow.enabled is true`
    );
    Assert.ok(
      chatsButton && !chatsButton.hidden,
      `Chats history button should be visible when browser.smartwindow.enabled is true and in AI window`
    );
  } else {
    Assert.ok(
      aiOpenerButton && !aiOpenerButton.hidden,
      `AI Window button should be visible in Classic Window when browser.smartwindow.enabled is true`
    );
    Assert.ok(
      !classicOpenerButton || classicOpenerButton.hidden,
      `Classic Window button should be hidden in Classic Window when browser.smartwindow.enabled is true`
    );
    Assert.ok(
      !chatsButton || chatsButton.hidden,
      `Chats history button should be hidden in when browser.smartwindow.enabled is true but not in AI Window`
    );
  }
}

/**
 * Opens the app menu of a window.
 *
 * @param {ChromeWindow} win
 * @returns {Promise<Function>} Closes the menu unless it already closed.
 */
async function openHamburgerMenu(win) {
  const mainView = PanelMultiView.getViewNode(win.document, "appMenu-mainView");
  const viewShown = BrowserTestUtils.waitForEvent(mainView, "ViewShown");
  win.document.getElementById("PanelUI-menu-button").click();
  await viewShown;

  return async () => {
    const appMenuPopup = win.document.getElementById("appMenu-popup");
    if (appMenuPopup.state == "closed") {
      return;
    }
    const panelHidden = BrowserTestUtils.waitForEvent(
      appMenuPopup,
      "popuphidden"
    );
    win.PanelUI.hide();
    await panelHidden;
  };
}

/**
 * Has the File menu update its items as if it opened, by dispatching the
 * popup events it handles.
 *
 * @param {Element} menu - The File menu's menupopup
 * @returns {Promise<Function>} Closes the menu the same way.
 */
async function openFileMenu(menu) {
  const shown = BrowserTestUtils.waitForEvent(menu, "popupshown");
  menu.dispatchEvent(new MouseEvent("popupshowing", { bubbles: true }));
  menu.dispatchEvent(new MouseEvent("popupshown", { bubbles: true }));
  await shown;

  return async () => {
    const hidden = BrowserTestUtils.waitForEvent(menu, "popuphidden");
    menu.dispatchEvent(new MouseEvent("popuphiding", { bubbles: true }));
    menu.dispatchEvent(new MouseEvent("popuphidden", { bubbles: true }));
    await hidden;
  };
}
