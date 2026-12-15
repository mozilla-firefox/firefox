/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PlacesTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PlacesTestUtils.sys.mjs"
);

const PAGE_LANGUAGE_ANNOTATION = "places/pageLanguage";

async function getStoredPageLanguage(url) {
  const pageInfo = await PlacesUtils.history.fetch(url, {
    includeAnnotations: true,
  });
  return pageInfo?.annotations.get(PAGE_LANGUAGE_ANNOTATION);
}

async function loadAndIdentify(browser, url, win = window) {
  await loadNewPage(browser, url);
  const langTags = await getTranslationsParent(win).getLangTags();
  await PlacesTestUtils.promiseAsyncUpdates();
  return langTags;
}

add_task(async function test_page_language_is_stored() {
  const { cleanup, tab } = await loadTestPage({
    page: BLANK_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
    prefs: [["places.pageLanguage.featureGate", true]],
    permissionsUrls: [
      SPANISH_PAGE_SHORT_URL,
      SPANISH_PAGE_UNDECLARED_URL,
      SPANISH_PAGE_UNDECLARED_SHORT_URL,
      SPANISH_PAGE_MISMATCH_SHORT_URL,
    ],
  });
  const browser = tab.linkedBrowser;

  info("A confident identification without an html lang is stored.");
  await loadAndIdentify(browser, SPANISH_PAGE_UNDECLARED_URL);
  await TestUtils.waitForCondition(
    async () =>
      (await getStoredPageLanguage(SPANISH_PAGE_UNDECLARED_URL)) == "es",
    "Waiting for the language of the undeclared page to be stored"
  );

  info("A short page whose html lang matches the identification is stored.");
  await loadAndIdentify(browser, SPANISH_PAGE_SHORT_URL);
  await TestUtils.waitForCondition(
    async () => (await getStoredPageLanguage(SPANISH_PAGE_SHORT_URL)) == "es",
    "Waiting for the language of the short page to be stored"
  );

  info("A short page without an html lang is not stored.");
  let langTags = await loadAndIdentify(
    browser,
    SPANISH_PAGE_UNDECLARED_SHORT_URL
  );
  ok(!langTags.identified.confident, "The identification is not confident");
  is(
    await getStoredPageLanguage(SPANISH_PAGE_UNDECLARED_SHORT_URL),
    undefined,
    "No language was stored"
  );

  info("A short page whose html lang doesn't match is not stored.");
  langTags = await loadAndIdentify(browser, SPANISH_PAGE_MISMATCH_SHORT_URL);
  ok(!langTags.identified.confident, "The identification is not confident");
  is(
    await getStoredPageLanguage(SPANISH_PAGE_MISMATCH_SHORT_URL),
    undefined,
    "No language was stored"
  );

  await cleanup();
  await PlacesUtils.history.clear();
});

add_task(async function test_page_language_disabled() {
  const { cleanup, tab } = await loadTestPage({
    page: BLANK_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
    prefs: [["places.pageLanguage.featureGate", false]],
  });

  const langTags = await loadAndIdentify(tab.linkedBrowser, SPANISH_PAGE_URL);
  ok(langTags.identified.confident, "The identification is confident");
  is(
    await getStoredPageLanguage(SPANISH_PAGE_URL),
    undefined,
    "No language was stored while disabled"
  );

  await cleanup();
  await PlacesUtils.history.clear();
});

add_task(async function test_page_language_private_window() {
  await SpecialPowers.pushPrefEnv({
    set: [["places.pageLanguage.featureGate", true]],
  });
  await PlacesTestUtils.addVisits(SPANISH_PAGE_URL_2);

  const { cleanup } = await loadTestPage({
    page: BLANK_PAGE_URL,
    languagePairs: LANGUAGE_PAIRS,
  });
  const privateWin = await BrowserTestUtils.openNewBrowserWindow({
    private: true,
  });
  const tab = await BrowserTestUtils.openNewForegroundTab(
    privateWin.gBrowser,
    BLANK_PAGE_URL
  );

  const langTags = await loadAndIdentify(
    tab.linkedBrowser,
    SPANISH_PAGE_URL_2,
    privateWin
  );
  ok(langTags.identified.confident, "The identification is confident");
  is(
    await getStoredPageLanguage(SPANISH_PAGE_URL_2),
    undefined,
    "No language was stored from a private window"
  );

  await BrowserTestUtils.closeWindow(privateWin);
  await cleanup();
  await PlacesUtils.history.clear();
  await SpecialPowers.popPrefEnv();
});
