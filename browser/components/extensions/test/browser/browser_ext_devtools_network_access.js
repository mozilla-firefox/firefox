"use strict";

const { setEnterpriseGuards } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionPermissions.sys.mjs"
);

loadTestSubscript("head_devtools.js");

// devtools_page script of an extension that is guarded from all URLs.
async function devtools_page_restricted_from_all() {
  browser.devtools.network.onRequestFinished.addListener(request => {
    browser.test.fail(`Unexpected onRequestFinished: ${request.request.url}`);
  });
  browser.test.onMessage.addListener(async msg => {
    browser.test.assertEq("getHAR", msg, "Expected msg");
    const harLog = await browser.devtools.network.getHAR();
    browser.test.sendMessage(
      "getHAR:done",
      harLog.entries.map(entry => entry.request.url)
    );
  });
  browser.test.sendMessage("devtools-page-loaded");
}

// devtools_page script of extension that is initially allowed access to a
// domain, which is revoked later.
async function devtools_page_with_temporary_restriction() {
  // Expected request.getContent() for dummy.txt:
  const DUMMY_CONTENT = ["Dummy file content\n", "text/plain"];

  let lastRequest;
  browser.devtools.network.onRequestFinished.addListener(request => {
    if (request.request.url.includes("file_dummy.txt")) {
      browser.test.assertTrue(!lastRequest, "Should be only dummy request");
      lastRequest = request;
      // Sanity check that getContent works now.
      request.getContent().then(res => {
        browser.test.assertDeepEq(DUMMY_CONTENT, res, "getContent() for dummy");
        // Notify caller, which will restrict access and send a message to
        // continue with the "getContent_after_restrict" check below.
        browser.test.sendMessage("dummy_request_seen");
      });
    }
  });
  browser.test.onMessage.addListener(async msg => {
    if (msg === "getContent_after_restrict") {
      await browser.test.assertRejects(
        lastRequest.getContent(),
        "Response no longer available",
        "request.getContent() fails when access is restricted"
      );
    } else if (msg === "getContent_after_unrestrict") {
      browser.test.assertDeepEq(
        DUMMY_CONTENT,
        await lastRequest.getContent(),
        "request.getContent() succeeds after lifting restriction"
      );
    } else if (msg === "getContent_after_clear") {
      await browser.test.assertRejects(
        lastRequest.getContent(),
        "Response no longer available",
        "request.getContent() fails when resource is cleared"
      );
    }
    browser.test.sendMessage(`${msg}:done`);
  });
  browser.test.sendMessage("devtools-page-loaded");
}

// Tests that guards are enforced for:
// - devtools.network.getHAR()
// - devtools.network.onRequestFinished
// - devtools.network.Request.getContent() (Request from onRequestFinished).
add_task(async function test_devtools_network_guarded_domains() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "https://example.com/"
  );
  const extensionWithGuards = ExtensionTestUtils.loadExtension({
    manifest: { devtools_page: "devtools_page.html" },
    files: {
      "devtools_page.html": `<!DOCTYPE html><meta charset="utf-8">
        <script src="devtools_page.js"></script>`,
      "devtools_page.js": devtools_page_restricted_from_all,
    },
  });
  await extensionWithGuards.startup();
  let guardsForExtensionWithGuards = {
    [extensionWithGuards.id]: {
      runtime_blocked_hosts: ["<all_urls>"],
      runtime_allowed_hosts: [],
    },
  };
  setEnterpriseGuards(guardsForExtensionWithGuards);
  SimpleTest.registerCurrentTaskCleanupFunction(() => setEnterpriseGuards({}));

  const extension = ExtensionTestUtils.loadExtension({
    manifest: { devtools_page: "devtools_page.html" },
    files: {
      "devtools_page.html": `<!DOCTYPE html><meta charset="utf-8">
        <script src="devtools_page.js"></script>`,
      "devtools_page.js": devtools_page_with_temporary_restriction,
    },
  });
  await extension.startup();

  const toolbox = await openToolboxForTab(tab);
  info("Wait the devtools page load");
  await extension.awaitMessage("devtools-page-loaded");
  await extensionWithGuards.awaitMessage("devtools-page-loaded");

  // onRequestFinished.addListener is async because its registration depends on
  // calling getNetMonitorAPI() before registering a listener. So we query the
  // netMonitorAPI to see if the listener had really been added.
  const netMonitorAPI = await toolbox.getNetMonitorAPI();
  await TestUtils.waitForCondition(
    // NOTE: This resolves as soon as any listener has been registered, while
    // we register two in practice. That should not make a difference for this
    // test, because the async part (getNetMonitorAPI) completes quickly after
    // the first initialization.
    () => netMonitorAPI.hasRequestFinishedListeners(),
    "Wait for the extension onRequestFinished listener to be registered"
  );

  // devtools_page_with_temporary_restriction checks the response body.
  const DUMMY_URL =
    "https://example.com/browser/browser/components/extensions/test/browser/file_dummy.txt";
  await SpecialPowers.spawn(tab.linkedBrowser, [DUMMY_URL], async dummyUrl => {
    let res = await content.wrappedJSObject.fetch(dummyUrl);
    await res.text();
  });

  await extension.awaitMessage("dummy_request_seen");

  extensionWithGuards.sendMessage("getHAR");
  Assert.deepEqual(
    await extensionWithGuards.awaitMessage("getHAR:done"),
    [],
    "getHAR() has no entries when access is guarded"
  );

  setEnterpriseGuards({});
  extensionWithGuards.sendMessage("getHAR");
  Assert.deepEqual(
    await extensionWithGuards.awaitMessage("getHAR:done"),
    [DUMMY_URL],
    "getHAR() has the request after the guards are removed"
  );

  setEnterpriseGuards(guardsForExtensionWithGuards);
  extensionWithGuards.sendMessage("getHAR");
  Assert.deepEqual(
    await extensionWithGuards.awaitMessage("getHAR:done"),
    [],
    "getHAR() has no entries when the guards are restored"
  );

  setEnterpriseGuards({
    ...guardsForExtensionWithGuards,
    [extension.id]: {
      runtime_blocked_hosts: ["https://example.com/"], // Domain of tab.
      runtime_allowed_hosts: [],
    },
  });
  extension.sendMessage("getContent_after_restrict");
  await extension.awaitMessage("getContent_after_restrict:done");

  // Now verify that restoring the guards makes the data visible again...

  setEnterpriseGuards({});
  extension.sendMessage("getContent_after_unrestrict");
  await extension.awaitMessage("getContent_after_unrestrict:done");

  // ... but that clearing the underlying data triggers an expected error.

  // Note: this clears requests synchronously, so test is deterministic.
  netMonitorAPI.actions.clearRequests({ isExplicitClear: true });

  extension.sendMessage("getContent_after_clear");
  await extension.awaitMessage("getContent_after_clear:done");

  await closeToolboxForTab(tab);
  await extension.unload();
  await extensionWithGuards.unload();
  BrowserTestUtils.removeTab(tab);
});

