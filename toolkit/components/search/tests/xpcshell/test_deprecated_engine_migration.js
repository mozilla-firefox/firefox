/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that deprecated config engines are migrated to user search engines
 * when they have been used recently or are the default engine.
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  ConfigSearchEngine:
    "moz-src:///toolkit/components/search/ConfigSearchEngine.sys.mjs",
  FormHistory: "resource://gre/modules/FormHistory.sys.mjs",
  UserSearchEngine:
    "moz-src:///toolkit/components/search/UserSearchEngine.sys.mjs",
});

const DEPRECATED_ENGINE_NAME = "Deprecated Engine";
const DAY_IN_MS = 24 * 60 * 60 * 1000;

function createConfig(deprecated) {
  return [
    { identifier: "appDefault" },
    {
      identifier: "deprecatedEngine",
      base: {
        name: DEPRECATED_ENGINE_NAME,
        aliases: ["deprecated"],
        deprecated,
        urls: {
          search: {
            base: "https://example.com/search",
            params: [{ name: "foo", value: "bar" }],
            searchTermParamName: "q",
          },
          suggestions: {
            base: "https://example.com/suggest",
            searchTermParamName: "q",
          },
        },
      },
    },
  ];
}

let notificationBoxStub;

add_setup(async function () {
  let client = RemoteSettings("search-config-icons");
  await client.db.clear();
  await insertRecordIntoCollection(client, {
    filename: "svgIcon.svg",
    engineIdentifiers: ["deprecatedEngine"],
    imageSize: 16,
  });

  SearchTestUtils.setRemoteSettingsConfig(createConfig(false));
  await SearchService.init();

  notificationBoxStub = sinon.stub(
    SearchService,
    "_showRemovalOfSearchEngineNotificationBox"
  );
  registerCleanupFunction(() => sinon.restore());
});

/**
 * Resets the configuration so that the deprecated engine is no longer
 * deprecated and removes any user engines and form history.
 */
async function resetState() {
  Services.prefs.clearUserPref(
    "browser.search.separatePrivateDefault.featureGate"
  );
  Services.prefs.clearUserPref("browser.search.separatePrivateDefault.enabled");
  for (let engine of await SearchService.getEngines()) {
    if (engine instanceof UserSearchEngine) {
      await SearchService.removeEngine(engine);
    }
  }
  await FormHistory.update({
    op: "remove",
    fieldname: "searchbar-history",
  });
  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(false));
  // The hidden and deprecation checked attributes are remembered for removed
  // config engines, so ensure they are reset from previous tests.
  let deprecatedEngine = SearchService.getEngineById("deprecatedEngine");
  deprecatedEngine.hidden = false;
  deprecatedEngine.clearAttr(ConfigSearchEngine.DEPRECATION_CHECKED_ATTRIBUTE);
  let appDefault = SearchService.getEngineById("appDefault");
  await SearchService.setDefault(
    appDefault,
    SearchService.CHANGE_REASON.UNKNOWN
  );
  await SearchService.setDefaultPrivate(
    appDefault,
    SearchService.CHANGE_REASON.UNKNOWN
  );
  notificationBoxStub.resetHistory();
}

async function addFormHistory(lastUsed = Date.now()) {
  await FormHistory.update({
    op: "add",
    fieldname: "searchbar-history",
    value: "test search",
    source: DEPRECATED_ENGINE_NAME,
    firstUsed: lastUsed * 1000,
    lastUsed: lastUsed * 1000,
  });
}

function setUserAttributes() {
  let engine = SearchService.getEngineById("deprecatedEngine");
  engine.alias = "myalias";
  engine.hideOneOffButton = true;
  engine.setAttr("order", 5);
}

async function restartSearchService() {
  await promiseAfterSettings();
  SearchService.reset();
  await SearchService.init();
}

