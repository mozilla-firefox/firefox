/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const ORIGIN = "ai://cookie-recipes";

const PAGE = `<!DOCTYPE html>
<script src="script.js"></script>
<body></body>`;

function principalFor(spec) {
  return Services.scriptSecurityManager.createContentPrincipal(
    Services.io.newURI(spec),
    {}
  );
}

async function readInContent(browser, spec) {
  return SpecialPowers.spawn(browser, [spec], uri => {
    const { NetUtil } = ChromeUtils.importESModule(
      "resource://gre/modules/NetUtil.sys.mjs"
    );
    const channel = NetUtil.newChannel({ uri, loadUsingSystemPrincipal: true });
    return new Promise(resolve => {
      NetUtil.asyncFetch(channel, (stream, status) => {
        resolve(
          Components.isSuccessCode(status)
            ? NetUtil.readInputStreamToString(stream, stream.available())
            : null
        );
      });
    });
  });
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["network.ai-scheme.enabled", true]],
  });

  // A Response built in a window carries the principal of its document, and
  // the Cache cannot store the system principal of this one. Responses built
  // in a sandbox carry none.
  const sandbox = Cu.Sandbox(
    Services.scriptSecurityManager.getSystemPrincipal(),
    { wantGlobalProperties: ["fetch"] }
  );
  const newResponse = Cu.evalInSandbox(
    "(body, contentType) => new Response(body, contentType ? { headers: { 'Content-Type': contentType } } : {})",
    sandbox
  );

  const principal = principalFor(ORIGIN);
  const cache = await new CacheStorage("chrome", principal).open("ai");
  await cache.put(`${ORIGIN}/page.html`, newResponse(PAGE, "text/html"));
  await cache.put(
    `${ORIGIN}/frame.html`,
    newResponse(`<!DOCTYPE html><iframe src="page.html"></iframe>`, "text/html")
  );
  await cache.put(
    `${ORIGIN}/script.js`,
    newResponse(
      `document.documentElement.dataset.loaded = "yes";`,
      "text/javascript"
    )
  );
  await cache.put(`${ORIGIN}/notes.txt`, newResponse("notes"));

  registerCleanupFunction(async () => {
    await new Promise(resolve =>
      Services.clearData.deleteDataFromPrincipal(
        principal,
        false,
        Ci.nsIClearDataService.CLEAR_DOM_QUOTA,
        resolve
      )
    );
  });
});

async function checkPage(browser, expectedRemoteType) {
  Assert.equal(browser.remoteType, expectedRemoteType);

  const loaded = await SpecialPowers.spawn(
    browser,
    [],
    () => content.document.documentElement.dataset.loaded
  );
  Assert.equal(loaded, "yes", "The script was loaded from the child");

  Assert.equal(await readInContent(browser, `${ORIGIN}/notes.txt`), "notes");
}

add_task(async function test_document_and_subresources() {
  await BrowserTestUtils.withNewTab(`${ORIGIN}/page.html`, browser =>
    checkPage(browser, `webIsolated=${ORIGIN}`)
  );
});

add_task(async function test_shared_process_with_high_value_strategy() {
  await SpecialPowers.pushPrefEnv({
    set: [["fission.webContentIsolationStrategy", 2]],
  });

  await BrowserTestUtils.withNewTab(`${ORIGIN}/page.html`, async browser => {
    Assert.equal(browser.remoteType, "web");

    const loaded = await SpecialPowers.spawn(
      browser,
      [],
      () => content.document.documentElement.dataset.loaded
    );
    Assert.equal(loaded, "yes", "The script was loaded from the child");

    Assert.equal(
      await readInContent(browser, `${ORIGIN}/notes.txt`),
      null,
      "A load which is not same-origin with the URI is refused"
    );
  });

  await BrowserTestUtils.withNewTab(`${ORIGIN}/frame.html`, async browser => {
    Assert.equal(browser.remoteType, "web");

    const loaded = await SpecialPowers.spawn(browser, [], async () => {
      const frame = content.document.querySelector("iframe");
      await ContentTaskUtils.waitForCondition(
        () => frame.contentDocument?.documentElement?.dataset.loaded
      );
      return frame.contentDocument.documentElement.dataset.loaded;
    });
    Assert.equal(loaded, "yes", "The ai: iframe was loaded");
  });

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_container_tab() {
  const tab = BrowserTestUtils.addTab(gBrowser, `${ORIGIN}/page.html`, {
    userContextId: 1,
  });
  await BrowserTestUtils.browserLoaded(
    tab.linkedBrowser,
    false,
    `${ORIGIN}/page.html`
  );

  await checkPage(tab.linkedBrowser, `webIsolated=${ORIGIN}^userContextId=1`);

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_other_process_is_refused() {
  await BrowserTestUtils.withNewTab("https://example.com", async browser => {
    Assert.equal(
      await readInContent(browser, `${ORIGIN}/notes.txt`),
      null,
      "A process isolated for another origin cannot read ai: content"
    );
  });
});
