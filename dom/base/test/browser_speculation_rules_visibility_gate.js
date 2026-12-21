"use strict";

const BASE = "https://example.com/browser/dom/base/test/";
const SOURCE = `${BASE}file_pageload_prefetch_source.html`;
const TARGET_SJS = `${BASE}file_pageload_prefetch_target.sjs`;

function targetURL(token) {
  return `${TARGET_SJS}?v=${token}-${Date.now()}`;
}

function trackPrefetchRequest(target) {
  const observed = [];
  const observer = subject => {
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    if (channel.URI.spec === target) {
      observed.push(channel.URI.spec);
    }
  };
  Services.obs.addObserver(observer, "http-on-modify-request");
  return {
    observed,
    stop: () => Services.obs.removeObserver(observer, "http-on-modify-request"),
  };
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["dom.speculation_rules.enabled", true],
      ["dom.speculation_rules.gate_on_visibility", true],
    ],
  });
});

add_task(async function test_hidden_tab_defers_then_runs_on_visible() {
  const token = `hidden-then-visible-${Date.now()}`;
  const target = targetURL(token);
  const tracker = trackPrefetchRequest(target);
  registerCleanupFunction(tracker.stop);

  const url = `${SOURCE}?target=${encodeURIComponent(target)}`;
  const tab = BrowserTestUtils.addTab(gBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);

  Assert.equal(
    tab.linkedBrowser.docShellIsActive,
    false,
    "Newly opened background tab is inactive (document hidden)."
  );

  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 500));
  Assert.equal(
    tracker.observed.length,
    0,
    "No prefetch is issued while the document is hidden."
  );

  const requested = TestUtils.topicObserved(
    "http-on-stop-request",
    subject => subject.QueryInterface(Ci.nsIHttpChannel).URI.spec === target
  );
  await BrowserTestUtils.switchTab(gBrowser, tab);
  await requested;

  Assert.equal(
    tracker.observed.length,
    1,
    "Deferred prefetch runs once the tab becomes visible."
  );

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_deferred_hover_enactment_retried_on_visible() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["dom.speculation_rules.eager_hover_delay_ms", 60000],
      ["dom.speculation_rules.moderate_hover_delay_ms", 50],
    ],
  });

  const token = `deferred-hover-${Date.now()}`;
  const target = `${TARGET_SJS}?v=${token}`;
  const tracker = trackPrefetchRequest(target);
  registerCleanupFunction(tracker.stop);

  const params = new URLSearchParams({ target, eagerness: "moderate" });
  const url = `${BASE}file_speculation_rules_hover_source.html?${params}`;
  const tab = BrowserTestUtils.addTab(gBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);

  // Hover the link in the still-hidden tab, so the hover timer fires while
  // the document is hidden and the enactment is deferred with the hover link
  // still set.
  await BrowserTestUtils.synthesizeMouseAtCenter(
    "#link",
    { type: "mousemove" },
    tab.linkedBrowser
  );

  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 500));
  Assert.equal(
    tracker.observed.length,
    0,
    "No prefetch is issued while the hover timer fires in a hidden document."
  );

  const requested = TestUtils.topicObserved(
    "http-on-stop-request",
    subject => subject.QueryInterface(Ci.nsIHttpChannel).URI.spec === target
  );
  await BrowserTestUtils.switchTab(gBrowser, tab);
  await requested;

  Assert.equal(
    tracker.observed.length,
    1,
    "The deferred hover enactment is retried once the tab becomes visible."
  );

  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_candidates_removed_while_hidden_not_enacted() {
  const token = `stale-while-hidden-${Date.now()}`;
  const target = targetURL(token);
  const tracker = trackPrefetchRequest(target);
  registerCleanupFunction(tracker.stop);

  const url = `${SOURCE}?target=${encodeURIComponent(target)}`;
  const tab = BrowserTestUtils.addTab(gBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);

  // Remove the rule set while the document is still hidden, so the deferred
  // candidate is stale by the time the tab becomes visible.
  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    content.document.querySelector("script[type='speculationrules']").remove();
  });

  await BrowserTestUtils.switchTab(gBrowser, tab);

  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, 500));
  Assert.equal(
    tracker.observed.length,
    0,
    "A candidate whose rule set was removed while hidden is not enacted."
  );

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_gate_off_lets_hidden_tab_prefetch() {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.speculation_rules.gate_on_visibility", false]],
  });

  const token = `gate-off-${Date.now()}`;
  const target = targetURL(token);
  const requested = TestUtils.topicObserved(
    "http-on-stop-request",
    subject => subject.QueryInterface(Ci.nsIHttpChannel).URI.spec === target
  );

  const url = `${SOURCE}?target=${encodeURIComponent(target)}`;
  const tab = BrowserTestUtils.addTab(gBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);

  Assert.equal(
    tab.linkedBrowser.docShellIsActive,
    false,
    "Tab is still a background tab."
  );
  await requested;
  ok(true, "Prefetch runs from a hidden tab when the gate pref is off.");

  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});
