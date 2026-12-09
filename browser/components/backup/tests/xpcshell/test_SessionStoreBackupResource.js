/* Any copyright is dedicated to the Public Domain.
https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SessionStoreBackupResource } = ChromeUtils.importESModule(
  "moz-src:///browser/components/backup/resources/SessionStoreBackupResource.sys.mjs"
);
const { SessionStore, _LastSession } = ChromeUtils.importESModule(
  "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs"
);
const { NetUtil } = ChromeUtils.importESModule(
  "resource://gre/modules/NetUtil.sys.mjs"
);

const TOTAL_COOKIES = 10;

add_setup(async () => {
  // Start the cookieservice, to force creation of a database.
  // Get the sessionCookies to join the initialization in cookie thread
  Services.cookies.sessionCookies;

  Services.prefs.setBoolPref(
    "network.cookieJarSettings.unblocked_for_testing",
    true
  );

  let uri = NetUtil.newURI("https://foo.com/");
  let channel = NetUtil.newChannel({
    uri,
    loadUsingSystemPrincipal: true,
    contentPolicyType: Ci.nsIContentPolicy.TYPE_DOCUMENT,
  });
  for (let i = 0; i < TOTAL_COOKIES; ++i) {
    uri = NetUtil.newURI("https://" + i + ".com/");
    Services.cookies.setCookieStringFromHttp(uri, "oh=hai", channel);
  }

  Assert.equal(Services.cookies.sessionCookies.length, TOTAL_COOKIES);

  let state = SessionStore.getCurrentState(true);
  Assert.equal(
    state.cookies.length,
    TOTAL_COOKIES,
    "The cookies are part of the session"
  );
});

/**
 * Tests that we can measure the Session Store JSON and backups directory.
 */
add_task(async function test_measure() {
  const EXPECTED_KILOBYTES_FOR_BACKUPS_DIR = 1000;
  Services.fog.testResetFOG();

  // Create the sessionstore-backups directory.
  let tempDir = PathUtils.tempDir;
  let sessionStoreBackupsPath = PathUtils.join(
    tempDir,
    "sessionstore-backups",
    "restore.jsonlz4"
  );
  await createKilobyteSizedFile(
    sessionStoreBackupsPath,
    EXPECTED_KILOBYTES_FOR_BACKUPS_DIR
  );

  let sessionStoreBackupResource = new SessionStoreBackupResource();
  await sessionStoreBackupResource.measure(tempDir);

  let sessionStoreBackupsDirectoryMeasurement =
    Glean.browserBackup.sessionStoreBackupsDirectorySize.testGetValue();
  let sessionStoreMeasurement =
    Glean.browserBackup.sessionStoreSize.testGetValue();

  Assert.equal(
    sessionStoreBackupsDirectoryMeasurement,
    EXPECTED_KILOBYTES_FOR_BACKUPS_DIR,
    "Should have collected the correct glean measurement for the sessionstore-backups directory"
  );

  // Session store measurement is from `getCurrentState`, so exact size is unknown.
  Assert.greater(
    sessionStoreMeasurement,
    0,
    "Should have collected a measurement for the session store"
  );

  await IOUtils.remove(sessionStoreBackupsPath);
});

/**
 * Test that the backup method correctly copies items from the profile directory
 * into the staging directory when the backup is encrypted.
 */
add_task(async function test_backup_encrypted() {
  await testBackupHelper(true /* isEncrypted */);
});

/**
 * Test that the backup method correctly copies items from the profile directory
 * into the staging directory when the backup is not encrypted.
 */
add_task(async function test_backup_not_encrypted() {
  await testBackupHelper(false /* isEncrypted */);
});

/**
 * Asserts that no object nested anywhere in `value` has a `storage` property
 * or a non-empty `cookies` property.
 *
 * @param {*} value
 * @param {string} path
 */
function assertNoCookiesOrStorage(value, path) {
  if (!value || typeof value != "object") {
    return;
  }
  Assert.ok(!("storage" in value), `${path} has no storage`);
  if ("cookies" in value) {
    Assert.deepEqual(value.cookies, [], `${path} has no cookies`);
  }
  for (let [key, child] of Object.entries(value)) {
    assertNoCookiesOrStorage(child, `${path}.${key}`);
  }
}

/**
 * Builds a session state matching session.schema.json, with a session cookie
 * and sessionStorage in every place sessionStorage can be found.
 *
 * @returns {object}
 */
function makeSessionState() {
  let tab = () => ({
    entries: [{ url: "https://example.com/" }],
    storage: { "https://example.com": { k: "v" } },
  });
  let closedTab = closedId => ({ state: tab(), closedId, sourceWindowId: "w" });
  let win = () => ({
    tabs: [tab()],
    _closedTabs: [closedTab(1)],
    groups: [{ id: "g1", tabs: [closedTab(2)] }],
    closedGroups: [{ id: "g2", tabs: [closedTab(3)] }],
  });
  return {
    version: ["sessionrestore", 1],
    cookies: [{ host: "example.com", name: "sid", value: "secret" }],
    windows: [win()],
    _closedWindows: [{ closedId: 1, ...win() }],
    savedGroups: [{ id: "g3", tabs: [closedTab(4)] }],
  };
}

