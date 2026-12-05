/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test case verifies that clicking the translate-page context menu item
 * translates the page when the item displays a target language.
 */
add_task(
  async function test_translate_page_menuitem_translates_to_target_language() {
    const { cleanup, resolveDownloads, runInPage } = await loadTestPage({
      page: SPANISH_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS,
    });

    await FullPageTranslationsTestUtils.assertPageIsNotTranslated(runInPage);

    await FullPageTranslationsTestUtils.clickTranslatePageContextMenuItem(
      runInPage,
      { expectedTargetLanguage: "en" }
    );

    await resolveDownloads(1);

    await FullPageTranslationsTestUtils.assertOnlyIntersectingNodesAreTranslated(
      {
        fromLanguage: "es",
        toLanguage: "en",
        runInPage,
      }
    );

    await cleanup();
  }
);

/**
 * This test case verifies that clicking the translate-page context menu item
 * opens the FullPageTranslationsPanel when the item uses the generic label.
 */
add_task(async function test_translate_page_menuitem_opens_panel() {
  const { cleanup, runInPage } = await loadTestPage({
    page: ENGLISH_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
  });

  await FullPageTranslationsTestUtils.clickTranslatePageContextMenuItem(
    runInPage,
    { onOpenPanel: FullPageTranslationsTestUtils.assertPanelViewIntro }
  );

  await cleanup();
});

/**
 * This test case verifies that the translate-page context menu item is hidden
 * after full-page translation completes, and is shown again once the page is
 * restored to its original language.
 */
add_task(
  async function test_translate_page_menuitem_is_hidden_when_translation_is_active() {
    const { cleanup, resolveDownloads, runInPage } = await loadTestPage({
      page: SPANISH_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS,
    });

    await FullPageTranslationsTestUtils.clickTranslatePageContextMenuItem(
      runInPage,
      { expectedTargetLanguage: "en" }
    );

    await resolveDownloads(1);

    await FullPageTranslationsTestUtils.assertOnlyIntersectingNodesAreTranslated(
      {
        fromLanguage: "es",
        toLanguage: "en",
        runInPage,
      }
    );

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      { expectMenuItemVisible: false },
      "The translate-page context menu item should be hidden after the page is translated."
    );

    await FullPageTranslationsTestUtils.openPanel({
      expectedToLanguage: "en",
      onOpenPanel: FullPageTranslationsTestUtils.assertPanelViewRevisit,
    });

    await FullPageTranslationsTestUtils.clickRestoreButton();

    await FullPageTranslationsTestUtils.assertPageIsNotTranslated(runInPage);

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      { expectMenuItemVisible: true, expectedTargetLanguage: "en" },
      "The translate-page context menu item should be visible again once the page is restored."
    );

    await cleanup();
  }
);
