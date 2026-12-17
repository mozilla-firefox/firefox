/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const permissionError =
  "error: NotAllowedError: The request is not allowed " +
  "by the user agent or the platform in the current context.";

const PICKER_URL = "chrome://browser/content/webrtc/tab-share-dialog.html";

async function waitForScreenSharePicker(aBrowser) {
  let dialogManager = gBrowser.getTabDialogBox(aBrowser).getTabDialogManager();
  await TestUtils.waitForCondition(
    () => dialogManager._dialogs.length,
    "Waiting for the screen share picker to open"
  );
  let dialog = dialogManager._dialogs[0];
  await dialog._dialogReady;
  is(
    dialog._frame.contentDocument.documentURI,
    PICKER_URL,
    "The screen share picker is open"
  );
  ok(
    dialog._frame.contentDocument.querySelector("screen-share-picker"),
    "The dialog contains the picker component"
  );
  let picker = dialog._frame.contentDocument.querySelector(
    "screen-share-picker"
  );
  let heading;
  await TestUtils.waitForCondition(() => {
    heading = picker.shadowRoot.querySelector("h2");
    return heading?.textContent;
  }, "Waiting for the heading to be localized");
  ok(
    heading.textContent.includes("example.com"),
    "The heading names the requesting site"
  );
  Assert.greater(
    dialog._frame.getBoundingClientRect().height,
    0,
    "The dialog has a visible size"
  );
  return dialog;
}

var gTests = [
  {
    desc: "Closing the screen share picker denies the request",
    run: async function checkPickerDeny(aBrowser) {
      let observerPromise = expectObserverCalled("getUserMedia:request");
      await promiseRequestDevice(false, true, null, "screen");
      await observerPromise;

      let dialog = await waitForScreenSharePicker(aBrowser);
      ok(
        !PopupNotifications.getNotification("webRTC-shareDevices"),
        "The doorhanger is not shown"
      );

      observerPromise = expectObserverCalled("getUserMedia:response:deny");
      let endedPromise = expectObserverCalled("recording-window-ended");
      await promiseMessage(permissionError, () => {
        EventUtils.synthesizeKey("KEY_Escape", {}, dialog._frame.contentWindow);
      });
      await observerPromise;
      await endedPromise;
      await checkNotSharing();
    },
  },
  {
    desc: "The close button denies the request",
    run: async function checkPickerCloseButton(aBrowser) {
      let observerPromise = expectObserverCalled("getUserMedia:request");
      await promiseRequestDevice(false, true, null, "screen");
      await observerPromise;

      let dialog = await waitForScreenSharePicker(aBrowser);
      let closeButton = dialog._frame.contentDocument
        .querySelector("screen-share-picker")
        .shadowRoot.querySelector(".close-button");

      observerPromise = expectObserverCalled("getUserMedia:response:deny");
      let endedPromise = expectObserverCalled("recording-window-ended");
      await promiseMessage(permissionError, () => {
        closeButton.click();
      });
      await observerPromise;
      await endedPromise;
      await checkNotSharing();
    },
  },
  {
    desc: "Camera requests still use the doorhanger",
    run: async function checkCameraDoorhanger(aBrowser) {
      let observerPromise = expectObserverCalled("getUserMedia:request");
      let promise = promisePopupNotificationShown("webRTC-shareDevices");
      await promiseRequestDevice(false, true);
      await promise;
      await observerPromise;

      ok(
        !gBrowser.getTabDialogBox(aBrowser).getTabDialogManager()._dialogs
          .length,
        "The screen share picker is not shown"
      );

      observerPromise = expectObserverCalled("getUserMedia:response:deny");
      let endedPromise = expectObserverCalled("recording-window-ended");
      await promiseMessage(permissionError, () => {
        activateSecondaryAction(kActionDeny);
      });
      await observerPromise;
      await endedPromise;
      SitePermissions.removeFromPrincipal(null, "camera", aBrowser);
      await checkNotSharing();
    },
  },
];

add_task(async function test() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.screensharing-revamp.enabled", true]],
  });
  await runTests(gTests);
});