async function assertMigrated() {
  Assert.ok(
    !SearchService.getEngineById("deprecatedEngine"),
    "Should have removed the deprecated config engine"
  );
  let engine = SearchService.getEngineByName(DEPRECATED_ENGINE_NAME);
  Assert.ok(
    engine instanceof UserSearchEngine,
    "Should have created a user search engine"
  );
  Assert.equal(
    engine.getSubmission("test").uri.spec,
    "https://example.com/search?foo=bar&q=test",
    "Should have the same search URL"
  );
  Assert.equal(
    engine.getSubmission("test", SearchUtils.URL_TYPE.SUGGEST_JSON).uri.spec,
    "https://example.com/suggest?q=test",
    "Should have the same suggestions URL"
  );
  Assert.deepEqual(
    engine.aliases,
    ["myalias", "@deprecated"],
    "Should have kept the aliases"
  );
  Assert.equal(engine.getAttr("order"), 5, "Should have kept the order");
  Assert.ok(
    !engine.hideOneOffButton,
    "Should not have copied the hideOneOffButton setting"
  );
  Assert.ok(
    (await engine.getIconURL()).startsWith("data:image/svg+xml;base64,"),
    "Should have copied the icon"
  );
  return engine;
}

function assertNotMigrated() {
  Assert.ok(
    !SearchService.getEngineById("deprecatedEngine"),
    "Should have removed the deprecated config engine"
  );
  Assert.ok(
    !SearchService.getEngineByName(DEPRECATED_ENGINE_NAME),
    "Should not have created a user search engine"
  );
}

add_task(async function test_reload_used_recently() {
  await resetState();
  setUserAttributes();
  await addFormHistory();

  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));

  await assertMigrated();
  Assert.equal(
    SearchService.defaultEngine.id,
    "appDefault",
    "Should not have changed the default engine"
  );
});

add_task(async function test_reload_not_used_recently() {
  await resetState();
  await addFormHistory(Date.now() - 31 * DAY_IN_MS);

  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));

  assertNotMigrated();
});

add_task(async function test_reload_hidden() {
  await resetState();
  await addFormHistory();
  let engine = SearchService.getEngineById("deprecatedEngine");
  await SearchService.setDefault(engine, SearchService.CHANGE_REASON.UNKNOWN);
  engine.hidden = true;

  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));

  assertNotMigrated();
});

add_task(async function test_reload_default() {
  await resetState();
  setUserAttributes();
  await SearchService.setDefault(
    SearchService.getEngineById("deprecatedEngine"),
    SearchService.CHANGE_REASON.UNKNOWN
  );

  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));

  let engine = await assertMigrated();
  Assert.equal(
    SearchService.defaultEngine,
    engine,
    "Should have kept the migrated engine as default"
  );
  Assert.ok(
    notificationBoxStub.notCalled,
    "Should not have shown the removal notification box"
  );

  await restartSearchService();
  Assert.equal(
    SearchService.defaultEngine.name,
    DEPRECATED_ENGINE_NAME,
    "Should have kept the migrated engine as default after restart"
  );
});

add_task(async function test_reload_private_default() {
  await resetState();
  setUserAttributes();
  Services.prefs.setBoolPref(
    "browser.search.separatePrivateDefault.featureGate",
    true
  );
  Services.prefs.setBoolPref(
    "browser.search.separatePrivateDefault.enabled",
    true
  );
  await SearchService.setDefaultPrivate(
    SearchService.getEngineById("deprecatedEngine"),
    SearchService.CHANGE_REASON.UNKNOWN
  );

  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));

  let engine = await assertMigrated();
  Assert.equal(
    SearchService.defaultPrivateEngine,
    engine,
    "Should have kept the migrated engine as private default"
  );
  Assert.equal(
    SearchService.defaultEngine.id,
    "appDefault",
    "Should not have changed the default engine"
  );
});

add_task(async function test_startup_used_recently() {
  await resetState();
  setUserAttributes();
  await addFormHistory();

  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(createConfig(true));
  await SearchService.init();

  await assertMigrated();
  Assert.equal(
    SearchService.defaultEngine.id,
    "appDefault",
    "Should not have changed the default engine"
  );

  await restartSearchService();
  Assert.equal(
    (await SearchService.getEngines()).filter(
      e => e.name == DEPRECATED_ENGINE_NAME
    ).length,
    1,
    "Should not have duplicated the engine after restart"
  );
});