/**
 * Test that session cookies and sessionStorage are stripped from the copied
 * crash-session files in sessionstore-backups, that the result still matches
 * session.schema.json, and that the source files are left untouched.
 */
add_task(async function test_backup_filters_recovery_files() {
  let resource = new SessionStoreBackupResource();
  let sourcePath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-source-test"
  );
  let stagingPath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-staging-test"
  );

  let backupsDir = PathUtils.join(sourcePath, "sessionstore-backups");
  await IOUtils.makeDirectory(backupsDir);

  let state = makeSessionState();

  let validation = await SessionStore.validateState(structuredClone(state));
  Assert.ok(
    validation.valid,
    `fixture matches session.schema.json: ${JSON.stringify(validation.errors)}`
  );

  const names = [
    "recovery.jsonlz4",
    "recovery.baklz4",
    "previous.jsonlz4",
    "upgrade.jsonlz4-20250101000000",
  ];
  for (let name of names) {
    await IOUtils.writeJSON(PathUtils.join(backupsDir, name), state, {
      compress: true,
    });
  }

  await resource.backup(stagingPath, sourcePath, false);

  for (let name of names) {
    let staged = await IOUtils.readJSON(
      PathUtils.join(stagingPath, "sessionstore-backups", name),
      { decompress: true }
    );
    assertNoCookiesOrStorage(staged, name);

    validation = await SessionStore.validateState(staged);
    Assert.ok(
      validation.valid,
      `${name} still matches session.schema.json: ${JSON.stringify(
        validation.errors
      )}`
    );

    let original = await IOUtils.readJSON(PathUtils.join(backupsDir, name), {
      decompress: true,
    });
    Assert.deepEqual(original, state, `${name} in the profile is untouched`);
  }

  await maybeRemovePath(stagingPath);
  await maybeRemovePath(sourcePath);
});

/**
 * Test that a previous session the user can still restore, which
 * SessionStore.getCurrentState() attaches as lastSessionState, is backed up
 * without its cookies and sessionStorage.
 */
add_task(async function test_backup_filters_last_session_state() {
  let resource = new SessionStoreBackupResource();
  let sourcePath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-source-test"
  );
  let stagingPath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-staging-test"
  );

  _LastSession.setState(makeSessionState());
  registerCleanupFunction(() => _LastSession.clear(true));
  Assert.equal(
    SessionStore.getCurrentState(true).lastSessionState.cookies.length,
    1,
    "the live state carries the previous session and its cookies"
  );

  await resource.backup(stagingPath, sourcePath, false);

  let staged = await IOUtils.readJSON(
    PathUtils.join(stagingPath, "sessionstore.jsonlz4"),
    { decompress: true }
  );
  Assert.equal(
    staged.lastSessionState.windows.length,
    1,
    "the previous session is kept in the backup"
  );
  assertNoCookiesOrStorage(staged, "sessionstore.jsonlz4");

  _LastSession.clear(true);
  await maybeRemovePath(stagingPath);
  await maybeRemovePath(sourcePath);
});

/**
 * Test that the previous session held back while only private windows are
 * open, deferredInitialState, is written as the session, like SessionSaver
 * does, without its cookies and sessionStorage.
 */
add_task(function test_filter_deferred_initial_state() {
  let resource = new SessionStoreBackupResource();
  let filtered = resource.filterSessionStoreState({
    ...makeSessionState(),
    windows: [{ isPrivate: true, tabs: [] }],
    deferredInitialState: makeSessionState(),
  });

  Assert.ok(
    !("deferredInitialState" in filtered),
    "deferredInitialState is not written as such"
  );
  Assert.equal(
    filtered.windows.length,
    1,
    "the deferred session's windows are written as the session"
  );
  assertNoCookiesOrStorage(filtered, "filtered");
});

/**
 * A helper method that does the work of setting up a SessionStoreBackupResource
 * and all of the testing infrastructure needed to test its backup() method.
 *
 * @param {boolean} isEncrypted
 *   True if the test is for an encrypted backup.
 */
