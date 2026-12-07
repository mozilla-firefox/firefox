/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

const { BitsError } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/bitsdownload/Bits.sys.mjs"
);

add_setup(async function () {
  Services.prefs.setBoolPref(PREF_APP_UPDATE_BITS_ENABLED, true);
  start_httpserver();
  setupTestCommon();
  await initUpdateService();
});

async function runBitsadmin(args) {
  let bitsadmin = Services.dirsvc.get("SysD", Ci.nsIFile);
  bitsadmin.append("bitsadmin.exe");
  let proc = await Subprocess.call({
    command: bitsadmin.path,
    arguments: args,
    stderr: "stdout",
  });
  let output = "";
  let chunk;
  while ((chunk = await proc.stdout.readString())) {
    output += chunk;
  }
  let { exitCode } = await proc.wait();
  return { exitCode, output };
}

async function leaveJobBehind() {
  let jobName =
    "MozillaUpdate " + Services.dirsvc.get("UpdRootD", Ci.nsIFile).leafName;
  let { exitCode, output } = await runBitsadmin(["/create", jobName]);
  Assert.equal(exitCode, 0, `bitsadmin created a job: ${output}`);
  let bitsId = output.match(/\{[0-9A-F-]{36}\}/i)?.[0];
  Assert.ok(bitsId, `bitsadmin printed the job ID: ${output}`);
  return bitsId;
}

async function cancelIfPresent(bitsId) {
  try {
    let request = await connectToBitsMarDownload(bitsId);
    await request.cancelAsync();
    request.shutdown();
  } catch (error) {
    if (
      !(error instanceof BitsError) ||
      error.type != Ci.nsIBits.ERROR_TYPE_BITS_JOB_NOT_FOUND
    ) {
      throw error;
    }
  }
}

add_task(async function test_cleanupOnStart() {
  let orphanId = await leaveJobBehind();
  let request = await startBitsMarDownload(gURLData + gHTTPHandlerPath);
  try {
    await Assert.rejects(
      connectToBitsMarDownload(orphanId),
      error =>
        error instanceof BitsError &&
        error.type == Ci.nsIBits.ERROR_TYPE_BITS_JOB_NOT_FOUND,
      "Starting a download cancels the job left behind"
    );
  } finally {
    await request.cancelAsync();
    request.shutdown();
    await cancelIfPresent(orphanId);
  }
});

add_task(async function teardown() {
  stop_httpserver(doTestFinish);
});
