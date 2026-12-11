/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_PATH = getRootDirectory(gTestPath).replace(
  "chrome://mochitests/content",
  "https://example.com"
);

// Checking whether a page is readerable must not force layout of content
// hidden inside closed <details> elements (bug 2087757).
add_task(async function test_closed_details_not_laid_out() {
  await BrowserTestUtils.withNewTab(
    TEST_PATH + "readerModeArticleClosedDetails.html",
    async browser => {
      await SpecialPowers.spawn(browser, [], async () => {
        const { Readerable } = ChromeUtils.importESModule(
          "resource://gre/modules/Readerable.sys.mjs"
        );
        let doc = content.document;
        let utils = content.windowUtils;
        let hiddenParagraphs = doc.querySelectorAll("#annotations p").length;
        doc.documentElement.getBoundingClientRect();

        let before = utils.framesReflowed;
        Assert.ok(
          Readerable.isProbablyReaderable(doc),
          "Visible article content after the closed details is readerable"
        );
        let reflowed = utils.framesReflowed - before;
        Assert.less(
          reflowed,
          hiddenParagraphs,
          `Content of closed details should not be laid out (${reflowed} frames reflowed)`
        );

        let details = doc.createElement("details");
        details.append(...doc.querySelectorAll("p.article"));
        doc.body.append(details);
        Assert.ok(
          !Readerable.isProbablyReaderable(doc),
          "Content only inside closed details is not readerable"
        );
      });
    }
  );
});
