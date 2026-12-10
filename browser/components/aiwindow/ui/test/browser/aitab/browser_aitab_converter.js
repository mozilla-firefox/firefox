/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AIStorage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AIStorage.sys.mjs"
);

const AITAB_TYPE = "application/vnd.mozilla.aitab+json";
const HOST = "cookie-recipes";
const DOCUMENT = JSON.stringify({ title: "Cookie recipes", components: {} });

function newChannel(spec) {
  return NetUtil.newChannel({ uri: spec, loadUsingSystemPrincipal: true });
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["network.ai-scheme.enabled", true]],
  });

  await AIStorage.put(HOST, "/report.aitab", DOCUMENT, AITAB_TYPE);

  registerCleanupFunction(async () => {
    await new Promise(resolve =>
      Services.clearData.deleteDataFromPrincipal(
        Services.scriptSecurityManager.createContentPrincipal(
          Services.io.newURI(`ai://${HOST}`),
          {}
        ),
        false,
        Ci.nsIClearDataService.CLEAR_DOM_QUOTA,
        resolve
      )
    );
  });
});

add_task(async function test_aitab_document_is_rendered_as_shell() {
  const url = `ai://${HOST}/report.aitab`;
  await BrowserTestUtils.withNewTab(url, async browser => {
    const page = await SpecialPowers.spawn(browser, [], async () => {
      const response = await content.fetch(content.location.href);
      return {
        href: content.location.href,
        contentType: content.document.contentType,
        engine: content.document.querySelector("script[type=module]")?.src,
        fetchedType: response.headers.get("content-type"),
        fetchedText: await response.text(),
      };
    });

    Assert.equal(page.href, url, "The document keeps its URL");
    Assert.equal(page.contentType, "text/html");
    Assert.equal(
      page.engine,
      "chrome://browser/content/aiwindow/components/aitab.mjs"
    );
    Assert.equal(page.fetchedType, AITAB_TYPE, "A fetch is not converted");
    Assert.equal(page.fetchedText, DOCUMENT);
  });
});

add_task(function test_only_ai_channels_are_converted() {
  const converter = Cc[
    `@mozilla.org/streamconv;1?from=${AITAB_TYPE}&to=*/*`
  ].createInstance(Ci.nsIStreamConverter);

  Assert.equal(
    converter.getConvertedType(
      AITAB_TYPE,
      newChannel(`ai://${HOST}/report.aitab`)
    ),
    "text/html"
  );
  Assert.throws(
    () =>
      converter.getConvertedType(
        AITAB_TYPE,
        newChannel("https://example.com/report.aitab")
      ),
    /NS_ERROR_NOT_AVAILABLE/,
    "A AITab document served by a website is not rendered"
  );
});
