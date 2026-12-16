"use strict";

// These URLs are not actually animated — we only need two distinct,
// load-safe chrome:// URLs to verify that the toggle swaps the rendered
// asset between them.
const HERO_URL_PLAYING = "chrome://branding/content/about-logo.svg";
const HERO_URL_PAUSED = "chrome://branding/content/icon64.png";
const BG_PLAYING = `url(${HERO_URL_PLAYING}) center / cover no-repeat`;
const BG_PAUSED = `url(${HERO_URL_PAUSED}) center / cover no-repeat`;

const BUTTON_SELECTOR = "moz-button.animation-play-pause-button";
const SECTION_SECONDARY_SELECTOR = ".section-secondary";
const HERO_IMG_SELECTOR = ".section-secondary .hero-image img";
const ANIMATIONS_PAUSED_PREF = "browser.aboutwelcome.animationsPaused";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["ui.prefersReducedMotion", 0]],
  });
  registerCleanupFunction(() =>
    Services.prefs.clearUserPref(ANIMATIONS_PAUSED_PREF)
  );
});

async function clickPlayPauseButton(browser) {
  await SpecialPowers.spawn(browser, [BUTTON_SELECTOR], async sel => {
    const button = await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector(sel),
      `Should find ${sel}`
    );
    button.click();
  });
}

async function expectButtonState(browser, { paused }) {
  const l10nId = paused
    ? "onboarding-animations-play-button"
    : "onboarding-animations-pause-button";
  await SpecialPowers.spawn(
    browser,
    [{ l10nId, sel: BUTTON_SELECTOR }],
    async ({ l10nId: expectedId, sel }) => {
      await ContentTaskUtils.waitForCondition(() => {
        const btn = content.document.querySelector(sel);
        return btn?.getAttribute("data-l10n-id") === expectedId;
      }, `Button data-l10n-id should be ${expectedId}`);
    }
  );
}

async function expectHeroSrc(browser, expectedUrl) {
  await SpecialPowers.spawn(
    browser,
    [{ expectedUrl, sel: HERO_IMG_SELECTOR }],
    async ({ expectedUrl: url, sel }) => {
      await ContentTaskUtils.waitForCondition(() => {
        const img = content.document.querySelector(sel);
        return img && img.getAttribute("src") === url;
      }, `Hero image should resolve to ${url}`);
    }
  );
}

async function expectSectionBackgroundUrl(browser, expectedUrl) {
  await SpecialPowers.spawn(
    browser,
    [{ expectedUrl, sel: SECTION_SECONDARY_SELECTOR }],
    async ({ expectedUrl: url, sel }) => {
      await ContentTaskUtils.waitForCondition(() => {
        const section = content.document.querySelector(sel);
        return section?.style.backgroundImage.includes(url);
      }, `Section secondary background-image should reference ${url}`);
    }
  );
}

/**
 * The toggle should be absent unless the screen sets show_animation_toggle.
 */
add_task(async function test_no_button_without_show_animation_toggle() {
  const SCREENS = [
    {
      id: "AW_ANIMATED_NO_TOGGLE",
      content: {
        position: "split",
        title: "Animated screen without toggle",
        background: BG_PLAYING,
        background_static: BG_PAUSED,
        hero_image: { url: HERO_URL_PLAYING, static_url: HERO_URL_PAUSED },
        primary_button: { label: "Next", action: { navigate: true } },
      },
    },
  ];
  const browser = await openAboutWelcome(JSON.stringify(SCREENS));
  await test_screen_content(
    browser,
    "renders split screen without play/pause button",
    [SECTION_SECONDARY_SELECTOR],
    [BUTTON_SELECTOR]
  );
});

/**
 * The toggle should appear and pause/resume animated content for a screen
 * that includes a static fallback for both the background and the hero image.
 */
