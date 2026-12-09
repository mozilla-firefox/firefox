/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

const TEST_PAGE_WITH_CREATETWEET_EMBED = `${TEST_ROOT}smartblock_embed_createtweet_test.html`;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.trustPanel.featureGate", false],
      [SEC_DELAY_PREF, 1000],
      [TRACKING_PREF, true],
      [SMARTBLOCK_EMBEDS_ENABLED_PREF, true],
    ],
  });

  await UrlClassifierTestUtils.addTestTrackers();
  await generateTestShims();

  registerCleanupFunction(() => {
    UrlClassifierTestUtils.cleanupTestTrackers();
    Services.prefs.clearUserPref("browser.protections_panel.infoMessage.seen");
  });
});

add_task(async function test_smartblock_createtweet_replayed() {
  const tab = await BrowserTestUtils.openNewForegroundTab({
    gBrowser,
    waitForLoad: true,
  });

  await loadSmartblockPageOnTab(tab, TEST_PAGE_WITH_CREATETWEET_EMBED);

  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    await ContentTaskUtils.waitForCondition(
      () =>
        content.document.querySelector(
          ".tweet-wrapper > .shimmed-embedded-content"
        ),
      "createTweet target gets a placeholder inside it"
    );
    ok(
      content.document.querySelector(".tweet-wrapper > .tweet-fallback"),
      "Existing content of the createTweet target is kept"
    );
  });

  await clickOnPagePlaceholder(tab);

  let blockedEmbedToggle =
    gProtectionsHandler._protectionsPopupSmartblockToggleContainer
      .firstElementChild;
  ok(blockedEmbedToggle, "Toggle exists in container");

  let delayTime = Services.prefs.getIntPref(SEC_DELAY_PREF);
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  await new Promise(resolve => setTimeout(resolve, delayTime + 100));

  let embedScriptFinished = BrowserTestUtils.waitForContentEvent(
    tab.linkedBrowser,
    "testEmbedScriptFinished",
    false,
    null,
    true
  );
  EventUtils.synthesizeMouseAtCenter(blockedEmbedToggle.buttonEl, {});
  await embedScriptFinished;

  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    ok(
      !content.document.querySelector(".shimmed-embedded-content"),
      "Placeholder is removed after unblock"
    );
    await ContentTaskUtils.waitForCondition(
      () =>
        content.document.querySelector(
          ".tweet-wrapper > .loaded-embed-content.resolved-tweet"
        ),
      "Queued createTweet call is replayed and its promise resolves"
    );
    ok(
      content.document.body.classList.contains("ready-before-load"),
      "twttr.ready callback queued while blocked runs after unblock"
    );
    await ContentTaskUtils.waitForCondition(
      () => content.document.body.classList.contains("ready-after-load"),
      "twttr.ready called after the script loaded still runs its callback"
    );
  });

  await closeProtectionsPanel(window);
  await BrowserTestUtils.removeTab(tab);
});
