/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { RegionLocaleAvailability, SmartWindowAvailability } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowAvailability.sys.mjs"
  );
const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);
const { Region } = ChromeUtils.importESModule(
  "resource://gre/modules/Region.sys.mjs"
);

const PREF = "test.smartWindowAvailability.feature";
const OTHER_PREF = "test.smartWindowAvailability.other";
const ENABLED_PREF = "test.smartWindowAvailability.enabled";

const originalRegion = Region.home;
const originalLocales = Services.locale.requestedLocales;
const originalAvailableLocales = Services.locale.availableLocales;

add_setup(() => {
  Services.locale.availableLocales = ["en-US", "en-GB", "fr"];
  Services.locale.requestedLocales = ["en-US"];
  Region._setHomeRegion("US", false);
  Services.prefs
    .getDefaultBranch("")
    .setCharPref(PREF, '[["US",["*"]],["CA",["*"]]]');
  Services.prefs.getDefaultBranch("").setCharPref(OTHER_PREF, '[["*",["*"]]]');
  Services.prefs.getDefaultBranch("").setBoolPref(ENABLED_PREF, true);

  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(PREF);
    Services.prefs.clearUserPref(OTHER_PREF);
    Services.prefs.clearUserPref(ENABLED_PREF);
    if (originalRegion) {
      Region._setHomeRegion(originalRegion, false);
    }
    Services.locale.requestedLocales = originalLocales;
    Services.locale.availableLocales = originalAvailableLocales;
  });
});

function makeAvailability() {
  return new RegionLocaleAvailability({
    feature: {
      enabledPref: ENABLED_PREF,
      regionsPref: PREF,
    },
    other: { regionsPref: OTHER_PREF },
  });
}

add_task(function test_isAvailable_followsPrefRegionAndLocale() {
  const availability = makeAvailability();
  Assert.ok(availability.isAvailable("feature"), "US uses the default");

  Region._setHomeRegion("FR", false);
  Assert.ok(!availability.isAvailable("feature"), "FR is not listed");

  Services.prefs.setCharPref(PREF, '[["FR",["fr-*"]]]');
  Assert.ok(!availability.isAvailable("feature"), "en-US is not listed");

  Services.locale.requestedLocales = ["fr"];
  Assert.ok(availability.isAvailable("feature"), "FR in French is listed");

  Services.prefs.setCharPref(PREF, '[["*",["*"]],["!FR",["*"]]]');
  Assert.ok(!availability.isAvailable("feature"), "FR is excluded");

  Services.prefs.clearUserPref(PREF);
  Services.locale.requestedLocales = ["en-US"];
  Region._setHomeRegion("US", false);
});

add_task(function test_invalidPrefFallsBackToDefault() {
  const availability = makeAvailability();
  Services.prefs.setCharPref(PREF, "US,CA");
  Assert.ok(
    availability.isAvailable("feature"),
    "An unparseable value uses the shipped default"
  );
  Region._setHomeRegion("GB", false);
  Assert.ok(
    !availability.isAvailable("feature"),
    "The default still excludes unlisted regions"
  );

  Services.prefs.setCharPref(PREF, "");
  Region._setHomeRegion("US", false);
  Assert.ok(
    !availability.isAvailable("feature"),
    "An emptied pref disables the feature"
  );
  Services.prefs.clearUserPref(PREF);
});

add_task(function test_enabledPref() {
  const availability = makeAvailability();
  const calls = [];
  const listener = isAvailable => calls.push(isAvailable);
  availability.addListener("feature", listener);

  Services.prefs.setBoolPref(ENABLED_PREF, false);
  Assert.ok(!availability.isAvailable("feature"), "Disabling turns it off");
  Assert.ok(
    availability.isRegionSupported("feature"),
    "The region list still covers the user"
  );
  Assert.deepEqual(calls, [false], "Disabling notifies");

  Region._setHomeRegion("FR");
  Services.prefs.setBoolPref(ENABLED_PREF, true);
  Assert.ok(!availability.isAvailable("feature"), "FR is still not listed");
  Assert.deepEqual(calls, [false], "Enabling outside the list is silent");

  Region._setHomeRegion("US");
  Assert.deepEqual(calls, [false, true], "Coming back into the list notifies");

  availability.removeListener("feature", listener);
  Services.prefs.clearUserPref(ENABLED_PREF);
});

add_task(function test_unknownKeyThrows() {
  Assert.throws(
    () => makeAvailability().isAvailable("unknown"),
    /Unknown feature/,
    "An unknown key is a programming error"
  );
});

add_task(function test_listenersAreToldOfChanges() {
  const availability = makeAvailability();
  const calls = [];
  const listener = isAvailable => calls.push(isAvailable);
  const otherCalls = [];
  const otherListener = isAvailable => otherCalls.push(isAvailable);
  availability.addListener("feature", listener);
  availability.addListener("other", otherListener);

  Services.prefs.setCharPref(PREF, '[["US",["*"]]]');
  Assert.deepEqual(calls, [], "A change that keeps availability is silent");

  Services.prefs.setCharPref(PREF, '[["CA",["*"]]]');
  Assert.deepEqual(calls, [false], "Dropping the region notifies");

  Region._setHomeRegion("CA");
  Assert.deepEqual(calls, [false, true], "A region update notifies");

  Services.prefs.setCharPref(PREF, '[["CA",["fr-*"]]]');
  Services.locale.requestedLocales = ["fr"];
  Assert.deepEqual(
    calls,
    [false, true, false, true],
    "A locale change notifies"
  );
  Assert.deepEqual(otherCalls, [], "Unaffected features stay silent");

  availability.removeListener("feature", listener);
  Services.prefs.clearUserPref(PREF);
  Assert.equal(calls.length, 4, "A removed listener is not called");

  availability.removeListener("other", otherListener);
  Services.locale.requestedLocales = ["en-US"];
  Region._setHomeRegion("US", false);
});

add_task(function test_throwingListenerDoesNotBlockOthers() {
  const availability = makeAvailability();
  const calls = [];
  availability.addListener("feature", () => {
    throw new Error("Listener failure");
  });
  availability.addListener("feature", isAvailable => calls.push(isAvailable));

  Services.prefs.setCharPref(PREF, "[]");
  Assert.deepEqual(calls, [false], "The second listener still runs");
  Services.prefs.clearUserPref(PREF);
});

add_task(function test_smartWindowDefaults() {
  const cases = [
    ["agent", "US", "en-US", true],
    ["agent", "CA", "en-US", true],
    ["agent", "CA", "fr", false],
    ["agent", "GB", "en-GB", true],
    ["agent", "FR", "fr", true],
    ["agent", "FR", "en-US", true],
    ["agent", "DE", "en-US", false],
    ["smartformfill", "US", "en-US", true],
    ["smartformfill", "FR", "fr", false],
    ["autoTabGrouping", "US", "en-US", true],
    ["autoTabGrouping", "DE", "fr", true],
    ["aitab", "US", "fr", true],
    ["aitab", "CA", "en-US", true],
    ["aitab", "CA", "fr", AppConstants.NIGHTLY_BUILD],
    ["aitab", "GB", "en-GB", true],
    ["aitab", "FR", "fr", AppConstants.NIGHTLY_BUILD],
  ];
  for (const [key, region, locale, expected] of cases) {
    Region._setHomeRegion(region, false);
    Services.locale.requestedLocales = [locale];
    Assert.equal(
      SmartWindowAvailability.isAvailable(key),
      expected,
      `${key} in ${region} / ${locale}`
    );
  }
  Region._setHomeRegion("US", false);
  Services.locale.requestedLocales = ["en-US"];
});
