/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { UrlClassifierTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/UrlClassifierTestUtils.sys.mjs"
);

const TRACKER_PATTERN = "*://tracking.example.org/*";
const TRACKER_PAGE = "https://tracking.example.org/" + TEST_PATH + "page.html";
const THIRD_PARTY_PAGE = "https://example.net/" + TEST_PATH + "page.html";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["privacy.trackingprotection.annotate_channels", true],
      ["urlclassifier.trackingAnnotationTable", "tracking-test-digest256"],
      ["privacy.trackingprotection.allow_list.baseline.enabled", true],
      ["privacy.trackingprotection.allow_list.convenience.enabled", true],
    ],
  });

  await UrlClassifierTestUtils.addTestTrackers();
});

function popupIsTracker(popupBrowser) {
  return SpecialPowers.spawn(popupBrowser, [], function () {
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

// Runs aSource as a script of the page in aTarget, so that the loads it starts
// are triggered by the page rather than by the test.
function runInPage(target, source) {
  return SpecialPowers.spawn(target, [source], function (src) {
    let script = content.document.createElement("script");
    script.textContent = src;
    content.document.body.appendChild(script);
  });
}

// Opens the popup by navigating straight to the tracker URL.
function openPopupDirectly(target) {
  return runInPage(
    target,
    `window.open(${JSON.stringify(TRACKER_PAGE)}, "TrackerPopup");`
  );
}

// Opens an about:blank popup first and only then navigates it to the tracker
// URL, so that the top-level document is still about:blank when the tracker
// load gets classified.
function openPopupViaAboutBlank(target) {
  return runInPage(
    target,
    `let popup = window.open("about:blank", "TrackerPopup");
     popup.location.href = ${JSON.stringify(TRACKER_PAGE)};`
  );
}

// Like openPopupViaAboutBlank, but navigates the popup from the test, so that
// the load isn't triggered by a web page and the top-level URI has to come from
// the about:blank document's principal.
function openPopupViaAboutBlankFromTest(target) {
  return SpecialPowers.spawn(target, [TRACKER_PAGE], function (url) {
    let popup = content.window.open("about:blank", "TrackerPopup");
    popup.location.href = url;
  });
}

// The popup inherits the opaque origin of the sandboxed iframe.
function openPopupFromSandboxedIframe(browser) {
  return SpecialPowers.spawn(browser, [TRACKER_PAGE], function (url) {
    let iframe = content.document.createElement("iframe");
    iframe.sandbox = "allow-scripts allow-popups";
    iframe.srcdoc = `<script>
      let popup = window.open("about:blank", "TrackerPopup");
      popup.location.href = ${JSON.stringify(url)};
    <\/script>`;
    content.document.body.appendChild(iframe);
  });
}

// The popup inherits the origin of the third-party iframe, not the origin of
// the top-level opener.
async function openPopupFromThirdPartyIframe(browser) {
  await SpecialPowers.spawn(browser, [THIRD_PARTY_PAGE], async function (url) {
    let iframe = content.document.createElement("iframe");
    iframe.src = url;
    await new Promise(resolve => {
      iframe.addEventListener("load", resolve, { once: true });
      content.document.body.appendChild(iframe);
    });
  });

  await openPopupViaAboutBlank(browser.browsingContext.children[0]);
}

async function checkPopupClassification({ openPopup, expectTracker, message }) {
  await BrowserTestUtils.withNewTab(TEST_PAGE, async function (browser) {
    let popupPromise = BrowserTestUtils.waitForNewTab(
      gBrowser,
      TRACKER_PAGE,
      true
    );

    await openPopup(browser);

    let popupTab = await popupPromise;

    Assert.equal(
      popupTab.linkedBrowser.currentURI.spec,
      TRACKER_PAGE,
      "Popup tab should be navigated to the expected tracker URL"
    );

    Assert.equal(
      await popupIsTracker(popupTab.linkedBrowser),
      expectTracker,
      message
    );

    BrowserTestUtils.removeTab(popupTab);
  });
}

add_task(async function test_popup_tracker_classification() {
  await checkPopupClassification({
    openPopup: openPopupDirectly,
    expectTracker: true,
    message: "Popup opened directly should be classified as a tracker",
  });
});

add_task(async function test_popup_tracker_classification_allowlisted() {
  await SpecialPowers.pushPrefEnv({
    set: [["urlclassifier.trackingAnnotationSkipURLs", TRACKER_PATTERN]],
  });

  await checkPopupClassification({
    openPopup: openPopupDirectly,
    expectTracker: false,
    message: "Globally skipped popup should not be classified as a tracker",
  });

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_popup_tracker_href_change_classification() {
  await checkPopupClassification({
    openPopup: openPopupViaAboutBlank,
    expectTracker: true,
    message: "Popup navigated from about:blank should be a tracker",
  });
});

add_task(
  async function test_popup_tracker_href_change_classification_allowlisted() {
    await SpecialPowers.pushPrefEnv({
      set: [["urlclassifier.trackingAnnotationSkipURLs", TRACKER_PATTERN]],
    });

    await checkPopupClassification({
      openPopup: openPopupViaAboutBlank,
      expectTracker: false,
      message: "Globally skipped popup should not be classified as a tracker",
    });

    await SpecialPowers.popPrefEnv();
  }
);

// The about:blank popup inherits the principal of its opener, so the exception
// for the opener's site applies.
add_task(async function test_popup_tracker_site_specific_exception() {
  await withSiteSpecificException(
    TRACKER_PATTERN,
    "*://example.com/*",
    async function () {
      await checkPopupClassification({
        openPopup: openPopupViaAboutBlank,
        expectTracker: false,
        message:
          "Popup opened by an exempted top-level site should not be a tracker",
      });
    }
  );
});

// A load that isn't triggered by a web page falls back to the about:blank
// document's principal.
add_task(async function test_popup_tracker_site_specific_exception_from_test() {
  await withSiteSpecificException(
    TRACKER_PATTERN,
    "*://example.com/*",
    async function () {
      await checkPopupClassification({
        openPopup: openPopupViaAboutBlankFromTest,
        expectTracker: false,
        message:
          "Popup navigated by the test should use the about:blank " +
          "document's principal for the exception",
      });
    }
  );
});

// A sandboxed popup has an opaque origin, so no top-level site can be derived
// and the exception must not apply.
add_task(async function test_popup_tracker_sandboxed_iframe() {
  await withSiteSpecificException(
    TRACKER_PATTERN,
    "*://example.com/*",
    async function () {
      await checkPopupClassification({
        openPopup: openPopupFromSandboxedIframe,
        expectTracker: true,
        message: "Popup with an opaque origin should still be a tracker",
      });
    }
  );
});

// The popup inherits the third-party iframe's origin, so the exception has to
// be keyed on that origin rather than on the opener's top-level site.
add_task(async function test_popup_tracker_third_party_iframe() {
  await withSiteSpecificException(
    TRACKER_PATTERN,
    "*://example.com/*",
    async function () {
      await checkPopupClassification({
        openPopup: openPopupFromThirdPartyIframe,
        expectTracker: true,
        message:
          "Popup opened by a third-party iframe should not use the opener's " +
          "top-level site for the exception",
      });
    }
  );

  await withSiteSpecificException(
    TRACKER_PATTERN,
    "*://example.net/*",
    async function () {
      await checkPopupClassification({
        openPopup: openPopupFromThirdPartyIframe,
        expectTracker: false,
        message:
          "Popup opened by an exempted third-party iframe should not be a tracker",
      });
    }
  );
});
