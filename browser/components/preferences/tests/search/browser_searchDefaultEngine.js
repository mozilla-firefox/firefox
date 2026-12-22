/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/*
 * Tests the functionality of the default search engine and separate private
 * default search engine dropdowns on about:preferences#search.
 */

const { SearchTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/SearchTestUtils.sys.mjs"
);

SearchTestUtils.init(this);

// Nearly every task here opens about:preferences#search, and each open costs
// tens of seconds under test-verify's chaos mode, so request a longer timeout.
requestLongerTimeout(8);

add_setup(async function () {
  await SearchTestUtils.installSearchExtension({
    name: "engine1",
    search_url: "https://example.com/engine1",
    search_url_get_params: "search={searchTerms}",
  });
  await SearchTestUtils.installSearchExtension({
    name: "engine2",
    search_url: "https://example.com/engine2",
    search_url_get_params: "search={searchTerms}",
  });

  const defaultEngine = await SearchService.getDefault();
  const defaultPrivateEngine = await SearchService.getDefaultPrivate();

  registerCleanupFunction(async () => {
    await SearchService.setDefault(
      defaultEngine,
      SearchService.CHANGE_REASON.UNKNOWN
    );
    await SearchService.setDefaultPrivate(
      defaultPrivateEngine,
      SearchService.CHANGE_REASON.UNKNOWN
    );
  });
});

add_task(async function test_openWithPrivateDefaultNotEnabledFirst() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.separatePrivateDefault.featureGate", false],
      ["browser.search.separatePrivateDefault.enabled", false],
    ],
  });

  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const doc = gBrowser.selectedBrowser.contentDocument;
  const separateEngineCheckbox = doc.getElementById(
    "browserSeparateDefaultEngine"
  ).parentElement;
  const privateDefaultDropdown = doc.getElementById("defaultPrivateEngine");

  Assert.ok(
    separateEngineCheckbox.hidden,
    "Should have hidden the separate search engine checkbox"
  );
  Assert.ok(
    separateEngineCheckbox.hidden &&
      separateEngineCheckbox.contains(privateDefaultDropdown),
    "Should have hidden the private engine selection box"
  );

  await SpecialPowers.pushPrefEnv({
    set: [["browser.search.separatePrivateDefault.featureGate", true]],
  });

  Assert.ok(
    !separateEngineCheckbox.hidden,
    "Should have displayed the separate search engine checkbox"
  );
  Assert.ok(
    BrowserTestUtils.isVisible(privateDefaultDropdown),
    "Private engine selection box should be visible"
  );

  await SpecialPowers.pushPrefEnv({
    set: [["browser.search.separatePrivateDefault.enabled", true]],
  });

  Assert.ok(
    !separateEngineCheckbox.hidden,
    "Should still be displaying the separate search engine checkbox"
  );
  Assert.ok(
    !privateDefaultDropdown.disabled,
    "Private engine selection box should be enabled"
  );

  gBrowser.removeCurrentTab();
});

add_task(async function test_openWithPrivateDefaultEnabledFirst() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.separatePrivateDefault.featureGate", true],
      ["browser.search.separatePrivateDefault.enabled", true],
    ],
  });

  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const doc = gBrowser.selectedBrowser.contentDocument;
  const separateEngineCheckbox = doc.getElementById(
    "browserSeparateDefaultEngine"
  ).parentElement;
  const privateDefaultDropdown = doc.getElementById("defaultPrivateEngine");

  Assert.ok(
    !separateEngineCheckbox.hidden,
    "Should not have hidden the separate search engine checkbox"
  );
  Assert.ok(
    !privateDefaultDropdown.shadowRoot.getElementById("input").disabled,
    "Private engine selection box should be enabled"
  );

  await SpecialPowers.pushPrefEnv({
    set: [["browser.search.separatePrivateDefault.enabled", false]],
  });

  Assert.ok(
    !separateEngineCheckbox.hidden,
    "Should not have hidden the separate search engine checkbox"
  );
  Assert.ok(
    BrowserTestUtils.isVisible(privateDefaultDropdown),
    "Private engine selection box should be visible"
  );

  await SpecialPowers.pushPrefEnv({
    set: [["browser.search.separatePrivateDefault.featureGate", false]],
  });

  Assert.ok(
    separateEngineCheckbox.hidden,
    "Should have hidden the separate private engine checkbox"
  );
  Assert.ok(
    separateEngineCheckbox.hidden &&
      separateEngineCheckbox.contains(privateDefaultDropdown),
    "Should have hidden the private engine selection box"
  );

  gBrowser.removeCurrentTab();
});