add_task(async function test_button_toggles_static_and_animated() {
  const SCREENS = [
    {
      id: "AW_ANIMATED_WITH_FALLBACK",
      content: {
        position: "split",
        title: "Animated screen with fallback",
        background: BG_PLAYING,
        background_static: BG_PAUSED,
        hero_image: {
          url: HERO_URL_PLAYING,
          static_url: HERO_URL_PAUSED,
        },
        show_animation_toggle: true,
        primary_button: { label: "Next", action: { navigate: true } },
      },
    },
  ];
  const browser = await openAboutWelcome(JSON.stringify(SCREENS));

  // Button is present and starts in the playing state.
  await test_screen_content(
    browser,
    "renders split screen with play/pause button",
    [BUTTON_SELECTOR, HERO_IMG_SELECTOR]
  );
  await expectButtonState(browser, { paused: false });
  await expectHeroSrc(browser, HERO_URL_PLAYING);
  await expectSectionBackgroundUrl(browser, HERO_URL_PLAYING);

  // Pause -> static fallback is shown.
  await clickPlayPauseButton(browser);
  await expectButtonState(browser, { paused: true });
  await expectHeroSrc(browser, HERO_URL_PAUSED);
  await expectSectionBackgroundUrl(browser, HERO_URL_PAUSED);
  await TestUtils.waitForCondition(
    () => Services.prefs.getBoolPref(ANIMATIONS_PAUSED_PREF, false),
    "Paused state should be saved to the pref"
  );

  // Resume -> animated source is restored.
  await clickPlayPauseButton(browser);
  await expectButtonState(browser, { paused: false });
  await expectHeroSrc(browser, HERO_URL_PLAYING);
  await expectSectionBackgroundUrl(browser, HERO_URL_PLAYING);
});

/**
 * When the user has prefers-reduced-motion: reduce set, the toggle should
 * mount in the paused state and the static fallback assets should be shown
 * without any user interaction.
 */
add_task(async function test_starts_paused_with_reduced_motion() {
  Services.prefs.clearUserPref(ANIMATIONS_PAUSED_PREF);
  await SpecialPowers.pushPrefEnv({
    set: [["ui.prefersReducedMotion", 1]],
  });
  const SCREENS = [
    {
      id: "AW_ANIMATED_REDUCED_MOTION",
      content: {
        position: "split",
        title: "Animated screen with fallback",
        background: BG_PLAYING,
        background_static: BG_PAUSED,
        hero_image: {
          url: HERO_URL_PLAYING,
          static_url: HERO_URL_PAUSED,
        },
        show_animation_toggle: true,
        primary_button: { label: "Next", action: { navigate: true } },
      },
    },
  ];
  const browser = await openAboutWelcome(JSON.stringify(SCREENS));
  await test_screen_content(
    browser,
    "renders split screen with play/pause button",
    [BUTTON_SELECTOR, HERO_IMG_SELECTOR]
  );
  await expectButtonState(browser, { paused: true });
  await expectHeroSrc(browser, HERO_URL_PAUSED);
  await expectSectionBackgroundUrl(browser, HERO_URL_PAUSED);
});

/**
 * A paused state saved by another onboarding surface (e.g. the Spotlight
 * Terms of Use modal) should take precedence over prefers-reduced-motion.
 */
add_task(async function test_starts_paused_from_saved_pref() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["ui.prefersReducedMotion", 0],
      [ANIMATIONS_PAUSED_PREF, true],
    ],
  });
  const SCREENS = [
    {
      id: "AW_ANIMATED_SAVED_PAUSED",
      content: {
        position: "split",
        title: "Animated screen with fallback",
        background: BG_PLAYING,
        background_static: BG_PAUSED,
        hero_image: {
          url: HERO_URL_PLAYING,
          static_url: HERO_URL_PAUSED,
        },
        show_animation_toggle: true,
        primary_button: { label: "Next", action: { navigate: true } },
      },
    },
  ];
  const browser = await openAboutWelcome(JSON.stringify(SCREENS));
  await expectButtonState(browser, { paused: true });
  await expectHeroSrc(browser, HERO_URL_PAUSED);
});
