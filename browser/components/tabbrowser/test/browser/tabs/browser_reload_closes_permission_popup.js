/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

const { PermissionTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PermissionTestUtils.sys.mjs"
);

const TEST_URL = "https://example.org/";

add_setup(async function () {
  PermissionTestUtils.add(TEST_URL, "geo", Services.perms.ALLOW_ACTION);
  registerCleanupFunction(() => PermissionTestUtils.remove(TEST_URL, "geo"));
});

async function openPermissionPopup() {
  let shown = BrowserTestUtils.waitForEvent(
    window,
    "popupshown",
    true,
    event => event.target == gPermissionPanel._permissionPopup
  );
  gPermissionPanel._identityPermissionBox.click();
  await shown;
}

async function reloadAndWaitForPopupHidden(browser) {
  let hidden = BrowserTestUtils.waitForPopupEvent(
    gPermissionPanel._permissionPopup,
    "hidden"
  );
  let loaded = BrowserTestUtils.browserLoaded(browser, false, TEST_URL);
  gBrowser.reloadWithFlags(Ci.nsIWebNavigation.LOAD_FLAGS_NONE);
  await hidden;
  await loaded;
}

add_task(async function test_reload_in_same_process() {
  await BrowserTestUtils.withNewTab(TEST_URL, async browser => {
    let { remoteType } = browser;

    await openPermissionPopup();
    await reloadAndWaitForPopupHidden(browser);

    Assert.equal(
      browser.remoteType,
      remoteType,
      "The reload kept the tab in its process"
    );
  });
});

add_task(async function test_reload_switching_process() {
  await BrowserTestUtils.withNewTab(TEST_URL, async browser => {
    let { remoteType } = browser;

    await SpecialPowers.pushPrefEnv({
      set: [
        [
          "browser.tabs.remote.separatePrivilegedMozillaWebContentProcess",
          true,
        ],
        ["browser.tabs.remote.separatedMozillaDomains", "example.org"],
        ["dom.ipc.processCount.privilegedmozilla", 1],
      ],
    });

    await openPermissionPopup();
    await reloadAndWaitForPopupHidden(browser);

    Assert.notEqual(
      browser.remoteType,
      remoteType,
      "The reload switched the tab to a different process"
    );

    await SpecialPowers.popPrefEnv();
  });
});
