/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { UrlClassifierTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/UrlClassifierTestUtils.sys.mjs"
);

// tracking.example.org is in the annotation-only test table.
const TRACKER_DOMAIN = "https://tracking.example.org/";
const TRACKER_PAGE = TRACKER_DOMAIN + TEST_PATH + "page.html";
const TRACKER_IMAGE = TRACKER_DOMAIN + TEST_PATH + "raptor.jpg";

add_setup(async function () {
  await UrlClassifierTestUtils.addTestTrackers();
  registerCleanupFunction(async function () {
    await UrlClassifierTestUtils.cleanupTestTrackers();
  });

  await SpecialPowers.pushPrefEnv({
    set: [
      ["privacy.trackingprotection.enabled", true],
      ["privacy.trackingprotection.annotate_channels", true],
    ],
  });
});

function getDocumentClassification(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    let channel = content.docShell.currentDocumentChannel.QueryInterface(
      Ci.nsIClassifiedChannel
    );
    return {
      documentURI: content.document.documentURI,
      firstParty: channel.firstPartyClassificationFlags,
      thirdParty: channel.thirdPartyClassificationFlags,
    };
  });
}

// Resolves with the classification flags of the parent-process channel whose
// URL starts with urlPrefix, once that channel stops.
function waitForChannelClassification(urlPrefix) {
  return new Promise(resolve => {
    let observer = subject => {
      let channel = subject.QueryInterface(Ci.nsIHttpChannel);
      if (!channel.URI.spec.startsWith(urlPrefix)) {
        return;
      }
      Services.obs.removeObserver(observer, "http-on-stop-request");
      let classified = channel.QueryInterface(Ci.nsIClassifiedChannel);
      resolve({
        firstParty: classified.firstPartyClassificationFlags,
        thirdParty: classified.thirdPartyClassificationFlags,
      });
    };
    Services.obs.addObserver(observer, "http-on-stop-request");
  });
}

add_task(async function test_top_level_tracker_classified() {
  await BrowserTestUtils.withNewTab(TRACKER_PAGE, async function (browser) {
    let classification = await getDocumentClassification(browser);
    is(
      classification.documentURI,
      TRACKER_PAGE,
      "The top-level load of a tracker completes"
    );
    ok(
      classification.firstParty & Ci.nsIClassifiedChannel.CLASSIFIED_TRACKING,
      "The document channel carries the first-party tracking flag"
    );
    is(
      classification.thirdParty,
      0,
      "The document channel carries no third-party flags"
    );
  });
});

add_task(async function test_same_site_tracker_subresource_not_classified() {
  await BrowserTestUtils.withNewTab(TRACKER_PAGE, async function (browser) {
    let classified = waitForChannelClassification(TRACKER_IMAGE);
    ok(await loadImage(browser, TRACKER_IMAGE), "The same-site image loads");

    let classification = await classified;
    is(
      classification.firstParty,
      0,
      "The same-site image channel carries no first-party flags"
    );
    is(
      classification.thirdParty,
      0,
      "The same-site image channel carries no third-party flags"
    );
  });
});

add_task(async function test_third_party_tracker_subresource_classified() {
  await BrowserTestUtils.withNewTab(TEST_PAGE, async function (browser) {
    let classified = waitForChannelClassification(TRACKER_IMAGE);
    ok(await loadImage(browser, TRACKER_IMAGE), "The third-party image loads");

    let classification = await classified;
    is(
      classification.firstParty,
      0,
      "The third-party image channel carries no first-party flags"
    );
    ok(
      classification.thirdParty & Ci.nsIClassifiedChannel.CLASSIFIED_TRACKING,
      "The third-party image channel carries the third-party tracking flag"
    );
  });
});
