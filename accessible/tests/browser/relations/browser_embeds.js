/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/*
 * Test EMBEDS on root accessible.
 */
addAccessibleTask(
  `hello world`,
  async function (browser, primaryDocAcc, secondaryDocAcc) {
    // The root accessible should EMBED the top level
    // content document. If this test runs in an iframe,
    // the test harness will pass in doc accs for both the
    // iframe (primaryDocAcc) and the top level remote
    // browser (secondaryDocAcc). We should use the second
    // one.
    // If this is not in an iframe, we'll only get
    // a single docAcc (primaryDocAcc) which refers to
    // the top level content doc.
    const topLevelDoc = secondaryDocAcc ? secondaryDocAcc : primaryDocAcc;
    await testRelation(
      getRootAccessible(document),
      RELATION_EMBEDS,
      topLevelDoc
    );
  },
  { chrome: true, iframe: true, remoteIframe: true }
);

/**
 * Test embeds while a modal dialog is displayed which blocks all UI and
 * documents behind it.
 */
addAccessibleTask(`test`, async function testEmbedsModal(browser, tabDoc) {
  const root = getRootAccessible(document);
  testRelation(root, RELATION_EMBEDS, tabDoc);
  ok(tabDoc.parent, "tabDoc has a parent");

  info("Showing modal");
  const modal = document.createElement("dialog");
  let shown = waitForEvent(EVENT_SHOW, modal);
  document.body.append(modal);
  modal.showModal();
  await shown;
  ok(!tabDoc.parent, "tabDoc has no parent");
  testRelation(root, RELATION_EMBEDS, null);

  info("Removing modal");
  let hidden = waitForEvent(EVENT_HIDE, modal);
  modal.remove();
  await hidden;
  ok(tabDoc.parent, "tabDoc has a parent");
  testRelation(root, RELATION_EMBEDS, tabDoc);
});

/**
 * Test EMBEDS after going back to a page restored from the BFCache in another
 * process.
 */
addAccessibleTask(`test`, async function testBFCache(browser) {
  const root = getRootAccessible(document);

  async function waitForDocLoad(url) {
    const event = await waitForEvent(
      EVENT_DOCUMENT_LOAD_COMPLETE,
      evt => evt.accessible.QueryInterface(nsIAccessibleDocument).URL == url
    );
    return event.accessible;
  }

  async function load(url) {
    const loaded = waitForDocLoad(url);
    BrowserTestUtils.startLoadingURIString(browser, url);
    return loaded;
  }

  info("Loading a page");
  const url1 = "https://example.com/document-builder.sjs?html=test1";
  const doc1 = await load(url1);
  testRelation(root, RELATION_EMBEDS, doc1);

  info("Loading a page from another site");
  const url2 = "https://example.org/document-builder.sjs?html=test2";
  const doc2 = await load(url2);
  testRelation(root, RELATION_EMBEDS, doc2);

  info("Going back");
  const restored = BrowserTestUtils.waitForContentEvent(
    browser,
    "pageshow",
    true,
    event => event.persisted
  );
  const restoredLoaded = waitForDocLoad(url1);
  browser.goBack();
  await restored;
  const restoredDoc = await restoredLoaded;
  testRelation(root, RELATION_EMBEDS, restoredDoc);

  info("Switching to another tab and back");
  const tab = gBrowser.selectedTab;
  const otherTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "https://example.net/document-builder.sjs?html=test3"
  );
  await BrowserTestUtils.switchTab(gBrowser, tab);
  testRelation(root, RELATION_EMBEDS, restoredDoc);
  BrowserTestUtils.removeTab(otherTab);
});
