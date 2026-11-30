"use strict";

const BASE = "https://example.com/browser/dom/base/test/";
const SOURCE = `${BASE}file_pageload_prefetch_source.html`;
const TARGET_SJS = `${BASE}file_pageload_prefetch_target.sjs`;

function targetURL(token) {
  return `${TARGET_SJS}?v=${token}-${Date.now()}`;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.speculation_rules.enabled", true]],
  });
});

add_task(async function test_prefetch_disabled_by_network_prefetch_next() {
  await SpecialPowers.pushPrefEnv({
    set: [["network.prefetch-next", false]],
  });

  const token = `disabled-${Date.now()}`;
  const target = targetURL(token);
  const observed = [];
  const observer = subject => {
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    if (channel.URI.spec === target) {
      observed.push(channel.URI.spec);
    }
  };
  Services.obs.addObserver(observer, "http-on-modify-request");

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    url: `${SOURCE}?target=${encodeURIComponent(target)}`,
    waitForLoad: true,
  });
  BrowserTestUtils.removeTab(tab);

  // With the pref restored, run the identical scenario against a control
  // URL. Its request proves the speculation rules pipeline processes such
  // pages end to end, so the disabled target's silence is meaningful.
  await SpecialPowers.popPrefEnv();
  const control = targetURL(`control-${Date.now()}`);
  const controlRequested = TestUtils.topicObserved(
    "http-on-stop-request",
    subject => subject.QueryInterface(Ci.nsIHttpChannel).URI.spec === control
  );
  const controlTab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    url: `${SOURCE}?target=${encodeURIComponent(control)}`,
    waitForLoad: true,
  });
  await controlRequested;

  Assert.equal(
    observed.length,
    0,
    "No prefetch request is issued when network.prefetch-next is false."
  );

  Services.obs.removeObserver(observer, "http-on-modify-request");
  BrowserTestUtils.removeTab(controlTab);
});

add_task(async function test_prefetch_enabled_by_default() {
  const token = `enabled-${Date.now()}`;
  const target = targetURL(token);
  const requested = TestUtils.topicObserved(
    "http-on-stop-request",
    subject => subject.QueryInterface(Ci.nsIHttpChannel).URI.spec === target
  );

  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    url: `${SOURCE}?target=${encodeURIComponent(target)}`,
    waitForLoad: true,
  });
  const [channel] = await requested;
  Assert.equal(
    channel.QueryInterface(Ci.nsIHttpChannel).URI.spec,
    target,
    "The prefetch runs when network.prefetch-next is true (the default)."
  );

  BrowserTestUtils.removeTab(tab);
});