async function testBackupHelper(isEncrypted) {
  let sandbox = sinon.createSandbox();

  let sessionStoreBackupResource = new SessionStoreBackupResource();
  let sourcePath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-source-test"
  );
  let stagingPath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-staging-test"
  );

  // Only the session files are backed up, not the leftovers of an
  // interrupted write or anything else in the folder.
  const sessionFiles = [{ path: ["sessionstore-backups", "recovery.jsonlz4"] }];
  const otherFiles = [
    { path: ["sessionstore-backups", "recovery.jsonlz4.tmp"] },
    { path: ["sessionstore-backups", "test-sessionstore-backup.jsonlz4"] },
  ];
  await createTestFiles(sourcePath, [...sessionFiles, ...otherFiles]);
  for (let { path } of sessionFiles) {
    await IOUtils.writeJSON(
      PathUtils.join(sourcePath, ...path),
      makeSessionState(),
      { compress: true }
    );
  }

  // getCurrentState() shares its nested objects with SessionStore, so take a
  // deep copy to be able to tell whether the backup modified the live state.
  let sessionStoreState = structuredClone(SessionStore.getCurrentState(true));
  let manifestEntry = await sessionStoreBackupResource.backup(
    stagingPath,
    sourcePath,
    isEncrypted
  );
  Assert.equal(
    manifestEntry,
    null,
    "SessionStoreBackupResource.backup should return null as its ManifestEntry"
  );

  /**
   * We don't expect the actual file sessionstore.jsonlz4 to exist in the profile directory before calling the backup method.
   * Instead, verify that it is created by the backup method and exists in the staging folder right after.
   */
  await assertFilesExist(stagingPath, [
    ...sessionFiles,
    { path: "sessionstore.jsonlz4" },
  ]);
  await assertFilesDoNotExist(stagingPath, otherFiles);

  /**
   * Do a deep comparison between the recorded session state before backup and the file made in the staging folder
   * to verify that information about session state was correctly written for backup.
   */
  let sessionStoreStateStaged = await IOUtils.readJSON(
    PathUtils.join(stagingPath, "sessionstore.jsonlz4"),
    { decompress: true }
  );

  /**
   * These timestamps might be slightly different from one another, so we'll exclude
   * them from the comparison.
   */
  delete sessionStoreStateStaged.session.lastUpdate;
  delete sessionStoreState.session.lastUpdate;

  let liveSessionStoreState = SessionStore.getCurrentState(true);
  delete liveSessionStoreState.session.lastUpdate;
  Assert.equal(
    liveSessionStoreState.cookies.length,
    TOTAL_COOKIES,
    "the live session still has its cookies after the backup"
  );
  Assert.deepEqual(
    liveSessionStoreState,
    sessionStoreState,
    "the backup left the live session state untouched"
  );

  // Expect that the copy does not include cookies.
  Assert.equal(
    sessionStoreStateStaged.cookies.length,
    0,
    "expected no cookies in copied session state"
  );
  // Delete the cookies from the original, to allow comparison with deepEqual
  sessionStoreState.cookies = [];

  Assert.deepEqual(
    sessionStoreStateStaged,
    sessionStoreState,
    "sessionstore.jsonlz4 in the staging folder matches the recorded session state"
  );

  await maybeRemovePath(stagingPath);
  await maybeRemovePath(sourcePath);

  sandbox.restore();
}

/**
 * Test that the recover method correctly copies items from the recovery
 * directory into the destination profile directory.
 */
add_task(async function test_recover() {
  let sessionStoreBackupResource = new SessionStoreBackupResource();
  let recoveryPath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-recovery-test"
  );
  let destProfilePath = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "SessionStoreBackupResource-test-profile"
  );

  const simpleCopyFiles = [
    { path: ["sessionstore-backups", "test-sessionstore-backup.jsonlz4"] },
    { path: ["sessionstore-backups", "test-sessionstore-recovery.baklz4"] },
  ];
  await createTestFiles(recoveryPath, simpleCopyFiles);

  // We backup a copy of sessionstore.jsonlz4, so ensure it exists in the recovery path
  let sessionStoreState = SessionStore.getCurrentState(true);
  let sessionStoreBackupPath = PathUtils.join(
    recoveryPath,
    "sessionstore.jsonlz4"
  );
  await IOUtils.writeJSON(sessionStoreBackupPath, sessionStoreState, {
    compress: true,
  });

  // The backup method is expected to have returned a null ManifestEntry
  let postRecoveryEntry = await sessionStoreBackupResource.recover(
    null /* manifestEntry */,
    recoveryPath,
    destProfilePath
  );
  Assert.equal(
    postRecoveryEntry,
    null,
    "SessionStoreBackupResource.recover should return null as its post recovery entry"
  );

  await assertFilesExist(destProfilePath, [
    ...simpleCopyFiles,
    { path: "sessionstore.jsonlz4" },
  ]);

  let sessionStateCopied = await IOUtils.readJSON(
    PathUtils.join(destProfilePath, "sessionstore.jsonlz4"),
    { decompress: true }
  );

  /**
   * These timestamps might be slightly different from one another, so we'll exclude
   * them from the comparison.
   */
  delete sessionStateCopied.session.lastUpdate;
  delete sessionStoreState.session.lastUpdate;
  Assert.deepEqual(
    sessionStateCopied,
    sessionStoreState,
    "sessionstore.jsonlz4 in the destination profile folder matches the backed up session state"
  );

  await maybeRemovePath(recoveryPath);
  await maybeRemovePath(destProfilePath);
});
