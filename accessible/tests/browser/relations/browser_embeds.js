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
