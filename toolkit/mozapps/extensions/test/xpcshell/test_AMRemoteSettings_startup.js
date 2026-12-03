/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AMRemoteSettings } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

add_setup(() => {
  do_get_profile();
});

add_task(async function test_no_processing_after_shutdown() {
  const stub = sinon.stub(AMRemoteSettings, "processEntries").resolves();

  AMRemoteSettings.init();
  const { promiseStartup } = AMRemoteSettings;
  AMRemoteSettings.shutdown();
  Services.obs.notifyObservers(null, "browser-delayed-startup-finished");
  // The callback chained on promiseStartup by init() has run once this resolves.
  await promiseStartup;

  Assert.equal(
    stub.callCount,
    0,
    "processEntries is not called when AMRemoteSettings was shut down"
  );
  stub.restore();
});

add_task(async function test_processing_once_after_reinit() {
  const stub = sinon.stub(AMRemoteSettings, "processEntries").resolves();

  AMRemoteSettings.init();
  AMRemoteSettings.shutdown();
  AMRemoteSettings.init();
  const { promiseStartup } = AMRemoteSettings;
  Services.obs.notifyObservers(null, "browser-delayed-startup-finished");
  // The callbacks chained by both init() calls have run once this resolves, as
  // the first init()'s observer was registered, and so resolves, first.
  await promiseStartup;

  Assert.equal(
    stub.callCount,
    1,
    "processEntries is called once after AMRemoteSettings is initialized again"
  );
  AMRemoteSettings.shutdown();
  stub.restore();
});
