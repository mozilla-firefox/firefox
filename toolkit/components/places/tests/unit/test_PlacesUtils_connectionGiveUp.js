/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

add_setup(function () {
  Services.fog.initializeFOG();
});

add_task(async function test_give_up() {
  Assert.ok(
    await PlacesUtils.promiseDBConnection(),
    "Open the read-only connection, that also clones, before stubbing"
  );
  let stub = sinon
    .stub(Sqlite, "cloneStorageConnection")
    .rejects(new Error("Clone failure"));
  registerCleanupFunction(() => stub.restore());

  for (let i = 0; i < 5; i++) {
    Assert.equal(
      await PlacesUtils.promiseLargeCacheDBConnection(),
      undefined,
      "The connection is not available"
    );
  }
  Assert.equal(stub.callCount, 3, "Gave up after 3 attempts");
  stub.restore();

  let metric = category =>
    Glean.places.connectionOpen.get("large_cache", category).testGetValue();
  Assert.equal(metric("gave_up"), 1);
  Assert.equal(metric("success_after_retry"), null);
});