add_task(async function test_separatePrivateDefault() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.separatePrivateDefault.featureGate", true],
      ["browser.search.separatePrivateDefault.enabled", false],
    ],
  });

  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const doc = gBrowser.selectedBrowser.contentDocument;
  const separateEngineCheckbox = doc.getElementById(
    "browserSeparateDefaultEngine"
  );
  const privateDefaultDropdown = doc.getElementById("defaultPrivateEngine");

  Assert.ok(
    BrowserTestUtils.isVisible(privateDefaultDropdown),
    "Private engine selection box should be visible"
  );

  separateEngineCheckbox.click();
  await separateEngineCheckbox.parentElement.updateComplete;

  Assert.ok(
    Services.prefs.getBoolPref("browser.search.separatePrivateDefault.enabled"),
    "Should have correctly set the pref"
  );
  Assert.ok(
    !privateDefaultDropdown.shadowRoot.getElementById("input").disabled,
    "Private engine selection box should be enabled"
  );

  // Await the SearchService update to finish syncing the backend preference.
  let prefChangePromise = TestUtils.waitForPrefChange(
    "browser.search.separatePrivateDefault.enabled"
  );
  separateEngineCheckbox.click();
  await separateEngineCheckbox.parentElement.updateComplete;
  await prefChangePromise;

  Assert.ok(
    !Services.prefs.getBoolPref(
      "browser.search.separatePrivateDefault.enabled"
    ),
    "Should have correctly turned the pref off"
  );
  Assert.ok(
    BrowserTestUtils.isVisible(privateDefaultDropdown),
    "Private engine selection box should be visible"
  );

  gBrowser.removeCurrentTab();
});

async function setDefaultEngine(
  testPrivate,
  currentEngineName,
  expectedEngineName
) {
  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const doc = gBrowser.selectedBrowser.contentDocument;
  const input = doc.getElementById(
    testPrivate ? "defaultPrivateEngine" : "defaultEngineNormal"
  );
  const defaultEngineSelector = input.inputEl;
  const defaultEnginePopup = input.panelList;

  Assert.ok(
    input.value.startsWith(currentEngineName),
    "Should have the correct engine as default on first open"
  );

  const popupShown = BrowserTestUtils.waitForEvent(defaultEnginePopup, "shown");
  EventUtils.synthesizeMouseAtCenter(
    defaultEngineSelector,
    {},
    defaultEngineSelector.documentGlobal
  );
  await popupShown;

  const items = Array.from(defaultEnginePopup.children);
  const engine2Item = items.find(item =>
    item.textContent.includes(expectedEngineName)
  );

  const defaultChanged = SearchTestUtils.promiseSearchNotification(
    testPrivate ? "engine-default-private" : "engine-default",
    "browser-search-engine-modified"
  );
  // Waiting for popupHiding here seemed to cause a race condition, however
  // as we're really just interested in the notification, we'll just use
  // that here.
  EventUtils.synthesizeMouseAtCenter(
    engine2Item,
    {},
    engine2Item.documentGlobal
  );
  await defaultChanged;

  const newDefault = testPrivate
    ? await SearchService.getDefaultPrivate()
    : await SearchService.getDefault();
  Assert.equal(
    newDefault.name,
    expectedEngineName,
    "Should have changed the default engine to engine2"
  );
}

add_task(async function test_setDefaultEngine() {
  const engine1 = SearchService.getEngineByName("engine1");

  // Set an initial default so we have a known engine.
  await SearchService.setDefault(engine1, SearchService.CHANGE_REASON.UNKNOWN);

  Services.telemetry.clearEvents();
  Services.fog.testResetFOG();

  await setDefaultEngine(false, "engine1", "engine2");

  let snapshot = Glean.searchEngineDefault.changed.testGetValue();
  delete snapshot[0].timestamp;
  Assert.deepEqual(
    snapshot[0],
    {
      category: "search.engine.default",
      name: "changed",
      extra: {
        change_reason: "user",
        previous_engine_id: engine1.telemetryId,
        new_engine_id: "other-engine2",
        new_display_name: "engine2",
        new_load_path: "[addon]engine2@tests.mozilla.org",
        new_submission_url: "",
      },
    },
    "Should have received the correct event details"
  );

  gBrowser.removeCurrentTab();
});

