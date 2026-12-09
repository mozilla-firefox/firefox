/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PASTE_TEXT = "context-menu paste text";
const PASTE_URL = "https://example.com/";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smartbar text context menu", () => {
  let sb;
  let editor;
  let smartbar;
  let menupopup;

  beforeEach(async () => {
    sb = sinon.createSandbox();
    ({ editor, smartbar, menupopup } = await setupSmartbar(win));
  });

  afterEach(async () => {
    if (menupopup && menupopup.state != "closed") {
      const popupHidden = BrowserTestUtils.waitForEvent(
        menupopup,
        "popuphidden"
      );
      menupopup.hidePopup();
      await popupHidden;
    }
    sb.restore();
  });

  /**
   * Regression test: keyboard-triggered contextmenu (button === 0, e.g. Shift+F10
   * or the Menu key) should anchor the popup to the input field instead of being
   * silently ignored.
   */
  it("opens from the keyboard", async () => {
    const inputField = getInputField(smartbar);
    Assert.ok(inputField, "Smartbar inputField is available");
    const popupShown = BrowserTestUtils.waitForEvent(menupopup, "popupshown");

    inputField.dispatchEvent(
      new PointerEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 0,
      })
    );

    await popupShown;
    Assert.equal(
      menupopup.state,
      "open",
      "Keyboard contextmenu opens the text context menu"
    );
  });

  /**
   * Regression test: mouse-triggered contextmenu (button === 2) should still open
   * the popup at the cursor screen coordinates.
   */
  it("opens from the mouse", async () => {
    const popupShown = BrowserTestUtils.waitForEvent(menupopup, "popupshown");

    getInputField(smartbar).dispatchEvent(
      new PointerEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        button: 2,
        screenX: 50,
        screenY: 50,
      })
    );

    await popupShown;
    Assert.equal(
      menupopup.state,
      "open",
      "Mouse contextmenu opens the text context menu"
    );
  });

  /**
   * Regression test: "Paste" in the Smartbar context menu should paste clipboard
   * contents into the multiline editor, matching Ctrl+V.
   */
  it("pastes the clipboard into the Smartbar", async () => {
    SpecialPowers.clipboardCopyString(PASTE_TEXT);
    await openAndCloseContextMenu(smartbar, menupopup);
    const pasteItem = menupopup.querySelector("#edit-contextmenu-paste");
    Assert.ok(pasteItem, "Paste menu item exists");
    Assert.ok(!pasteItem.disabled, "Paste menu item is enabled");
    const paste = sb.spy(smartbar.inputField, "paste");

    activateMenuCommand(menupopup, "edit-contextmenu-paste");

    await TestUtils.waitForCondition(
      () => editor.value == PASTE_TEXT,
      `Smartbar value should equal "${PASTE_TEXT}" after context-menu paste`
    );
    Assert.equal(
      editor.value,
      PASTE_TEXT,
      "Context-menu Paste should insert clipboard text into the Smartbar"
    );
    // The native command doesn't reach the editor's shadow DOM on Windows
    // (bug 2047067), so the paste has to go through the editor directly.
    Assert.ok(paste.called, "Paste is routed through the editor");
  });

  describe("Paste and Go", () => {
    it("is in the menu", async () => {
      await openAndCloseContextMenu(smartbar, menupopup);

      const pasteAndGo = menupopup.querySelector(`[anonid="paste-and-go"]`);
      Assert.ok(pasteAndGo, "Paste and Go menu item exists");
    });

    it("is disabled with an empty clipboard", async () => {
      Services.clipboard.emptyClipboard(Ci.nsIClipboard.kGlobalClipboard);

      await openAndCloseContextMenu(smartbar, menupopup);

      const pasteAndGo = menupopup.querySelector(`[anonid="paste-and-go"]`);
      Assert.ok(
        pasteAndGo.disabled,
        "Paste and Go is disabled with an empty clipboard"
      );
    });

    it("is enabled once the clipboard has content", async () => {
      Services.clipboard.emptyClipboard(Ci.nsIClipboard.kGlobalClipboard);
      await openAndCloseContextMenu(smartbar, menupopup);
      const pasteAndGo = menupopup.querySelector(`[anonid="paste-and-go"]`);
      SpecialPowers.clipboardCopyString(PASTE_URL);

      await openAndCloseContextMenu(smartbar, menupopup);

      Assert.ok(
        !pasteAndGo.disabled,
        "Paste and Go is enabled once the clipboard has content"
      );
    });

    it("loads the pasted URL", async () => {
      SpecialPowers.clipboardCopyString(PASTE_URL);
      await openAndCloseContextMenu(smartbar, menupopup);
      const pasteAndGo = menupopup.querySelector(`[anonid="paste-and-go"]`);
      const loadURL = sb.stub(smartbar.parentController, "loadURL").returns({});

      pasteAndGo.doCommand();

      await BrowserTestUtils.waitForMutationCondition(
        editor,
        { childList: true, characterData: true, subtree: true },
        () => smartbar.value === ""
      );
      Assert.ok(
        loadURL.calledWith(
          sinon.match({ loadRequest: { urlLoad: { url: PASTE_URL } } })
        ),
        "Paste and Go loads the pasted URL"
      );
    });
  });
});

/**
 * Returns the Smartbar, its multiline editor and the text context menu popup
 * for a fresh Smart Window page, with the Smartbar focused.
 *
 * @param {ChromeWindow} smartWindow
 * @returns {Promise<{editor: Element, smartbar: Element, menupopup: Element}>}
 */
async function setupSmartbar(smartWindow) {
  const smartbar = await openOnlyAIWindowSmartbar(smartWindow);
  const editor = await TestUtils.waitForCondition(
    () => smartbar.querySelector("moz-multiline-editor"),
    "Wait for multiline editor"
  );

  smartbar.focus();
  await TestUtils.waitForCondition(
    () => smartbar.matches(":focus-within"),
    "Wait for Smartbar to be focused"
  );

  const menupopup = smartbar.documentGlobal.EditContextMenu.popup;
  return { editor, smartbar, menupopup };
}

/**
 * Opens the text context menu so its menu items get their enabled state
 * recomputed, then closes it again. The menu is shared, so it has to be opened
 * through the Smartbar's own contextmenu handling for the Smartbar's items to
 * be shown and updated.
 *
 * @param {Element} smartbar
 * @param {Element} menupopup
 */
async function openAndCloseContextMenu(smartbar, menupopup) {
  const popupShown = BrowserTestUtils.waitForEvent(menupopup, "popupshown");
  getInputField(smartbar).dispatchEvent(
    new PointerEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2,
      screenX: 50,
      screenY: 50,
    })
  );
  await popupShown;

  const popupHidden = BrowserTestUtils.waitForEvent(menupopup, "popuphidden");
  menupopup.hidePopup();
  await popupHidden;
}

/**
 * Dispatches a context menu item's command, the same way activating the item
 * would. This exercises the routing without depending on the popup staying
 * open across the editor's async focus/scroll (which can roll the popup up
 * before activateItem runs).
 *
 * @param {Element} menupopup
 * @param {string} id
 */
function activateMenuCommand(menupopup, id) {
  const item = menupopup.querySelector(`#${id}`);
  Assert.ok(item, `${id} menu item exists`);
  item.doCommand();
}

/**
 * Returns the element the Smartbar attaches its contextmenu listener to (the
 * SmartbarInputController adapter's `input`, exposed as `inputField`).
 *
 * @param {Element} smartbar
 */
function getInputField(smartbar) {
  return smartbar.inputField;
}
