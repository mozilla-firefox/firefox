/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);

/**
 * This test case ensures the companion button is hidden when Nimbus disables
 * it and becomes visible again after unenrollment.
 */
add_task(async function test_companion_button_disabled_by_nimbus() {
  NimbusTestUtils.init({ Assert });
  const { cleanup } = await loadTestPage({
    page: SPANISH_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
    prefs: [
      ["browser.tabs.splitView.enabled", true],
      ["browser.tabs.splitview.hasUsed", true],
    ],
  });

  await SpecialPowers.pushPrefEnv({
    clear: ["browser.translations.companionButton.enabled"],
  });

  try {
    const unenroll = await NimbusTestUtils.enrollWithFeatureConfig({
      featureId: "translationsCompanion",
      value: { enabled: false },
    });
    try {
      await FullPageTranslationsTestUtils.openPanel({
        onOpenPanel: () =>
          FullPageTranslationsTestUtils.assertCompanionButtonVisibility({
            visible: false,
          }),
      });
      await FullPageTranslationsTestUtils.clickCancelButton();
    } finally {
      await unenroll();
    }

    await FullPageTranslationsTestUtils.openPanel({
      onOpenPanel: () =>
        FullPageTranslationsTestUtils.assertCompanionButtonVisibility({
          visible: true,
        }),
    });
    await FullPageTranslationsTestUtils.clickCancelButton();
  } finally {
    await SpecialPowers.popPrefEnv();
    await cleanup();
  }
});

/**
 * This test case ensures the intro view hides the companion button for an
 * eligible page when the pref is disabled.
 */
add_task(async function test_companion_button_disabled_in_intro_view() {
  const { cleanup } = await loadTestPage({
    page: SPANISH_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
    prefs: [
      ["browser.tabs.splitView.enabled", true],
      ["browser.translations.companionButton.enabled", false],
    ],
  });

  try {
    await FullPageTranslationsTestUtils.openPanel({
      onOpenPanel: () =>
        FullPageTranslationsTestUtils.assertPanelViewIntro({
          companionButtonVisible: false,
        }),
    });
    await FullPageTranslationsTestUtils.clickCancelButton();
  } finally {
    await cleanup();
  }
});

/**
 * This test case ensures the companion button stays hidden after translation
 * completes when the pref is disabled.
 */
add_task(async function test_companion_button_disabled_in_revisit_view() {
  const { cleanup, resolveDownloads, runInPage } = await loadTestPage({
    page: SPANISH_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
    prefs: [
      ["browser.tabs.splitView.enabled", true],
      ["browser.translations.companionButton.enabled", false],
    ],
  });

  try {
    info("Translate the page with the companion button disabled");
    await FullPageTranslationsTestUtils.openPanel({});
    await FullPageTranslationsTestUtils.clickTranslateButton();
    await resolveDownloads(1);
    await FullPageTranslationsTestUtils.assertOnlyIntersectingNodesAreTranslated(
      {
        fromLanguage: "es",
        toLanguage: "en",
        runInPage,
      }
    );

    await FullPageTranslationsTestUtils.openPanel({
      openFromAppMenu: true,
      onOpenPanel: () =>
        FullPageTranslationsTestUtils.assertPanelViewRevisit({
          companionButtonVisible: false,
        }),
    });
    await FullPageTranslationsTestUtils.clickRestoreButton();
  } finally {
    await cleanup();
  }
});

/**
 * This test case ensures an existing Split View hides the companion action
 * until its tabs separate.
 */
add_task(
  async function test_companion_button_visibility_with_regular_partner() {
    await FullPageTranslationsTestUtils.assertCompanionButtonVisibilityWithRegularPartner(
      {
        openFromAppMenu: false,
      }
    );
  }
);

/**
 * This test case ensures an existing Split View hides the companion action
 * until its tabs separate when the panel opens from the app menu.
 */
add_task(
  async function test_companion_button_visibility_with_regular_partner_app_menu() {
    await FullPageTranslationsTestUtils.assertCompanionButtonVisibilityWithRegularPartner(
      {
        openFromAppMenu: true,
      }
    );
  }
);
