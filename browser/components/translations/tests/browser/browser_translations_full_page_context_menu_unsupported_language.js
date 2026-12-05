/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test case verifies that the translate-page context menu item is unavailable
 * when the page's language is not supported by Translations.
 */
add_task(
  async function test_translate_page_menuitem_is_unavailable_when_language_is_unsupported() {
    const { cleanup, runInPage } = await loadTestPage({
      page: SPANISH_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS_WITHOUT_SPANISH,
    });

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      {
        expectMenuItemVisible: false,
      },
      "The translate-page context menu item should be unavailable when the page's language is unsupported."
    );

    await cleanup();
  }
);
