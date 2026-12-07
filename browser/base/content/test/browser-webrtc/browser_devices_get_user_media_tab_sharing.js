/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_ROOT = getRootDirectory(gTestPath).replace(
  "chrome://mochitests/content/",
  "https://example.com/"
);
const TEST_PAGE = TEST_ROOT + "get_user_media.html";
const SHARED_TAB_TITLE = "Title of the shared tab";
const permissionError =
  "error: NotAllowedError: The request is not allowed " +
  "by the user agent or the platform in the current context.";

/**
 * Opens the screen sharing picker and looks up the tab entry.
 *
 * @param {Element} aBrowser - The browser requesting screen sharing.
 * @param {number} aBrowserId - The browserId of the tab to look up.
 * @returns {Promise<Element|null>} The tab entry, if listed.
 */
async function openPickerAndFindTab(aBrowser, aBrowserId) {
  let promise = promisePopupNotificationShown("webRTC-shareDevices");
  await promiseRequestDevice(false, true, null, "screen", aBrowser);
  await promise;
  checkDeviceSelectors(["screen"]);

  let menulist = document.getElementById("webRTC-selectWindow-menulist");
  for (let i = 0; i < menulist.itemCount; ++i) {
    let item = menulist.getItemAtIndex(i);
    if (item.mediaSource == "browser" && item.deviceId == String(aBrowserId)) {
      return item;
    }
  }
  return null;
}

async function denyPicker(aBrowser) {
  let observerPromise = expectObserverCalled("getUserMedia:response:deny");
  await promiseMessage(
    permissionError,
    () => activateSecondaryAction(kActionDeny),
    1,
    aBrowser
  );
  await observerPromise;
  SitePermissions.removeFromPrincipal(null, "screen", aBrowser);
}

/**
 * Tests sharing a tab that was opened after a previous request.
 */
add_task(async function testTabSharing() {
  await SpecialPowers.pushPrefEnv({
    set: [["media.getusermedia.browser.enabled", true]],
  });
  let tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TEST_PAGE);
  let browser = tab.linkedBrowser;

  await openPickerAndFindTab(browser, browser.browserId);
  await denyPicker(browser);

  let sharedTab = BrowserTestUtils.addTab(
    gBrowser,
    `data:text/html,<title>${SHARED_TAB_TITLE}</title>`
  );
  await BrowserTestUtils.browserLoaded(sharedTab.linkedBrowser);
  await TestUtils.waitForCondition(
    () => sharedTab.linkedBrowser.contentTitle == SHARED_TAB_TITLE,
    "Waiting for the tab title"
  );

  let menuitem = await openPickerAndFindTab(
    browser,
    sharedTab.linkedBrowser.browserId
  );
  is(
    menuitem?.label,
    SHARED_TAB_TITLE,
    "The picker lists the new tab with its title"
  );
  if (!menuitem) {
    await denyPicker(browser);
    BrowserTestUtils.removeTab(sharedTab);
    await BrowserTestUtils.removeTab(tab);
    return;
  }

  menuitem.doCommand();
  let observerPromise1 = expectObserverCalled("getUserMedia:response:allow");
  let observerPromise2 = expectObserverCalled("recording-device-events");
  await promiseMessage(
    "ok",
    () => PopupNotifications.panel.firstElementChild.button.click(),
    1,
    browser
  );
  await observerPromise1;
  await observerPromise2;

  let label = await SpecialPowers.spawn(browser, [], () => {
    return content.wrappedJSObject.gStreams[0].getVideoTracks()[0].label;
  });
  is(label, "Tab", "The track label does not expose the tab title");

  let recordingEndedPromise = expectObserverCalled(
    "recording-window-ended",
    1,
    browser.browsingContext
  );
  await BrowserTestUtils.removeTab(tab);
  await recordingEndedPromise;
  BrowserTestUtils.removeTab(sharedTab);
});
