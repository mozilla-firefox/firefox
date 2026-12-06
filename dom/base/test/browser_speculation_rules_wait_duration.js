"use strict";

const BASE = "https://example.com/browser/dom/base/test/";
const TARGET_SJS = `${BASE}file_pageload_prefetch_target.sjs`;

function waited(label) {
  return (
    Glean.speculationRules.prefetchWaitDuration[label]?.testGetValue()?.count ??
    0
  );
}

// Opens a source page whose rules prefetch target, waits until that prefetch
// is in flight, then navigates the tab to target so the navigation has to
// wait for the record.
async function navigateWithPrefetchInFlight(target) {
  const requested = TestUtils.topicObserved(
    "http-on-modify-request",
    subject => subject.QueryInterface(Ci.nsIHttpChannel).URI.spec === target
  );
  const url = `${BASE}file_pageload_prefetch_source.html?target=${encodeURIComponent(target)}`;
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    url,
    waitForLoad: true,
  });
  await requested;
  BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, target);
  return tab;
}

async function assertSingleLabel(label) {
  await TestUtils.waitForCondition(
    () => waited(label) === 1,
    `The wait is reported once under ${label}.`
  );
  for (const other of ["matched", "timed_out", "prefetch_unusable"]) {
    if (other !== label) {
      Assert.equal(waited(other), 0, `It is not also counted as ${other}.`);
    }
  }
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["dom.speculation_rules.enabled", true],
      ["dom.speculation_rules.wait_timeout_immediate_ms", 10000],
    ],
  });
});

add_task(async function test_completed_prefetch_counts_as_matched() {
  Services.fog.testResetFOG();

  const target = `${TARGET_SJS}?v=matched-${Date.now()}&slow=2000`;
  const tab = await navigateWithPrefetchInFlight(target);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, target);

  await assertSingleLabel("matched");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_slow_prefetch_counts_as_timed_out() {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.speculation_rules.wait_timeout_immediate_ms", 100]],
  });
  Services.fog.testResetFOG();

  // The response is held back for longer than the test runs; the navigation
  // falls back to the network, so the load is not awaited.
  const target = `${TARGET_SJS}?v=timedout-${Date.now()}&slow=90000`;
  const tab = await navigateWithPrefetchInFlight(target);

  await assertSingleLabel("timed_out");
  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_failed_prefetch_counts_as_unusable() {
  Services.fog.testResetFOG();

  // The 503 completes the record as unusable, which resolves the waiter well
  // before the 10s timeout.
  const target = `${TARGET_SJS}?v=unusable-${Date.now()}&slow=2000&status=503`;
  const tab = await navigateWithPrefetchInFlight(target);

  await assertSingleLabel("prefetch_unusable");
  BrowserTestUtils.removeTab(tab);
});
