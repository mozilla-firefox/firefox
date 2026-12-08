/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Child processes send their profiles to the parent process in shared memory.
// Check that it is freed once the profile has been gathered, instead of staying
// mapped until the child process exits.

async function getShmemMapped(pid) {
  const memoryReporterManager = Cc[
    "@mozilla.org/memory-reporter-manager;1"
  ].getService(Ci.nsIMemoryReporterManager);
  let shmemMapped;
  await new Promise(resolve => {
    memoryReporterManager.getReports(
      (process, path, kind, units, amount) => {
        if (path == "shmem-mapped" && process.endsWith(`(pid ${pid})`)) {
          shmemMapped = amount;
        }
      },
      null,
      resolve,
      null,
      /* anonymize */ false
    );
  });
  Assert.equal(typeof shmemMapped, "number", `Got shmem-mapped of ${pid}`);
  return shmemMapped;
}

add_task(async function browser_test_profile_capture_shared_memory() {
  await ProfilerTestUtils.assertProfilerInactive();

  info("Open a tab with single_frame.html in it.");
  const url = BASE_URL_HTTPS + "single_frame.html";
  await BrowserTestUtils.withNewTab(url, async function (contentBrowser) {
    const contentPid = await SpecialPowers.spawn(contentBrowser, [], () => {
      return Services.appinfo.processID;
    });
    const shmemMappedBefore = await getShmemMapped(contentPid);

    const CAPTURES = 3;
    let contentProfilesLength = 0;
    for (let i = 0; i < CAPTURES; i++) {
      await ProfilerTestUtils.startProfiler({ features: ["nostacksampling"] });

      info("Add markers, to make the profile of the content process big.");
      await SpecialPowers.spawn(contentBrowser, [], () => {
        for (let j = 0; j < 20000; j++) {
          content.performance.mark(`Marker number ${j} of this profile`);
        }
        content.performance.clearMarks();
      });

      const profile = await ProfilerTestUtils.stopNowAndGetProfile();
      const contentProcess = profile.processes.find(
        p => p.threads[0].pid == contentPid
      );
      Assert.ok(contentProcess, "Got the profile of the content process");
      contentProfilesLength += JSON.stringify(contentProcess).length;
    }

    const shmemMappedGrowth =
      (await getShmemMapped(contentPid)) - shmemMappedBefore;
    info(
      `The content process sent ${contentProfilesLength} bytes of profiles, ` +
        `its shared memory grew by ${shmemMappedGrowth} bytes.`
    );
    Assert.less(
      shmemMappedGrowth,
      contentProfilesLength / 2,
      "The shared memory of the content process profiles has been freed"
    );
  });
});