// devtools_page script that reports the requests that it can see.
async function devtools_page_report_requests() {
  browser.devtools.network.onRequestFinished.addListener(request => {
    browser.test.sendMessage("requestFinished", request.request.url);
  });
  browser.test.onMessage.addListener(async msg => {
    browser.test.assertEq("getHAR", msg, "Expected msg");
    const harLog = await browser.devtools.network.getHAR();
    browser.test.sendMessage(
      "getHAR:done",
      harLog.entries.map(entry => entry.request.url)
    );
  });
  browser.test.sendMessage("devtools-page-loaded");
}

// Tests that the devtools.network APIs only expose requests whose URL and
// requesting document are both accessible.
add_task(async function test_devtools_network_per_request_access() {
  await SpecialPowers.pushPrefEnv({
    set: [["extensions.webextensions.restrictedDomains", "example.org"]],
  });
  const ALLOWED_PAGE =
    "https://example.com/browser/browser/components/extensions/test/browser/file_dummy.html";
  const RESTRICTED_PAGE = ALLOWED_PAGE.replace("example.com", "example.org");

  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    ALLOWED_PAGE
  );
  const extension = ExtensionTestUtils.loadExtension({
    manifest: { devtools_page: "devtools_page.html" },
    files: {
      "devtools_page.html": `<!DOCTYPE html><meta charset="utf-8">
        <script src="devtools_page.js"></script>`,
      "devtools_page.js": devtools_page_report_requests,
    },
  });
  const requestFinishedURLs = [];
  extension.onMessage("requestFinished", url => requestFinishedURLs.push(url));
  await extension.startup();

  const toolbox = await openToolboxForTab(tab);
  await extension.awaitMessage("devtools-page-loaded");
  const netMonitorAPI = await toolbox.getNetMonitorAPI();
  await TestUtils.waitForCondition(
    () => netMonitorAPI.hasRequestFinishedListeners(),
    "Wait for the extension onRequestFinished listener to be registered"
  );

  const frames = await SpecialPowers.spawn(
    tab.linkedBrowser,
    [ALLOWED_PAGE, RESTRICTED_PAGE],
    async (allowedPage, restrictedPage) => {
      async function addFrame(src, sandbox) {
        const iframe = content.document.createElement("iframe");
        if (sandbox) {
          iframe.sandbox = "allow-scripts";
        }
        iframe.src = src;
        await new Promise(resolve => {
          iframe.onload = resolve;
          content.document.body.append(iframe);
        });
        return iframe.browsingContext;
      }
      return {
        restricted: await addFrame(`${restrictedPage}?restricted_frame`),
        sandboxedAllowed: await addFrame(
          `${allowedPage}?sandboxed_allowed_frame`,
          true
        ),
        sandboxedRestricted: await addFrame(
          `${restrictedPage}?sandboxed_restricted_frame`,
          true
        ),
      };
    }
  );

  async function fetchFrom(browsingContext, url) {
    await SpecialPowers.spawn(browsingContext, [url], async url => {
      // The response does not matter (cross-origin fetch may be rejected).
      await content.wrappedJSObject.fetch(url).catch(() => {});
    });
  }
  await fetchFrom(tab.linkedBrowser, "https://example.com/?from_top");
  await fetchFrom(tab.linkedBrowser, "https://example.org/?to_restricted");
  await fetchFrom(
    frames.restricted,
    "https://example.com/?from_restricted_frame"
  );
  await fetchFrom(
    frames.sandboxedAllowed,
    "https://example.com/?from_sandboxed_allowed_frame"
  );
  await fetchFrom(
    frames.sandboxedRestricted,
    "https://example.com/?from_sandboxed_restricted_frame"
  );
  // Requested last, so that hidden requests would have been reported by the
  // time that this request is reported.
  await fetchFrom(tab.linkedBrowser, "https://example.com/?sentinel");

  // In request order, which is the order of getHAR entries.
  const visibleURLs = [
    `${ALLOWED_PAGE}?sandboxed_allowed_frame`,
    "https://example.com/?from_top",
    // Requested by a sandboxed frame, matched by its precursor (example.com).
    "https://example.com/?from_sandboxed_allowed_frame",
    "https://example.com/?sentinel",
  ];
  const hiddenURLs = [
    "https://example.org/?to_restricted",
    `${RESTRICTED_PAGE}?restricted_frame`,
    `${RESTRICTED_PAGE}?sandboxed_restricted_frame`,
    "https://example.com/?from_restricted_frame",
    // Requested by a sandboxed frame, denied by its precursor (example.org).
    "https://example.com/?from_sandboxed_restricted_frame",
  ];
  await TestUtils.waitForCondition(() => {
    const storeURLs = netMonitorAPI.store
      .getState()
      .requests.requests.map(request => request.url);
    return [...visibleURLs, ...hiddenURLs].every(url =>
      storeURLs.includes(url)
    );
  }, "Wait for all requests to be in the network monitor");
  await TestUtils.waitForCondition(
    () => visibleURLs.every(url => requestFinishedURLs.includes(url)),
    "Wait for onRequestFinished of all accessible requests"
  );

  extension.sendMessage("getHAR");
  Assert.deepEqual(
    await extension.awaitMessage("getHAR:done"),
    visibleURLs,
    "getHAR has only the accessible requests"
  );
  for (const url of hiddenURLs) {
    ok(
      !requestFinishedURLs.includes(url),
      `onRequestFinished not fired for request: ${url}`
    );
  }

  await closeToolboxForTab(tab);
  await extension.unload();
  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

// Tests that requests of an accessible frame are exposed when the top level
// document is not accessible.
add_task(async function test_devtools_network_restricted_top_level() {
  await SpecialPowers.pushPrefEnv({
    set: [["extensions.webextensions.restrictedDomains", "example.org"]],
  });
  const ALLOWED_PAGE =
    "https://example.com/browser/browser/components/extensions/test/browser/file_dummy.html";
  const FETCH_URL = "https://example.com/?from_allowed_frame";

  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    ALLOWED_PAGE.replace("example.com", "example.org")
  );
  const extension = ExtensionTestUtils.loadExtension({
    manifest: { devtools_page: "devtools_page.html" },
    files: {
      "devtools_page.html": `<!DOCTYPE html><meta charset="utf-8">
        <script src="devtools_page.js"></script>`,
      "devtools_page.js": devtools_page_report_requests,
    },
  });
  await extension.startup();
  const toolbox = await openToolboxForTab(tab);
  await extension.awaitMessage("devtools-page-loaded");
  const netMonitorAPI = await toolbox.getNetMonitorAPI();
  await TestUtils.waitForCondition(
    () => netMonitorAPI.hasRequestFinishedListeners(),
    "Wait for the extension onRequestFinished listener to be registered"
  );

  // The frame load is requested by the restricted document and hidden.
  await SpecialPowers.spawn(
    tab.linkedBrowser,
    [ALLOWED_PAGE, FETCH_URL],
    async (allowedPage, fetchURL) => {
      const iframe = content.document.createElement("iframe");
      iframe.src = allowedPage;
      await new Promise(resolve => {
        iframe.onload = resolve;
        content.document.body.append(iframe);
      });
      await SpecialPowers.spawn(iframe, [fetchURL], async url => {
        await content.wrappedJSObject.fetch(url);
      });
    }
  );

  is(
    await extension.awaitMessage("requestFinished"),
    FETCH_URL,
    "onRequestFinished fired for the request of the allowed frame"
  );
  extension.sendMessage("getHAR");
  Assert.deepEqual(
    await extension.awaitMessage("getHAR:done"),
    [FETCH_URL],
    "getHAR has only the request of the allowed frame"
  );

  await closeToolboxForTab(tab);
  await extension.unload();
  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});
