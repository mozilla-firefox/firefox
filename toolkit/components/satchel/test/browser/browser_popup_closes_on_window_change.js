/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { FormHistory } = ChromeUtils.importESModule(
  "resource://gre/modules/FormHistory.sys.mjs"
);

const URL = `data:text/html,<input type="text" name="field1">`;

add_setup(async () => {
  await FormHistory.update([
    { op: "remove" },
    { op: "add", fieldname: "field1", value: "value1" },
  ]);
  registerCleanupFunction(() => FormHistory.update([{ op: "remove" }]));
});

async function withOpenDropdown(task, setup) {
  const win = await BrowserTestUtils.openNewBrowserWindow();
  await setup?.(win);
  const browser = win.gBrowser.selectedBrowser;
  BrowserTestUtils.startLoadingURIString(browser, URL);
  await BrowserTestUtils.browserLoaded(browser);
  await SimpleTest.promiseFocus(browser);

  const { autoCompletePopup } = browser;
  await SpecialPowers.spawn(browser, [], async () => {
    content.document.querySelector("input").focus();
  });
  await BrowserTestUtils.synthesizeKey("VK_DOWN", {}, browser);
  await TestUtils.waitForCondition(
    () => autoCompletePopup.popupOpen,
    "the dropdown opens"
  );

  await task(win, autoCompletePopup);
  await BrowserTestUtils.closeWindow(win);
}

add_task(async function test_dropdown_stays_open_on_content_window_resize() {
  await withOpenDropdown(
    async (win, autoCompletePopup) => {
      // The sidebar is an in-process browser, so the resize events of its
      // window bubble up to the chrome window.
      const sidebarWindow = win.SidebarController.browser.contentWindow;
      const resized = new Promise(resolve =>
        sidebarWindow.addEventListener("resize", resolve, { once: true })
      );
      win.document.getElementById("sidebar-box").style.width = "400px";
      await resized;
      await new Promise(resolve =>
        win.requestAnimationFrame(() => win.requestAnimationFrame(resolve))
      );
      Assert.ok(
        autoCompletePopup.popupOpen,
        "The dropdown stays open when a content window resizes"
      );
    },
    win => win.SidebarController.show("viewBookmarksSidebar")
  );
});

add_task(async function test_dropdown_closes_when_window_resizes() {
  await withOpenDropdown(async (win, autoCompletePopup) => {
    const hidden = BrowserTestUtils.waitForPopupEvent(
      autoCompletePopup,
      "hidden"
    );
    win.resizeBy(-50, -50);
    await hidden;
    Assert.ok(!autoCompletePopup.popupOpen, "The dropdown closed on resize");
  });
});

add_task(async function test_dropdown_closes_when_window_moves() {
  await withOpenDropdown(async (win, autoCompletePopup) => {
    const hidden = BrowserTestUtils.waitForPopupEvent(
      autoCompletePopup,
      "hidden"
    );
    win.moveBy(20, 20);
    await hidden;
    Assert.ok(!autoCompletePopup.popupOpen, "The dropdown closed on move");
  });
});
