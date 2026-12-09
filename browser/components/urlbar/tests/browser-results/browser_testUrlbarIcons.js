/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

function getSwitcherIconUrl(win) {
  let el = win.gURLBar.querySelector(".searchmode-switcher");
  let override = win
    .getComputedStyle(el)
    .getPropertyValue("--button-icon-content");
  if (override) {
    return override.match(/url\("([^"]+)"\)/)?.[1];
  }
  return el.getAttribute("iconsrc");
}

let DEFAULT_ENGINE_ICON = null;

add_setup(async function setup() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.unifiedSearchButton.always", true]],
  });

  let engine = await SearchService.getDefault();
  DEFAULT_ENGINE_ICON = await engine.getIconURL();
  registerCleanupFunction(() => PlacesUtils.history.clear());
});

// When the urlbar is unfocused / empty, the icon should be the magnifying glass.
add_task(async function test_icon_is_search_glass_when_empty() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "data:text/html,"
  );

  await UrlbarTestUtils.promisePopupClose(window, () => {
    EventUtils.synthesizeKey("KEY_Escape");
  });

  Assert.equal(
    getSwitcherIconUrl(window),
    UrlbarShared.ICON.SEARCH_GLASS,
    "Icon is search glass when urlbar is unfocused"
  );

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "",
  });

  await TestUtils.waitForCondition(
    () => UrlbarTestUtils.searchModeSwitcherIconIs(window, DEFAULT_ENGINE_ICON),
    "Icon should be default engine icon when focused"
  );

  await BrowserTestUtils.removeTab(tab);
});

// When the user types a query and the top result is a search result,
// the icon should update to match the engine's icon.
add_task(async function test_icon_updates_to_engine_icon_on_search_result() {
  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "hello",
  });

  let engine = await SearchService.getDefault();
  await TestUtils.waitForCondition(() => {
    let result = window.gURLBar.view.getResultAtIndex(0);
    return (
      result?.type == UrlbarShared.RESULT_TYPE.SEARCH &&
      result?.payload?.engine == engine.name
    );
  }, "Waiting for a default engine SEARCH result at index 0");

  await TestUtils.waitForCondition(
    () => UrlbarTestUtils.searchModeSwitcherIconIs(window, DEFAULT_ENGINE_ICON),
    "Waiting for icon to update to the default engine's icon"
  );

  await UrlbarTestUtils.assertSearchModeSwitcherIcon(
    window,
    DEFAULT_ENGINE_ICON,
    "Icon should match the default engine's icon"
  );

  await UrlbarTestUtils.promisePopupClose(window);
});

// When the top result is a URL result, the icon should be the globe.
add_task(async function test_icon_updates_to_globe_on_url_result() {
  await PlacesTestUtils.addVisits("https://example.com");

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "example.com",
  });

  await TestUtils.waitForCondition(() => {
    let result = window.gURLBar.view.getResultAtIndex(0);
    return result?.type == UrlbarShared.RESULT_TYPE.URL;
  }, "Waiting for a URL result at index 0");

  await TestUtils.waitForCondition(
    () => getSwitcherIconUrl(window) == UrlbarShared.ICON.GLOBE,
    "Waiting for icon to update to globe for URL result"
  );

  Assert.equal(
    getSwitcherIconUrl(window),
    UrlbarShared.ICON.GLOBE,
    "Icon should be the globe when the top result is a URL"
  );

  await UrlbarTestUtils.promisePopupClose(window);
});

// When the top result is an autofill result, the icon should be the globe.
add_task(async function test_icon_updates_to_globe_on_autofill_result() {
  await PlacesTestUtils.addVisits("https://example.com/autofill-test");

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "example.com/autofill",
  });

  await TestUtils.waitForCondition(() => {
    let result = window.gURLBar.view.getResultAtIndex(0);
    return result?.autofill;
  }, "Waiting for an autofill result at index 0");

  await TestUtils.waitForCondition(
    () => getSwitcherIconUrl(window) == UrlbarShared.ICON.GLOBE,
    "Waiting for icon to update to globe for autofill result"
  );

  Assert.equal(
    getSwitcherIconUrl(window),
    UrlbarShared.ICON.GLOBE,
    "Icon should be the globe when the top result is autofilled"
  );

  await UrlbarTestUtils.promisePopupClose(window);
});

add_task(async function test_icon_updates() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.unifiedSearchButton.historyInSearchMode", true],
      ["browser.search.suggest.enabled", false],
    ],
  });

  await PlacesTestUtils.addVisits("https://example.com");

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "example.com",
  });

  await TestUtils.waitForCondition(() => {
    let result = window.gURLBar.view.getResultAtIndex(0);
    return result?.type == UrlbarShared.RESULT_TYPE.URL;
  }, "Waiting for a URL result at index 0");

  await TestUtils.waitForCondition(
    () => getSwitcherIconUrl(window) == UrlbarShared.ICON.GLOBE,
    "Waiting for icon to update to globe for URL result"
  );

  // Enter the searchMode for the default engine.
  EventUtils.synthesizeKey("KEY_ArrowDown", { accelKey: true }, window);
  EventUtils.synthesizeKey("KEY_ArrowUp", { accelKey: true }, window);

  await TestUtils.waitForCondition(
    () => UrlbarTestUtils.searchModeSwitcherIconIs(window, DEFAULT_ENGINE_ICON),
    "Switch to engine icon to indicate change in search mode"
  );

  EventUtils.synthesizeKey("KEY_Backspace");
  await UrlbarTestUtils.promiseSearchComplete(window);
  EventUtils.sendString("m");
  await UrlbarTestUtils.promiseSearchComplete(window);

  // The visited URL isn't the heuristic in search mode, so the engine icon
  // stays.
  Assert.equal(
    window.gURLBar.view.getResultAtIndex(0)?.type,
    UrlbarShared.RESULT_TYPE.SEARCH,
    "The heuristic is a search after the user has typed"
  );
  Assert.ok(
    await UrlbarTestUtils.searchModeSwitcherIconIs(window, DEFAULT_ENGINE_ICON),
    "Icon stays the engine icon when the user has typed"
  );

  await UrlbarTestUtils.exitSearchMode(window, { backspace: true });
  await UrlbarTestUtils.promisePopupClose(window);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_superseded_icon_update_does_not_paint() {
  let engine = SearchService.visibleEngines[1];
  let engineIcon = await engine.getIconURL();

  gURLBar.searchMode = { engineName: engine.name };
  await TestUtils.waitForCondition(
    () => getSwitcherIconUrl(window) == engineIcon,
    "The engine's icon is shown while its search mode is active"
  );

  // Hold this lookup, which starts in search mode, so the update that leaves
  // search mode finishes first, as a tab switch can make it.
  let { promise: held, resolve: release } = Promise.withResolvers();
  let store = gURLBar.controller.engineStore;
  store.init = () => {
    delete store.init;
    return held;
  };
  let superseded = gURLBar.searchModeSwitcher.updateSearchIcon({
    searchModeChanged: true,
  });

  gURLBar.searchMode = null;
  await TestUtils.waitForCondition(
    () => getSwitcherIconUrl(window) != engineIcon,
    "The icon leaves the engine's search mode with it"
  );

  release();
  await superseded;
  Assert.notEqual(
    getSwitcherIconUrl(window),
    engineIcon,
    "The superseded lookup did not paint the engine's icon again"
  );
});
