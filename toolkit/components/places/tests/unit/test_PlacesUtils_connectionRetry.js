/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

add_setup(function () {
  Services.fog.initializeFOG();
});

add_task(async function test_retry_after_failure() {
  Assert.ok(
    await PlacesUtils.promiseDBConnection(),
    "Open the read-only connection, that also clones, before stubbing"
  );
  let realClone = Sqlite.cloneStorageConnection;
  let stub = sinon.stub(Sqlite, "cloneStorageConnection");
  registerCleanupFunction(() => stub.restore());
  stub.callThrough();
  stub.onFirstCall().rejects(new Error("Clone failure"));
  let failedConn, closeSpy;
  stub.onSecondCall().callsFake(async options => {
    failedConn = await realClone(options);
    sinon.stub(failedConn, "execute").rejects(new Error("Setup failure"));
    closeSpy = sinon.spy(failedConn, "close");
    return failedConn;
  });

  let results = await Promise.all([
    PlacesUtils.promiseLargeCacheDBConnection(),
    PlacesUtils.promiseLargeCacheDBConnection(),
  ]);
  Assert.deepEqual(results, [undefined, undefined], "The first attempt fails");
  Assert.equal(stub.callCount, 1, "Concurrent callers share the attempt");

  Assert.equal(
    await PlacesUtils.promiseLargeCacheDBConnection(),
    undefined,
    "The second attempt fails during setup"
  );
  Assert.ok(closeSpy.calledOnce, "The connection that failed setup is closed");

  let conn = await PlacesUtils.promiseLargeCacheDBConnection();
  Assert.ok(conn, "The third attempt succeeds");
  Assert.notEqual(conn, failedConn, "A new connection was opened");
  await conn.execute("SELECT count(*) FROM moz_openpages_temp");
  Assert.equal(
    await PlacesUtils.largeCacheDBConnDeferred.promise,
    conn,
    "The deferred resolves to the new connection"
  );

  Assert.equal(
    await PlacesUtils.promiseLargeCacheDBConnection(),
    conn,
    "The connection is reused"
  );
  Assert.equal(stub.callCount, 3, "No more attempts after success");
  stub.restore();

  let metric = category =>
    Glean.places.connectionOpen.get("large_cache", category).testGetValue();
  Assert.equal(metric("success_after_retry"), 1);
  Assert.equal(metric("success"), null);
  Assert.equal(metric("gave_up"), null);
});