add_task(async function test_startup_not_used() {
  await resetState();

  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(createConfig(true));
  await SearchService.init();

  assertNotMigrated();
});

add_task(async function test_startup_default() {
  await resetState();
  setUserAttributes();
  await SearchService.setDefault(
    SearchService.getEngineById("deprecatedEngine"),
    SearchService.CHANGE_REASON.UNKNOWN
  );

  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(createConfig(true));
  await SearchService.init();

  let engine = await assertMigrated();
  Assert.equal(
    SearchService.defaultEngine,
    engine,
    "Should have kept the migrated engine as default"
  );
  Assert.ok(
    notificationBoxStub.notCalled,
    "Should not have shown the removal notification box"
  );

  await restartSearchService();
  Assert.equal(
    SearchService.defaultEngine.name,
    DEPRECATED_ENGINE_NAME,
    "Should have kept the migrated engine as default after restart"
  );
});

add_task(async function test_startup_private_default() {
  await resetState();
  setUserAttributes();
  Services.prefs.setBoolPref(
    "browser.search.separatePrivateDefault.featureGate",
    true
  );
  Services.prefs.setBoolPref(
    "browser.search.separatePrivateDefault.enabled",
    true
  );
  await SearchService.setDefaultPrivate(
    SearchService.getEngineById("deprecatedEngine"),
    SearchService.CHANGE_REASON.UNKNOWN
  );

  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(createConfig(true));
  await SearchService.init();

  let engine = await assertMigrated();
  Assert.equal(
    SearchService.defaultPrivateEngine,
    engine,
    "Should have kept the migrated engine as private default"
  );
  Assert.equal(
    SearchService.defaultEngine.id,
    "appDefault",
    "Should not have changed the default engine"
  );
  Assert.ok(
    notificationBoxStub.notCalled,
    "Should not have shown the removal notification box"
  );

  await restartSearchService();
  Assert.equal(
    SearchService.defaultPrivateEngine.name,
    DEPRECATED_ENGINE_NAME,
    "Should have kept the migrated engine as private default after restart"
  );
});

add_task(async function test_startup_hidden_default() {
  await resetState();
  let engine = SearchService.getEngineById("deprecatedEngine");
  await SearchService.setDefault(engine, SearchService.CHANGE_REASON.UNKNOWN);
  engine.hidden = true;

  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(createConfig(true));
  await SearchService.init();

  assertNotMigrated();
});

add_task(async function test_startup_renamed_not_migrated_again() {
  await resetState();
  setUserAttributes();
  await addFormHistory();

  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(createConfig(true));
  await SearchService.init();

  let engine = await assertMigrated();
  engine.rename("Renamed Engine");

  await restartSearchService();
  Assert.ok(
    !SearchService.getEngineByName(DEPRECATED_ENGINE_NAME),
    "Should not have migrated the engine again"
  );
  Assert.ok(
    SearchService.getEngineByName("Renamed Engine"),
    "Should have kept the renamed engine"
  );
});

add_task(async function test_startup_removed_not_migrated_again() {
  await resetState();
  setUserAttributes();
  await addFormHistory();

  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(createConfig(true));
  await SearchService.init();

  let engine = await assertMigrated();
  await SearchService.removeEngine(engine);

  await restartSearchService();
  assertNotMigrated();
});

add_task(async function test_reload_renamed_not_migrated_on_startup() {
  await resetState();
  setUserAttributes();
  await addFormHistory();

  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));
  let engine = await assertMigrated();
  engine.rename("Renamed Engine");

  await restartSearchService();
  Assert.ok(
    !SearchService.getEngineByName(DEPRECATED_ENGINE_NAME),
    "Should not have migrated the engine again"
  );
  Assert.ok(
    SearchService.getEngineByName("Renamed Engine"),
    "Should have kept the renamed engine"
  );
});

add_task(async function test_reload_already_checked() {
  await resetState();
  await addFormHistory();
  SearchService.getEngineById("deprecatedEngine").setAttr(
    ConfigSearchEngine.DEPRECATION_CHECKED_ATTRIBUTE,
    true
  );

  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));

  assertNotMigrated();
});
