/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests what happens when the web languages differ from the app language.
 */
add_task(async function test_weblanguage_differs_app_locale() {
  const { cleanup } = await loadTestPage({
    page: ENGLISH_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
    systemLocales: ["en"],
    appLocales: ["en"],
    webLanguages: ["fr"],
  });

  await FullPageTranslationsTestUtils.assertTranslationsButton(
    { button: true, circleArrows: false, locale: false, icon: true },
    "The translations button is available"
  );

  await FullPageTranslationsTestUtils.openPanel({
    expectedFromLanguage: "en",
    expectedToLanguage: "fr",
    onOpenPanel: FullPageTranslationsTestUtils.assertPanelViewIntro,
  });

  await FullPageTranslationsTestUtils.openTranslationsSettingsMenu();

  await FullPageTranslationsTestUtils.assertIsNeverTranslateLanguage("en", {
    checked: false,
    disabled: false,
  });
  await FullPageTranslationsTestUtils.assertIsAlwaysTranslateLanguage("en", {
    checked: false,
    disabled: false,
  });

  await closeAllOpenPanelsAndMenus();
  await cleanup();
});

/**
 * This test case ensures that French Firefox still offers translation for
 * English pages after the user clears their preferred website languages.
 */
add_task(async function test_empty_web_languages_with_french_app_locale() {
  info(
    "Open an English page in French Firefox with an empty website language list."
  );

  const { cleanup } = await loadTestPage({
    page: ENGLISH_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
    systemLocales: ["fr"],
    appLocales: ["fr"],
    webLanguages: [],
  });

  try {
    Assert.equal(Services.locale.appLocale, "fr", "The app locale is French.");
    Assert.equal(
      Services.prefs.getCharPref("intl.accept_languages"),
      "",
      "The preferred website language list is explicitly empty."
    );

    await FullPageTranslationsTestUtils.assertTranslationsButton(
      { button: true },
      "The Translations button is visible on an English page after clearing the preferred website languages."
    );
  } finally {
    await cleanup();
  }
});

/**
 * This test case ensures that Czech Firefox still offers translation for
 * Slovak pages after the user clears their preferred website languages.
 */
add_task(async function test_empty_web_languages_with_czech_app_locale() {
  info(
    "Open a Slovak page in Czech Firefox with an empty website language list."
  );

  const { cleanup } = await loadTestPage({
    html: `<!doctype html>
      <html lang="sk">
        <head><meta charset="utf-8"><title>Ranná prechádzka</title></head>
        <body>
          <h1>Ranná prechádzka</h1>
          <p>
            Každý deň ráno otvorím okno a počúvam, ako vonku spievajú vtáky.
            Keď sa trochu oteplí, vyberiem sa na prechádzku popri rieke.
            Cestou sa zastavím v malej pekárni, kde si kúpim čerstvý chlieb
            a niečo sladké ku káve.
          </p>
        </body>
      </html>`,
    languagePairs: [
      { fromLang: "sk", toLang: "en" },
      { fromLang: "en", toLang: "cs" },
    ],
    systemLocales: ["cs"],
    appLocales: ["cs"],
    webLanguages: [],
  });

  try {
    Assert.equal(Services.locale.appLocale, "cs", "The app locale is Czech.");
    Assert.equal(
      Services.prefs.getCharPref("intl.accept_languages"),
      "",
      "The preferred website language list is explicitly empty."
    );

    await FullPageTranslationsTestUtils.assertTranslationsButton(
      { button: true },
      "The Translations button is visible on the Slovak page."
    );
  } finally {
    await cleanup();
  }
});
