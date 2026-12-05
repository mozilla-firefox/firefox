/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test case verifies that the translate-page context menu item is unavailable
 * on pages where full-page translations are restricted, using a PDF as the
 * restricted page.
 */
add_task(
  async function test_translate_page_menuitem_is_unavailable_on_restricted_page() {
    const { cleanup, runInPage } = await loadTestPage({
      page: PDF_TEST_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS,
    });

    await FullPageTranslationsTestUtils.assertTranslationsButton(
      { button: false },
      "The button should be hidden because PDFs are restricted."
    );

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      {
        expectMenuItemVisible: false,
      },
      "The translate-page context menu item should be unavailable because PDFs are restricted."
    );

    await cleanup();
  }
);
