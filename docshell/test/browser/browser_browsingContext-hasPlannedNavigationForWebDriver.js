/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The cache header keeps the entry from expiring, which would prevent a reload
// from restoring its frames.
const TOP_URL =
  "https://example.com/document-builder.sjs?headers=Cache-Control:max-age=3600&html=" +
  encodeURIComponent('<iframe id="frame"></iframe>');
const OTHER_URL = "https://example.com/document-builder.sjs?html=other";
const FRAME_URL = "https://example.org/document-builder.sjs?html=frame";

async function navigateChildFrame(browser, url) {
  await SpecialPowers.spawn(browser, [url], async frameURL => {
    const frame = content.document.getElementById("frame");
    const loaded = ContentTaskUtils.waitForEvent(frame, "load");
    frame.contentWindow.location = frameURL;
    await loaded;
  });
}

async function goAwayAndBack(browser) {
  let loaded = BrowserTestUtils.browserLoaded(browser, false, OTHER_URL);
  BrowserTestUtils.startLoadingURIString(browser, OTHER_URL);
  await loaded;

  loaded = BrowserTestUtils.browserLoaded(browser, false, TOP_URL);
  browser.goBack();
  await loaded;
}

async function reload(browser) {
  const loaded = BrowserTestUtils.browserLoaded(browser, false, TOP_URL);
  browser.reload();
  await loaded;
}

function assertFrameRecreated(browser, previousFrameId) {
  const frame = browser.browsingContext.children[0];
  isnot(frame.id, previousFrameId, "The frame wasn't bfcached");
  return frame;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.sessionhistory.max_total_viewers", 0]],
  });
});

add_task(async function test_frame_with_whitespace_src() {
  for (const loading of ["eager", "lazy"]) {
    // The spacer keeps a lazy frame out of the viewport, so it doesn't load.
    const url =
      "https://example.com/document-builder.sjs?html=" +
      encodeURIComponent(
        `<div style="height: 200vh"></div><iframe src=" " loading="${loading}"></iframe>`
      );
    await BrowserTestUtils.withNewTab(url, async browser => {
      ok(
        !browser.browsingContext.children[0].hasPlannedNavigationForWebDriver,
        `A ${loading} frame with a whitespace src has no planned navigation`
      );
    });
  }
});

add_task(async function test_frame_restored_by_history_navigation() {
  await BrowserTestUtils.withNewTab(TOP_URL, async browser => {
    const initialFrame = browser.browsingContext.children[0];
    ok(
      !initialFrame.hasPlannedNavigationForWebDriver,
      "A frame without src has no planned navigation"
    );

    await navigateChildFrame(browser, FRAME_URL);
    await goAwayAndBack(browser);

    const frame = assertFrameRecreated(browser, initialFrame.id);
    is(frame.currentURI.spec, FRAME_URL, "The frame was restored from history");
    ok(
      frame.hasPlannedNavigationForWebDriver,
      "A frame restored from history has a planned navigation"
    );
  });
});

add_task(async function test_frame_without_entry_on_history_navigation() {
  await BrowserTestUtils.withNewTab(TOP_URL, async browser => {
    const initialFrame = browser.browsingContext.children[0];

    await goAwayAndBack(browser);

    const frame = assertFrameRecreated(browser, initialFrame.id);
    is(frame.currentURI.spec, "about:blank", "The frame stayed on about:blank");
    ok(
      !frame.hasPlannedNavigationForWebDriver,
      "A frame without a history entry has no planned navigation"
    );
  });
});

add_task(async function test_frame_restored_by_reload() {
  await SpecialPowers.pushPrefEnv({
    set: [["docshell.shistory.restoreSubframesOnReload", true]],
  });

  await BrowserTestUtils.withNewTab(TOP_URL, async browser => {
    const initialFrame = browser.browsingContext.children[0];

    await navigateChildFrame(browser, FRAME_URL);
    await reload(browser);

    const frame = assertFrameRecreated(browser, initialFrame.id);
    is(frame.currentURI.spec, FRAME_URL, "The frame was restored on reload");
    ok(
      frame.hasPlannedNavigationForWebDriver,
      "A frame restored on reload has a planned navigation"
    );
  });

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_frame_not_restored_by_reload() {
  await SpecialPowers.pushPrefEnv({
    set: [["docshell.shistory.restoreSubframesOnReload", false]],
  });

  await BrowserTestUtils.withNewTab(TOP_URL, async browser => {
    const initialFrame = browser.browsingContext.children[0];

    await navigateChildFrame(browser, FRAME_URL);
    await reload(browser);

    const frame = assertFrameRecreated(browser, initialFrame.id);
    is(frame.currentURI.spec, "about:blank", "The frame was not restored");
    ok(
      !frame.hasPlannedNavigationForWebDriver,
      "A frame which is not restored on reload has no planned navigation"
    );
  });

  await SpecialPowers.popPrefEnv();
});
