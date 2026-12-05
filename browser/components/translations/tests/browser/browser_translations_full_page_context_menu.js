/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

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

/**
 * This test case verifies that the translate-page context menu item stays
 * hidden when the menu opens before the page's language has been identified,
 * and is shown on the next open once it has been.
 */
add_task(
  async function test_translate_page_menuitem_hidden_before_language_detected() {
    const { cleanup, runInPage } = await loadTestPage({
      page: SPANISH_PAGE_URL,
      languagePairs: LANGUAGE_PAIRS,
    });

    const actor = TranslationsParent.getTranslationsActor(
      gBrowser.selectedBrowser
    );
    await actor.getLangTags();
    const { languageState } = actor;

    const prototype = Object.getPrototypeOf(languageState);
    const { get: getDetectedLanguages } = Object.getOwnPropertyDescriptor(
      prototype,
      "detectedLanguages"
    );

    const sandbox = sinon.createSandbox();
    try {
      sandbox.replaceGetter(prototype, "detectedLanguages", function () {
        return this === languageState ? null : getDetectedLanguages.call(this);
      });

      await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
        runInPage,
        { expectMenuItemVisible: false },
        "The translate-page context menu item should be hidden when the " +
          "page's language has not been identified yet."
      );
    } finally {
      sandbox.restore();
    }

    await FullPageTranslationsTestUtils.assertContextMenuTranslatePageItem(
      runInPage,
      {
        expectMenuItemVisible: true,
        expectedTargetLanguage: "en",
      },
      "The translate-page context menu item should display the target " +
        "language once the page's language has been identified."
    );

    await cleanup();
  }
);
