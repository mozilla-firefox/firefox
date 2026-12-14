/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { UrlClassifierTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/UrlClassifierTestUtils.sys.mjs"
);

const TRACKER_PATTERN = "*://tracking.example.org/*";
const TRACKER_PAGE =
  "https://tracking.example.org/" + TEST_PATH + "cacheable_page.sjs";
const THIRD_PARTY_PAGE = "https://example.net/" + TEST_PATH + "page.html";
// Same-origin with the tracker, as cross-origin prefetches are blocked by
// OpaqueResponseBlocking.
const TRACKER_ORIGIN_PAGE =
  "https://tracking.example.org/" + TEST_PATH + "page.html";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["privacy.trackingprotection.annotate_channels", true],
      ["privacy.trackingprotection.defer_annotation.enabled", true],
      ["urlclassifier.trackingAnnotationTable", "tracking-test-digest256"],
      [
        "network.cookie.cookieBehavior",
        Ci.nsICookieService.BEHAVIOR_REJECT_TRACKER_AND_PARTITION_FOREIGN,
      ],
      ["dom.speculation_rules.enabled", true],
      ["privacy.trackingprotection.allow_list.baseline.enabled", true],
      ["privacy.trackingprotection.allow_list.convenience.enabled", true],
      ["dom.security.framebusting_intervention.enabled", false],
    ],
  });

  await UrlClassifierTestUtils.addTestTrackers();
  registerCleanupFunction(async function () {
    await UrlClassifierTestUtils.cleanupTestTrackers();
  });
});

// Records the tracking flags of the document load of aURL when it starts, and
// whether its response came from the network or from the cache.
function observeDocumentLoad(aURL) {
  let result = { modifyFlags: null, fromCache: null };
  let topics = [
    "http-on-modify-request",
    "http-on-examine-response",
    "http-on-examine-cached-response",
  ];
  function observer(subject, topic) {
    let channel = subject.QueryInterface(Ci.nsIHttpChannel);
    if (
      channel.URI.spec != aURL ||
      channel.loadInfo.externalContentPolicyType !=
        Ci.nsIContentPolicy.TYPE_DOCUMENT
    ) {
      return;
    }
    if (topic == "http-on-modify-request") {
      result.modifyFlags = subject.QueryInterface(
        Ci.nsIClassifiedChannel
      ).firstPartyClassificationFlags;
    } else {
      result.fromCache = topic == "http-on-examine-cached-response";
    }
  }
  for (let topic of topics) {
    Services.obs.addObserver(observer, topic);
  }
  result.stop = () => {
    for (let topic of topics) {
      Services.obs.removeObserver(observer, topic);
    }
  };
  return result;
}

function documentIsTracker(aBrowser) {
  return SpecialPowers.spawn(aBrowser, [], function () {
    const channel = SpecialPowers.wrap(content).docShell.currentDocumentChannel;
    if (!channel) {
      return false;
    }
    const flags = channel.QueryInterface(
      Ci.nsIClassifiedChannel
    ).firstPartyClassificationFlags;
    return Boolean(flags & Ci.nsIClassifiedChannel.CLASSIFIED_TRACKING);
  });
}

// Navigates from a script of the page, so that the page is the triggering
// principal of the load rather than the test.
async function navigateFromContent(aBrowser, aURL) {
  let loaded = BrowserTestUtils.browserLoaded(aBrowser, false, aURL);
  await SpecialPowers.spawn(aBrowser, [aURL], url => {
    let script = content.document.createElement("script");
    script.textContent = `location.href = ${JSON.stringify(url)};`;
    content.document.body.appendChild(script);
  });
  await loaded;
}

async function checkTopLevelLoad(aBrowser, aURL, aExpectFromCache) {
  let observed = observeDocumentLoad(aURL);
  await navigateFromContent(aBrowser, aURL);
  observed.stop();

  isnot(
    observed.modifyFlags,
    null,
    "http-on-modify-request should be observed for the document load"
  );
  is(
    observed.fromCache,
    aExpectFromCache,
    `Document load should ${aExpectFromCache ? "" : "not "}come from the cache`
  );
  is(
    observed.modifyFlags & Ci.nsIClassifiedChannel.CLASSIFIED_TRACKING,
    0,
    "Annotation should be deferred past http-on-modify-request"
  );
  ok(
    await documentIsTracker(aBrowser),
    "Committed document should be classified as a first-party tracker"
  );
}

add_task(async function test_top_level_network_and_cache() {
  let url = TRACKER_PAGE + "?cache=" + Math.random();
  await BrowserTestUtils.withNewTab(TEST_PAGE, async function (browser) {
    await checkTopLevelLoad(browser, url, false);

    await navigateFromContent(browser, TEST_PAGE);
    await checkTopLevelLoad(browser, url, true);
  });
});

add_task(async function test_top_level_prefetch_activation() {
  let url = TRACKER_PAGE + "?prefetch=" + Math.random();
  await BrowserTestUtils.withNewTab(
    TRACKER_ORIGIN_PAGE,
    async function (browser) {
      let prefetched = TestUtils.topicObserved(
        "http-on-stop-request",
        subject => subject.QueryInterface(Ci.nsIHttpChannel).URI.spec == url
      );
      await SpecialPowers.spawn(browser, [url], prefetchURL => {
        let script = content.document.createElement("script");
        script.type = "speculationrules";
        script.textContent = JSON.stringify({
          prefetch: [{ source: "list", urls: [prefetchURL] }],
        });
        content.document.head.appendChild(script);
      });
      await prefetched;

      await checkTopLevelLoad(browser, url, true);

      let deliveryType = await SpecialPowers.spawn(
        browser,
        [],
        () => content.performance.getEntriesByType("navigation")[0].deliveryType
      );
      is(
        deliveryType,
        "navigational-prefetch",
        "Navigation should be activated from the prefetch"
      );
    }
  );
});

// The previous top-level document is example.com, but the load is triggered by
// the example.net iframe, so the exception has to be keyed on example.net.
add_task(async function test_top_level_load_from_third_party_iframe() {
  async function checkNavigationFromIframe(aExpectTracker, aMessage) {
    let url = TRACKER_PAGE + "?iframe=" + Math.random();
    await BrowserTestUtils.withNewTab(TEST_PAGE, async function (browser) {
      await SpecialPowers.spawn(browser, [THIRD_PARTY_PAGE], async src => {
        let iframe = content.document.createElement("iframe");
        iframe.src = src;
        await new Promise(resolve => {
          iframe.addEventListener("load", resolve, { once: true });
          content.document.body.appendChild(iframe);
        });
      });

      let loaded = BrowserTestUtils.browserLoaded(browser, false, url);
      await SpecialPowers.spawn(
        browser.browsingContext.children[0],
        [url],
        target => {
          let script = content.document.createElement("script");
          script.textContent = `top.location.href = ${JSON.stringify(target)};`;
          content.document.body.appendChild(script);
        }
      );
      await loaded;

      is(await documentIsTracker(browser), aExpectTracker, aMessage);
    });
  }

  await withSiteSpecificException(
    TRACKER_PATTERN,
    "*://example.com/*",
    async function () {
      await checkNavigationFromIframe(
        true,
        "The previous top-level site's exception should not apply"
      );
    }
  );

  await withSiteSpecificException(
    TRACKER_PATTERN,
    "*://example.net/*",
    async function () {
      await checkNavigationFromIframe(
        false,
        "The triggering site's exception should apply"
      );
    }
  );
});
