/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const SLUG = "link_flow";
const PAGE_URL = `about:smartpage?page=${SLUG}`;

useFilePrefs([["browser.smartwindow.aitab.enabled", true]]);

const tabs = useTabs();

describe("Opening a link from an AI Tab page", () => {
  const page = useSharedAIWindow();
  let browser;

  beforeEach(async () => {
    await clearAITabStore();
    await AITabStore.create({
      convId: "conv-link-flow",
      slug: SLUG,
      title: "Links",
    });
    ({ browser } = page);
    BrowserTestUtils.startLoadingURIString(browser, PAGE_URL);
    await BrowserTestUtils.browserLoaded(browser, false, PAGE_URL);
  });

  afterEach(clearAITabStore);

  const ALLOWED = "https://example.com/allowed";

  // A link's href comes from the model, so this check is what keeps model
  // output from becoming a document: without it, data: renders
  // model-supplied markup in a tab of its own. Nothing below AITabParent
  // checks the scheme.
  it("refuses an about: link", async () => {
    await assertLinkRefused(browser, "about:robots", ALLOWED);
  });

  it("refuses a javascript: link", async () => {
    await assertLinkRefused(browser, "javascript:alert(1)", ALLOWED);
  });

  it("refuses a data: link", async () => {
    await assertLinkRefused(browser, "data:text/html,x", ALLOWED);
  });

  it("refuses a file: link", async () => {
    await assertLinkRefused(browser, "file:///etc/passwd", ALLOWED);
  });
});

/**
 * Asks the page to open a refused link followed by an allowed one, and checks
 * that only the allowed one opened a tab.
 *
 * The allowed link is sent last and waited on. Messages are handled in order,
 * so once its tab exists the refused one has been processed too, which avoids
 * waiting an arbitrary amount of time for something not to happen.
 *
 * @param {MozBrowser} browser - Browser showing the page.
 * @param {string} refusedURL - Link that must not open a tab.
 * @param {string} allowedURL - http(s) link that opens a tab.
 */
async function assertLinkRefused(browser, refusedURL, allowedURL) {
  const tabsBefore = countTabs();
  const opened = BrowserTestUtils.waitForNewTab(
    browser.documentGlobal.gBrowser,
    allowedURL
  );

  await SpecialPowers.spawn(browser, [[refusedURL, allowedURL]], async urls => {
    const page = content.document.querySelector("aitab-page");
    for (const url of urls) {
      page.dispatchEvent(
        new content.CustomEvent("AITab:OpenLink", {
          bubbles: true,
          detail: Cu.cloneInto({ url }, content),
        })
      );
    }
  });

  tabs.track(await opened);
  Assert.equal(
    countTabs(),
    tabsBefore + 1,
    `Only the http(s) link opened a tab, not ${refusedURL}`
  );
}

/**
 * Counts open tabs across every browser window.
 *
 * @returns {number}
 */
function countTabs() {
  let total = 0;
  for (const browserWin of Services.wm.getEnumerator("navigator:browser")) {
    total += browserWin.gBrowser?.tabs.length ?? 0;
  }
  return total;
}
