/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

/* Staging an update into a directory other than updated failure */

async function run_test() {
  if (!setupTestCommon()) {
    return;
  }
  const STATE_AFTER_RUNUPDATE = gIsServiceTest
    ? STATE_FAILED_SERVICE_INVALID_APPLYTO_DIR_STAGED_ERROR
    : STATE_FAILED_INVALID_APPLYTO_DIR_STAGED_ERROR;
  gTestFiles = gTestFilesCompleteSuccess;
  gTestDirs = gTestDirsCompleteSuccess;
  setTestFilesAndDirsForFailure();
  await setupUpdaterTest(FILE_COMPLETE_MAR, false);
  let path = getApplyDirFile("1").path;
  runUpdate(
    STATE_AFTER_RUNUPDATE,
    false,
    1,
    true,
    null,
    null,
    path,
    null,
    "-1"
  );
  await testPostUpdateProcessing();
  checkPostUpdateRunningFile(false);
  checkFilesAfterUpdateFailure(getApplyDirFile);
  if (gIsServiceTest) {
    // The invalid argument service tests launch the maintenance service
    // directly so the update.status file isn't copied from the secure log
    // directory to the patch directory.
    await waitForUpdateXMLFiles(true, false);
    await checkUpdateManager(STATE_PENDING_SVC, true, STATE_PENDING_SVC, 0, 0);
  } else {
    await waitForUpdateXMLFiles();
    await checkUpdateManager(
      STATE_NONE,
      false,
      STATE_FAILED,
      INVALID_APPLYTO_DIR_STAGED_ERROR,
      1
    );
  }

  await waitForFilesInUse();
}
