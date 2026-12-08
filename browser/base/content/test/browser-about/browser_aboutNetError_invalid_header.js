/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const INVALID_HEADER =
  "https://example.com/browser/browser/base/content/test/browser-about/invalid_header.sjs";

// From netError.ftl
const EXPECTED_SHORT_DESC =
  INVALID_HEADER +
  " sent back a header with empty characters not allowed by web security standards.";

add_task(async function test_invalidHeaderValue() {
  let browser;
  let pageLoaded;

  await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    () => {
      gBrowser.selectedTab = BrowserTestUtils.addTab(gBrowser, INVALID_HEADER);
      browser = gBrowser.selectedBrowser;
      pageLoaded = BrowserTestUtils.waitForErrorPage(browser);
    },
    false
  );

  await pageLoaded;

  await SpecialPowers.spawn(
    browser,
    [EXPECTED_SHORT_DESC],
    async function (expectedShortDesc) {
      const doc = content.document;
      ok(
        doc.documentURI.startsWith("about:neterror"),
        "Should be showing error page"
      );

      let titleEl;
      let actualDataL10nID;

      const netErrorCard = doc.querySelector("net-error-card");
      if (netErrorCard) {
        const card = netErrorCard.wrappedJSObject;
        await card.getUpdateComplete();

        titleEl = card.errorTitle;
        is(
          card.errorIntro.dataset.l10nId,
          "fp-neterror-invalid-header-value-intro",
          "Using the invalidHeaderValue intro"
        );
        const list = card.renderRoot.querySelector(".what-can-you-do-list");
        ok(list, "NetErrorCard has what-can-you-do list");
        ok(
          list.querySelector('[data-l10n-id="neterror-load-error-try-again"]'),
          "List includes try-again item"
        );
        ok(
          list.querySelector('[data-l10n-id="neterror-http-error-page"]'),
          "List includes http-error-page item"
        );
      } else {
        titleEl = doc.querySelector(".title-text");

        const shortDesc = await ContentTaskUtils.waitForCondition(
          () => doc.querySelector("#errorShortDesc > span")?.textContent,
          "Wait for the short description to be localized"
        );
        is(shortDesc, expectedShortDesc, "Correct short description is set");
      }

      actualDataL10nID = titleEl.getAttribute("data-l10n-id");
      is(
        actualDataL10nID,
        "problem-with-this-site-title",
        "Correct error link title is set"
      );
    }
  );

  BrowserTestUtils.removeTab(gBrowser.selectedTab);
});
