/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test case verifies that the translate-page context menu item displays
 * the target language when the page's language is not the preferred language.
 */
add_task(
  async function test_translate_page_menuitem_displays_target_language() {
    const { cleanup, runInPage } = await loadTestPage({
      page: SPANISH_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS,
    });

    await FullPageTranslationsTestUtils.assertTranslationsButton(
      { button: true, circleArrows: false, locale: false, icon: true },
      "The button is available."
    );

    await FullPageTranslationsTestUtils.assertPageIsNotTranslated(runInPage);

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      {
        expectMenuItemVisible: true,
        expectedTargetLanguage: "en",
      },
      "The translate-page context menu item should display a target language " +
        "when the page is not in the preferred language."
    );

    await cleanup();
  }
);

/**
 * This test case verifies that the translate-page context menu item uses the
 * generic label when the page is already in the preferred language.
 */
add_task(async function test_translate_page_menuitem_uses_generic_label() {
  const { cleanup, runInPage } = await loadTestPage({
    page: ENGLISH_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
  });

  await FullPageTranslationsTestUtils.assertTranslationsButton(
    { button: false },
    "The button should be invisible since the page is in English."
  );

  await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
    runInPage,
    {
      expectMenuItemVisible: true,
    },
    "The translate-page context menu item should use the generic label " +
      "when the page is already in the preferred language."
  );

  await cleanup();
});
