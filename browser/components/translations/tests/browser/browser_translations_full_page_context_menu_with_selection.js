/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test case verifies that the translate-page context menu item is hidden
 * when content is selected on the page.
 */
add_task(
  async function test_translate_page_menuitem_is_hidden_with_selection() {
    const { cleanup, runInPage } = await loadTestPage({
      page: SPANISH_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS,
    });

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      {
        expectMenuItemVisible: true,
        expectedTargetLanguage: "en",
      },
      "The translate-page context menu item should be visible when nothing is selected."
    );

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      {
        selectH1: true,
        expectMenuItemVisible: false,
      },
      "The translate-page context menu item should be hidden when content is selected."
    );

    await cleanup();
  }
);