add_task(async function test_defaultEngineDropdownClosesOnSecondClick() {
  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const doc = gBrowser.selectedBrowser.contentDocument;
  const input = doc.getElementById("defaultEngineNormal");
  const defaultEngineSelector = input.inputEl;
  const defaultEnginePopup = input.panelList;

  Assert.ok(!defaultEnginePopup.open, "Dropdown should be closed initially");

  const popupShown = BrowserTestUtils.waitForEvent(defaultEnginePopup, "shown");
  EventUtils.synthesizeMouseAtCenter(
    defaultEngineSelector,
    {},
    defaultEngineSelector.documentGlobal
  );
  await popupShown;

  Assert.ok(
    defaultEnginePopup.open,
    "Dropdown should be open after clicking the default engine"
  );
  Assert.equal(
    defaultEngineSelector.getAttribute("aria-expanded"),
    "true",
    "Should have marked the dropdown as expanded"
  );

  const valueBeforeSecondClick = input.value;
  const popupHidden = BrowserTestUtils.waitForEvent(
    defaultEnginePopup,
    "hidden"
  );
  EventUtils.synthesizeMouseAtCenter(
    defaultEngineSelector,
    {},
    defaultEngineSelector.documentGlobal
  );
  await popupHidden;

  Assert.ok(
    !defaultEnginePopup.open,
    "Dropdown should be closed after clicking the default engine again"
  );
  Assert.equal(
    defaultEngineSelector.getAttribute("aria-expanded"),
    "false",
    "Should have marked the dropdown as collapsed"
  );
  // If the open dropdown covered the trigger, the second click would land on a
  // panel-item and select an engine, which also hides the panel.
  Assert.equal(
    input.value,
    valueBeforeSecondClick,
    "Second click should have toggled the dropdown, not selected an engine"
  );

  gBrowser.removeCurrentTab();
});

add_task(async function test_privateDefaultEngineResetOnUncheck() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.separatePrivateDefault.featureGate", true],
      ["browser.search.separatePrivateDefault.enabled", true],
    ],
  });

  const engine1 = SearchService.getEngineByName("engine1");
  await SearchService.setDefaultPrivate(
    engine1,
    SearchService.CHANGE_REASON.UNKNOWN
  );

  Assert.equal(
    (await SearchService.getDefaultPrivate()).name,
    "engine1",
    "engine1 should be the private default before unchecking"
  );

  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const doc = gBrowser.selectedBrowser.contentDocument;
  const separateEngineCheckbox = doc.getElementById(
    "browserSeparateDefaultEngine"
  );

  let prefChangePromise = TestUtils.waitForPrefChange(
    "browser.search.separatePrivateDefault.enabled"
  );
  separateEngineCheckbox.click();
  await separateEngineCheckbox.parentElement.updateComplete;
  await prefChangePromise;

  Assert.ok(
    !Services.prefs.getBoolPref(
      "browser.search.separatePrivateDefault.enabled"
    ),
    "Pref should be false after unchecking"
  );

  prefChangePromise = TestUtils.waitForPrefChange(
    "browser.search.separatePrivateDefault.enabled"
  );
  separateEngineCheckbox.click();
  await separateEngineCheckbox.parentElement.updateComplete;
  await prefChangePromise;

  Assert.ok(
    Services.prefs.getBoolPref("browser.search.separatePrivateDefault.enabled"),
    "Pref should be true after re-checking"
  );

  Assert.notEqual(
    (await SearchService.getDefaultPrivate()).name,
    "engine1",
    "Private default should have been cleared when unchecked and not restored to engine1 on re-check"
  );

  gBrowser.removeCurrentTab();
});

