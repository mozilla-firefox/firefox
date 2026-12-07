/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

const { Bits } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/bitsdownload/Bits.sys.mjs"
);

add_setup(async function () {
  setupTestCommon();
  await standardInit();

  let originalStartDownload = Bits.startDownload;
  let initialized = Object.getOwnPropertyDescriptor(Bits, "initialized");
  Object.defineProperty(Bits, "initialized", {
    configurable: true,
    get: () => true,
  });
  registerCleanupFunction(() => {
    Bits.startDownload = originalStartDownload;
    Object.defineProperty(Bits, "initialized", initialized);
  });
});

async function quitWithPendingStart({ shouldStartFail }) {
  let service = gAUS.wrappedJSObject;
  let pendingStart = Promise.withResolvers();
  let otherOwner = new TestUpdateMutexInProcess();
  Bits.startDownload = () => pendingStart.promise;

  Assert.ok(gAUS.canCheckForUpdates, "The update service owns the mutex");
  let request = service.makeBitsRequest({ url: "http://localhost/" });

  await service.observe(null, "quit-application", "");
  Services.obs.addObserver(service, "quit-application");

  Assert.ok(
    await otherOwner.expectFailToAcquire(),
    "A pending start keeps the mutex"
  );
  Assert.ok(
    await new TestUpdateMutexCrossProcess().expectFailToAcquire(),
    "Another process cannot get the mutex during a pending start"
  );

  if (shouldStartFail) {
    pendingStart.reject(new Error("Start failed"));
  } else {
    pendingStart.resolve();
  }
  await request.catch(() => {});
  await new Promise(resolve => executeSoon(resolve));

  Assert.ok(
    await otherOwner.expectAcquire(),
    "The mutex is released once no start is pending"
  );
  await otherOwner.release();
}

add_task(async function test_startSucceeds() {
  await quitWithPendingStart({ shouldStartFail: false });
});

add_task(async function test_startFails() {
  await quitWithPendingStart({ shouldStartFail: true });
});

add_task(async function test_noPendingStart() {
  let service = gAUS.wrappedJSObject;
  let otherOwner = new TestUpdateMutexInProcess();

  Assert.ok(gAUS.canCheckForUpdates, "The update service owns the mutex");
  await service.observe(null, "quit-application", "");
  Services.obs.addObserver(service, "quit-application");

  Assert.ok(
    await otherOwner.expectAcquire(),
    "Without a pending start, the mutex is released at quit"
  );
  await otherOwner.release();
});

add_task(async function test_timedOutStartKeepsMutex() {
  let service = gAUS.wrappedJSObject;
  let pendingStart = Promise.withResolvers();
  let otherOwner = new TestUpdateMutexInProcess();
  Bits.startDownload = () => pendingStart.promise;

  Assert.ok(gAUS.canCheckForUpdates, "The update service owns the mutex");
  let request = service.makeBitsRequest({ url: "http://localhost/" });
  pendingStart.reject({ type: Ci.nsIBits.ERROR_TYPE_METHOD_TIMEOUT });
  await request.catch(() => {});

  await service.observe(null, "quit-application", "");
  Services.obs.addObserver(service, "quit-application");
  await new Promise(resolve => executeSoon(resolve));
  Assert.ok(
    await otherOwner.expectFailToAcquire(),
    "A timed out start keeps the mutex"
  );

  service.observe(null, "test-unlock-update-mutex", "");
});

add_task(async function finish() {
  await doTestFinish();
});
