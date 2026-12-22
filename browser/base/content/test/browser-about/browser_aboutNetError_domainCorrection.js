/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

const MISSING_HOST = "example";
const ALTERNATE_SUFFIX = ".org";
const LOCAL_HOST = MISSING_HOST + ALTERNATE_SUFFIX;
const PAGE_PATH = `/document-builder.sjs?html=${encodeURIComponent(
  "<title>Suggested site</title>"
)}`;
// eslint-disable-next-line sdl/no-insecure-url
const FAILED_URL = `http://${MISSING_HOST}${PAGE_PATH}`;
const SUGGESTED_URL = `https://${LOCAL_HOST}${PAGE_PATH}`;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      // Route the alternate-host suggestion to a Mochitest server alias.
      ["browser.fixup.alternate.prefix", ""],
      ["browser.fixup.alternate.suffix", ALTERNATE_SUFFIX],
      ["browser.netError.searchCTA.enabled", false],
      ["network.trr.mode", Ci.nsIDNSService.MODE_TRROFF],
      ["security.certerrors.felt-privacy-v1", true],
    ],
  });

  const dnsOverride = Cc[
    "@mozilla.org/network/native-dns-override;1"
  ].getService(Ci.nsINativeDNSResolverOverride);
  registerCleanupFunction(() => {
    dnsOverride.clearHostOverride(MISSING_HOST);
    dnsOverride.clearHostOverride(LOCAL_HOST);
    Services.dns.clearCache(true);
  });

  // Simulate the failed and successful DNS lookups without a real resolver.
  dnsOverride.addIPOverride(MISSING_HOST, "N/A");
  dnsOverride.addIPOverride(LOCAL_HOST, "127.0.0.1");
  Services.dns.clearCache(true);
});

async function checkDomainCorrection(win) {
  await BrowserTestUtils.withNewTab(
    { gBrowser: win.gBrowser, url: "about:blank" },
    async browser => {
      const errorPage = BrowserTestUtils.waitForErrorPage(browser);
      BrowserTestUtils.startLoadingURIString(browser, FAILED_URL);
      await errorPage;
      await waitForSettledNetErrorCard(browser);

      const suggestedPage = BrowserTestUtils.browserLoaded(browser, {
        wantLoad: SUGGESTED_URL,
      });
      await SpecialPowers.spawn(
        browser,
        [MISSING_HOST, SUGGESTED_URL],
        async (missingHost, suggestedURL) => {
          const doc = content.document;
          const { shadowRoot } =
            doc.querySelector("net-error-card").wrappedJSObject;
          Assert.equal(
            doc.title,
            "Problem loading page",
            "The error page title"
          );
          Assert.equal(
            new URL(doc.documentURI).searchParams.get("e"),
            "dnsNotFound",
            "The single-label host produces a DNS error"
          );

          await content.document.l10n.translateFragment(shadowRoot);
          const hostname = shadowRoot
            .querySelector("#error-intro strong")
            ?.textContent.trim();
          Assert.equal(hostname, missingHost, "The page names the failed host");
          Assert.equal(
            shadowRoot.querySelector("#error-title").dataset.l10nId,
            "neterror-dns-not-found-title",
            "The heading identifies the server-not-found error"
          );

          await ContentTaskUtils.waitForMutationCondition(
            shadowRoot,
            { childList: true, subtree: true },
            () => shadowRoot.querySelector("#dns-suggestion")
          );
          const span = shadowRoot.querySelector("#dns-suggestion");
          await content.document.l10n.translateFragment(span);
          const suggestion = span.querySelector("a[href]");
          Assert.equal(
            suggestion.href,
            suggestedURL,
            "The suggestion points to the local fixture"
          );
          if (suggestion.href != suggestedURL) {
            return;
          }
          suggestion.click();
        }
      );
      await suggestedPage;
    }
  );
}

add_task(async function test_domain_correction_navigation() {
  await checkDomainCorrection(window);
});

add_task(async function test_domain_correction_navigation_private() {
  const win = await BrowserTestUtils.openNewBrowserWindow({ private: true });
  try {
    await checkDomainCorrection(win);
  } finally {
    await BrowserTestUtils.closeWindow(win);
  }
});
