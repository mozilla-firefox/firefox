"use strict";

/**
 * Test that the profiler marker for the `playing` event is named after the
 * event.
 */

const { ProfilerTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/ProfilerTestUtils.sys.mjs"
);

registerCleanupFunction(async () => {
  if (Services.profiler.IsActive()) {
    await Services.profiler.StopProfiler();
  }
});

add_task(async function test_playing_marker_name() {
  const tab = await openTab();
  await loadVideo(tab);

  await ProfilerTestUtils.startProfilerForMarkerTests();

  const contentPid = await SpecialPowers.spawn(
    tab.linkedBrowser,
    [],
    async () => {
      const video = content.document.getElementById("media");
      const playing = ContentTaskUtils.waitForEvent(video, "playing");
      await video.play();
      await playing;
      return Services.appinfo.processID;
    }
  );

  const profile = await ProfilerTestUtils.stopNowAndGetProfile();
  const contentProcess = profile.processes.find(
    p => p.threads[0]?.pid == contentPid
  );
  Assert.ok(contentProcess, "Found the content process in the profile");

  const markerNames = ProfilerTestUtils.getInflatedMarkerData(
    contentProcess.threads[0]
  ).map(m => m.name);

  Assert.equal(
    markerNames.filter(name => name == "playing").length,
    1,
    "There is one marker for the playing event"
  );
  Assert.ok(
    !markerNames.includes("unknown"),
    "No media event is recorded as unknown"
  );

  BrowserTestUtils.removeTab(tab);
});
