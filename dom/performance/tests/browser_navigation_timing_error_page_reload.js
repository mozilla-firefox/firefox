/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);

const TIME_ON_ERROR_PAGE_MS = 2000;

add_task(async function test_reload_after_connection_error() {
  await SpecialPowers.pushPrefEnv({
    set: [["network.proxy.allow_hijacking_localhost", false]],
  });

  // Reserve a port, then free it so the first load fails to connect.
  let server = new HttpServer();
  server.start(-1);
  const port = server.identity.primaryPort;
  await new Promise(resolve => server.stop(resolve));

  const url = `http://localhost:${port}/`;

  await BrowserTestUtils.withNewTab("about:blank", async browser => {
    let errorPageLoaded = BrowserTestUtils.waitForErrorPage(browser);
    BrowserTestUtils.startLoadingURIString(browser, url);
    await errorPageLoaded;

    // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
    await new Promise(resolve => setTimeout(resolve, TIME_ON_ERROR_PAGE_MS));

    server = new HttpServer();
    server.registerPathHandler("/", (request, response) => {
      response.setHeader("Content-Type", "text/html", false);
      response.setHeader("Cache-Control", "no-store", false);
      response.write("<!doctype html><title>ok</title><p>Loaded</p>");
    });
    server.start(port);
    registerCleanupFunction(() => new Promise(resolve => server.stop(resolve)));

    const reloadStart = Date.now();
    let loaded = BrowserTestUtils.browserLoaded(browser, false, url);
    BrowserCommands.reload();
    await loaded;

    const timing = await SpecialPowers.spawn(browser, [], async () => {
      if (content.document.readyState != "complete") {
        await new Promise(resolve =>
          content.addEventListener("load", resolve, { once: true })
        );
      }
      await new Promise(resolve => content.setTimeout(resolve, 0));
      const nav = content.performance.getEntriesByType("navigation")[0];
      return {
        timeOrigin: content.performance.timeOrigin,
        type: nav.type,
        fetchStart: nav.fetchStart,
        responseStart: nav.responseStart,
        domInteractive: nav.domInteractive,
        domContentLoadedEventStart: nav.domContentLoadedEventStart,
        loadEventStart: nav.loadEventStart,
      };
    });
    info(JSON.stringify(timing));

    is(timing.type, "reload", "Navigation type is reload");
    Assert.greaterOrEqual(
      timing.timeOrigin,
      reloadStart - 50,
      "timeOrigin is not from before the reload started"
    );
    Assert.lessOrEqual(
      timing.fetchStart,
      timing.responseStart,
      "fetchStart <= responseStart"
    );
    Assert.lessOrEqual(
      timing.responseStart,
      timing.domInteractive,
      "responseStart <= domInteractive"
    );
    Assert.lessOrEqual(
      timing.domInteractive,
      timing.domContentLoadedEventStart,
      "domInteractive <= domContentLoadedEventStart"
    );
    Assert.lessOrEqual(
      timing.domContentLoadedEventStart,
      timing.loadEventStart,
      "domContentLoadedEventStart <= loadEventStart"
    );
  });
});

add_task(async function test_reentrant_load_from_error_page() {
  const page = "https://example.com/";
  const blockedURL = "https://example.com:1/";
  const html = `<script>
    document.title = Number.isFinite(window.performance?.now())
      ? "Timing available"
      : "Timing missing";
  </script>`;
  const nextURL = `${page}document-builder.sjs?html=${encodeURIComponent(html)}`;

  await BrowserTestUtils.withNewTab(page, async browser => {
    await SpecialPowers.spawn(
      browser,
      [blockedURL, nextURL],
      (failed, target) => {
        const topic = "content-document-global-created";
        Services.obs.addObserver(function onGlobal(win) {
          const uri = new URL(win.document.documentURI);
          if (
            uri.protocol !== "about:" ||
            uri.pathname !== "neterror" ||
            uri.searchParams.get("u") !== failed
          ) {
            return;
          }
          Services.obs.removeObserver(onGlobal, topic);
          win.docShell
            .QueryInterface(Ci.nsIWebNavigation)
            .loadURI(Services.io.newURI(target), {
              triggeringPrincipal:
                Services.scriptSecurityManager.getSystemPrincipal(),
            });
        }, topic);
      }
    );

    const loaded = BrowserTestUtils.browserLoaded(browser, false, nextURL);
    BrowserTestUtils.startLoadingURIString(browser, blockedURL);
    await loaded;
    Assert.equal(
      await SpecialPowers.spawn(browser, [], () => content.document.title),
      "Timing available",
      "The next page can call performance.now()"
    );
  });
});
