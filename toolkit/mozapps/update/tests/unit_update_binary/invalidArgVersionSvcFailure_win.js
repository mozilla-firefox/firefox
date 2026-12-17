/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

/* Unsupported argument format or format that the updater does not read failure */

async function run_test() {
  if (!setupTestCommon()) {
    return;
  }
  gTestFiles = gTestFilesCompleteSuccess;
  gTestDirs = gTestDirsCompleteSuccess;
  setTestFilesAndDirsForFailure();
  await setupUpdaterTest(FILE_COMPLETE_MAR, false);
  copyFileToTestAppDir(FILE_MAINTENANCE_SERVICE_BIN, DIR_MACOS);
  copyFileToTestAppDir(FILE_MAINTENANCE_SERVICE_INSTALLER_BIN, DIR_MACOS);
  gUpdateBin = _copyTestUpdaterToBinDir();

  let patchDir = getUpdateDirFile(DIR_PATCH).path;
  let applyDir = getApplyDirFile().path;
  // The version 1 argument format looks like
  // updater patch-dir apply-to-dir wait-pid ...
  // The version 2 argument format looks like
  // updater patch-dir install-dir apply-to-dir [wait-pid ...]
  for (let args of [
    [patchDir, applyDir, "0"],
    [patchDir, applyDir, applyDir, "0"],
  ]) {
    let exitValue = runTestHelperSync([
      "launch-service",
      gUpdateBin.path,
      ...args,
    ]);
    Assert.equal(exitValue, 0, "the helper process exit value should be 0");
    Assert.equal(
      readSecureStatusFile(),
      STATE_FAILED_SERVICE_INVALID_ARG_VERSION_ERROR,
      "the secure update status" + MSG_SHOULD_EQUAL
    );
  }
  checkFilesAfterUpdateFailure(getApplyDirFile);
  await waitForFilesInUse();
}
