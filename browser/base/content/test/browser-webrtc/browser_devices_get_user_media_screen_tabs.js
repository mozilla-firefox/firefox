/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const permissionError =
  "error: NotAllowedError: The request is not allowed " +
  "by the user agent or the platform in the current context.";

async function getScreenShareMediaSources(mediaSource = "screen") {
  let observerPromise = expectObserverCalled("getUserMedia:request");
  let prompted = false;
  let promise = promisePopupNotificationShown("webRTC-shareDevices").then(
    () => (prompted = true)
  );
  let rejectedBeforePrompt = promiseMessage().then(message => {
    if (!prompted) {
      throw new Error(`Request settled without a prompt: ${message}`);
    }
  });
  // Non-privileged content requesting "screen" gets the combined window list.
  await promiseRequestDevice(false, true, null, mediaSource);
  await Promise.race([promise, rejectedBeforePrompt]);
  await observerPromise;
  checkDeviceSelectors(["screen"]);

  let menulist = document.getElementById("webRTC-selectWindow-menulist");
  let mediaSources = [];
  for (let i = 0; i < menulist.itemCount; ++i) {
    let item = menulist.getItemAtIndex(i);
    if (item.mediaSource) {
      mediaSources.push(item.mediaSource);
    }
  }

  let observerPromise1 = expectObserverCalled("getUserMedia:response:deny");
  let observerPromise2 = expectObserverCalled("recording-window-ended");
  await promiseMessage(permissionError, () => {
    activateSecondaryAction(kActionDeny);
  });
  await observerPromise1;
  await observerPromise2;
  await checkNotSharing();
  SitePermissions.removeFromPrincipal(null, "screen", gBrowser.selectedBrowser);
  return mediaSources;
}

var gTests = [
  {
    desc: "Tabs are not offered for screen sharing when tab sharing is disabled",
    async run() {
      await SpecialPowers.pushPrefEnv({
        set: [["media.getusermedia.browser.enabled", false]],
      });
      let mediaSources = await getScreenShareMediaSources();
      Assert.greater(mediaSources.length, 0, "screen sharing offers devices");
      ok(!mediaSources.includes("browser"), "tabs are not offered");
      await SpecialPowers.popPrefEnv();
    },
  },

  {
    desc: "Tabs are offered for screen sharing when tab sharing is enabled",
    async run() {
      await SpecialPowers.pushPrefEnv({
        set: [["media.getusermedia.browser.enabled", true]],
      });
      let mediaSources = await getScreenShareMediaSources();
      Assert.greater(mediaSources.length, 0, "screen sharing offers devices");
      ok(mediaSources.includes("browser"), "tabs are offered");
      await SpecialPowers.popPrefEnv();
    },
  },

  {
    desc: "Tabs are not offered for screen sharing when permissions are disabled",
    async run() {
      // permission.force still prompts, so the offered devices can be checked.
      await SpecialPowers.pushPrefEnv({
        set: [
          ["media.getusermedia.browser.enabled", false],
          ["media.navigator.permission.disabled", true],
          ["media.navigator.permission.force", true],
        ],
      });
      // With permissions disabled "screen" is not turned into the combined
      // window list, so request "window" directly.
      let mediaSources = await getScreenShareMediaSources("window");
      Assert.greater(mediaSources.length, 0, "screen sharing offers devices");
      ok(!mediaSources.includes("browser"), "tabs are not offered");
      await SpecialPowers.popPrefEnv();
    },
  },
];

add_task(async function test() {
  await runTests(gTests);
});
