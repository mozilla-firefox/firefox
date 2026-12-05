/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * This test checks the availability of the translate-page menu item in the context menu,
 * ensuring it is not visible when the hardware does not support Translations. In this case
 * we simulate this scenario by setting "browser.translations.simulateUnsupportedEngine" to true.
 */
add_task(
  async function test_translate_page_menuitem_is_unavailable_when_engine_is_unsupported() {
    const { cleanup, runInPage } = await loadTestPage({
      page: SPANISH_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS,
      prefs: [["browser.translations.simulateUnsupportedEngine", true]],
    });

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      {
        expectMenuItemVisible: false,
      },
      "The translate-page context menu item should be unavailable when the translations engine is unsupported."
    );

    await cleanup();
  }
);
