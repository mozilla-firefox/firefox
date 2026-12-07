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

async function withOpenDropdown(task) {
  const win = await BrowserTestUtils.openNewBrowserWindow();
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
