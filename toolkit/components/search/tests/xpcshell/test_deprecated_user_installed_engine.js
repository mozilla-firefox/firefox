/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that deprecated config engines that are installed by the user (e.g. via
 * contextual search) are installed as user search engines.
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  UserInstalledConfigEngine:
    "moz-src:///toolkit/components/search/ConfigSearchEngine.sys.mjs",
  UserSearchEngine:
    "moz-src:///toolkit/components/search/UserSearchEngine.sys.mjs",
});

const ENGINE_NAME = "Additional Engine";
const SECOND_ENGINE_NAME = "Second Additional Engine";

function createEngineConfig(identifier, name, host, deprecated) {
  return {
    identifier,
    base: {
      name,
      deprecated,
      partner: { default: { code: "pc1" } },
      urls: {
        search: {
          base: `https://${host}/search`,
          params: [
            { name: "foo", value: "bar" },
            { name: "pc", value: "{partnerCode}" },
            { name: "exp", experimentConfig: "testPref" },
          ],
          searchTermParamName: "q",
        },
      },
    },
    variants: [{ environment: { regions: ["de"] } }],
  };
}

function createConfig(deprecated) {
  return [
    { identifier: "appDefault" },
    createEngineConfig("additional", ENGINE_NAME, "example.net", deprecated),
    createEngineConfig(
      "additional2",
      SECOND_ENGINE_NAME,
      "example.org",
      deprecated
    ),
  ];
}

add_setup(async function () {
  Services.prefs
    .getDefaultBranch("browser.search.param.")
    .setCharPref("testPref", "exp1");
  SearchTestUtils.setRemoteSettingsConfig(createConfig(false));
  await SearchService.init();
});

async function restartSearchService(config) {
  await promiseAfterSettings();
  SearchService.reset();
  SearchTestUtils.setRemoteSettingsConfig(config);
  await SearchService.init();
}

add_task(async function test_find_by_host_not_deprecated() {
  let engine =
    await SearchService.findContextualSearchEngineByHost("example.net");
  Assert.ok(
    engine instanceof UserInstalledConfigEngine,
    "Should have returned a user installed config engine"
  );
  Assert.ok(!engine.deprecated, "Should not be marked as deprecated");
  Assert.equal(
    engine.getSubmission("test").uri.spec,
    "https://example.net/search?foo=bar&pc=pc1&exp=exp1&q=test",
    "Should have the partner code and experiment parameters"
  );
});

add_task(async function test_find_by_host_deprecated() {
  await SearchTestUtils.updateRemoteSettingsConfig(createConfig(true));

  let engine =
    await SearchService.findContextualSearchEngineByHost("example.net");
  Assert.ok(
    engine instanceof UserInstalledConfigEngine,
    "Should have returned a user installed config engine"
  );
  Assert.ok(engine.deprecated, "Should be marked as deprecated");
});

add_task(async function test_install_prompt_tracked_per_deprecated_engine() {
  let first =
    await SearchService.findContextualSearchEngineByHost("example.net");
  let second =
    await SearchService.findContextualSearchEngineByHost("example.org");

  Assert.ok(
    !(await SearchService.shouldShowInstallPrompt(first)),
    "Should not prompt on the first use of the first engine"
  );
  Assert.ok(
    !(await SearchService.shouldShowInstallPrompt(second)),
    "Should not prompt on the first use of the second engine"
  );
  Assert.ok(
    await SearchService.shouldShowInstallPrompt(second),
    "Should prompt on the second use of the second engine"
  );
  Assert.ok(
    await SearchService.shouldShowInstallPrompt(first),
    "Should prompt on the second use of the first engine"
  );
});

add_task(async function test_add_deprecated_engine() {
  let engine =
    await SearchService.findContextualSearchEngineByHost("example.net");
  await SearchService.addSearchEngine(engine);

  let addedEngine = SearchService.getEngineByName(ENGINE_NAME);
  Assert.ok(
    addedEngine instanceof UserSearchEngine,
    "Should have added a user search engine for a deprecated engine"
  );
  Assert.equal(
    addedEngine.getSubmission("test").uri.spec,
    "https://example.net/search?foo=bar&q=test",
    "Should have the same search URL without config only parameters"
  );

  await restartSearchService(createConfig(true));

  Assert.ok(
    SearchService.getEngineByName(ENGINE_NAME) instanceof UserSearchEngine,
    "Should have kept the user search engine after restart"
  );
});