add_task(async function test_setPrivateDefaultEngine() {
  Services.telemetry.clearEvents();
  Services.fog.testResetFOG();

  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.separatePrivateDefault.featureGate", true],
      ["browser.search.separatePrivateDefault.enabled", true],
    ],
  });

  const engine2 = SearchService.getEngineByName("engine2");

  // Set an initial default so we have a known engine.
  await SearchService.setDefaultPrivate(
    engine2,
    SearchService.CHANGE_REASON.UNKNOWN
  );

  Services.telemetry.clearEvents();
  Services.fog.testResetFOG();

  await setDefaultEngine(true, "engine2", "engine1");

  let snapshot = Glean.searchEnginePrivate.changed.testGetValue();
  delete snapshot[0].timestamp;
  console.log(snapshot);
  Assert.deepEqual(
    snapshot[0],
    {
      category: "search.engine.private",
      name: "changed",
      extra: {
        change_reason: "user",
        previous_engine_id: engine2.telemetryId,
        new_engine_id: "other-engine1",
        new_display_name: "engine1",
        new_load_path: "[addon]engine1@tests.mozilla.org",
        new_submission_url: "",
      },
    },
    "Should have received the correct event details"
  );

  gBrowser.removeCurrentTab();
});

add_task(async function test_permanentPBUsesPrivateDefault() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.privatebrowsing.autostart", true],
      ["browser.search.separatePrivateDefault.featureGate", true],
      ["browser.search.separatePrivateDefault.enabled", true],
    ],
  });

  await SearchTestUtils.installSearchExtension({
    name: "engine3",
    search_url: "https://example.com/engine3",
    search_url_get_params: "search={searchTerms}",
  });

  const engine1 = SearchService.getEngineByName("engine1");
  const engine2 = SearchService.getEngineByName("engine2");
  await SearchService.setDefault(engine1, SearchService.CHANGE_REASON.UNKNOWN);
  await SearchService.setDefaultPrivate(
    engine2,
    SearchService.CHANGE_REASON.UNKNOWN
  );

  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const doc = gBrowser.selectedBrowser.contentDocument;
  const separateEngineCheckbox = doc.getElementById(
    "browserSeparateDefaultEngine"
  ).parentElement;
  const input = doc.getElementById("defaultEngineNormal");

  info(
    "Check private default engine is shown in main dropdown and the separate private engine checkbox is hidden"
  );
  Assert.ok(
    separateEngineCheckbox.hidden,
    "Should have hidden the separate private search engine checkbox when in permanent private browsing mode"
  );
  Assert.ok(
    input.value.startsWith("engine2"),
    "Should show the private default engine in the default engine dropdown"
  );

  info("Pick a new private default search engine from the main dropdown");
  const popupShown = BrowserTestUtils.waitForEvent(input.panelList, "shown");
  EventUtils.synthesizeMouseAtCenter(
    input.inputEl,
    {},
    input.inputEl.documentGlobal
  );
  await popupShown;

  const engine3Item = Array.from(input.panelList.children).find(item =>
    item.textContent.includes("engine3")
  );
  const defaultChanged = SearchTestUtils.promiseSearchNotification(
    "engine-default-private",
    "browser-search-engine-modified"
  );
  EventUtils.synthesizeMouseAtCenter(
    engine3Item,
    {},
    engine3Item.documentGlobal
  );
  await defaultChanged;

  Assert.equal(
    (await SearchService.getDefaultPrivate()).name,
    "engine3",
    "Should have changed the private default engine"
  );
  Assert.equal(
    (await SearchService.getDefault()).name,
    "engine1",
    "Should not have changed the normal default engine"
  );

  gBrowser.removeCurrentTab();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_permanentPBWithoutPrivateDefault() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.separatePrivateDefault.featureGate", true],
      ["browser.search.separatePrivateDefault.enabled", true],
    ],
  });

  const engine1 = SearchService.getEngineByName("engine1");
  const engine2 = SearchService.getEngineByName("engine2");
  await SearchService.setDefault(engine1, SearchService.CHANGE_REASON.UNKNOWN);
  await SearchService.setDefaultPrivate(
    engine2,
    SearchService.CHANGE_REASON.UNKNOWN
  );

  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.privatebrowsing.autostart", true],
      ["browser.search.separatePrivateDefault.enabled", false],
      ["browser.search.separatePrivateDefault.featureGate", false],
    ],
  });

  await openPreferencesViaOpenPreferencesAPI("search", { leaveOpen: true });

  const input = gBrowser.selectedBrowser.contentDocument.getElementById(
    "defaultEngineNormal"
  );
  Assert.ok(
    input.value.startsWith("engine1"),
    "Should show the normal default engine when there is no separate private default"
  );

  gBrowser.removeCurrentTab();
  await SpecialPowers.popPrefEnv();
  await SpecialPowers.popPrefEnv();
});
