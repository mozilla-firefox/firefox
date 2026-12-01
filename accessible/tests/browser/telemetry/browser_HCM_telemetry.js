/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/preferences/tests/head-common.js",
  this
);

registerCleanupFunction(reset);

const PREFS_PANE = "accessibility";

// Map the string values of our prefs to their Glean representation
// for easy testing.
const PREF_MAP = {
  "a11y.theme": Glean.a11y.theme,
  "a11y.backplate": Glean.a11y.backplate,
  "a11y.always_underline_links": Glean.a11y.alwaysUnderlineLinks,
  "a11y.hcm_foreground": Glean.a11y.hcmForeground,
  "a11y.hcm_background": Glean.a11y.hcmBackground,
};

// The magic numbers below are the uint32_t values representing RGB white
// and RGB black respectively. They're directly captured as nsColors and
// follow the same bit-shift pattern.
const WHITE = 4294967295;
const BLACK = 4278190080;

// PreferenceSheet records the a11y metrics synchronously while handling a
// pending theme change, and notifies look-and-feel-changed right after.
async function changeAndWaitForPrefSheet(changeFn) {
  const changed = TestUtils.topicObserved("look-and-feel-changed");
  await changeFn();
  await changed;
}

function pushPref(name, val) {
  return changeAndWaitForPrefSheet(() =>
    SpecialPowers.pushPrefEnv({ set: [[name, val]] })
  );
}

async function reset() {
  // This (manually) runs after every task in this test suite.
  // We have to add this in because the initial state of
  // `document_color_use` affects the initial state of
  // `foreground_color`/`background_color` which can change our
  // starting telem samples. This ensures each tasks makes no lasting
  // state changes.
  Services.fog.testResetFOG();
  const prefs = [
    "browser.display.document_color_use",
    "browser.display.permit_backplate",
    "layout.css.always_underline_links",
    "browser.display.foreground_color",
    "browser.display.background_color",
  ];
  const clear = () => prefs.forEach(p => Services.prefs.clearUserPref(p));
  if (prefs.some(p => Services.prefs.prefHasUserValue(p))) {
    await changeAndWaitForPrefSheet(clear);
  } else {
    clear();
  }
}

function assertMetricIs(metric, expectedValue) {
  const value = PREF_MAP[metric].testGetValue();
  if (expectedValue == null) {
    ok(!value, metric + " is not logged");
    return;
  }

  // For labelled booleans like a11y.theme, testGetValue will return
  // a collection, not a single value. Handle those explicitly here.
  if (metric == "a11y.theme") {
    ok(
      expectedValue in (value ?? {}),
      metric + " is logged as " + expectedValue
    );
    return;
  }

  is(value, expectedValue, metric + " is logged as " + expectedValue);
}

function setForegroundColor(color) {
  // Note: we set the foreground and background colors by modifying this pref
  // instead of setting the value attribute on the color input direclty.
  // This is because setting the value of the input with setAttribute
  // doesn't generate the correct event to save the new value to the prefs
  // store, so we have to do it ourselves.
  return pushPref("browser.display.foreground_color", color);
}

function setBackgroundColor(color) {
  return pushPref("browser.display.background_color", color);
}

async function selectContrastOption(id) {
  const doc = gBrowser.selectedBrowser.contentDocument;
  const radios = doc.getElementById("contrastControlSettings");
  const option = doc.getElementById(id);
  if (radios.value == option.value) {
    // The pref does not change, so there is no theme change to wait for.
    option.click();
    return;
  }
  await changeAndWaitForPrefSheet(() => option.click());
}

add_task(async function testInit() {
  await openPreferencesViaOpenPreferencesAPI(PREFS_PANE, { leaveOpen: true });
  const contrastControlRadios =
    gBrowser.selectedBrowser.contentDocument.getElementById(
      "contrastControlSettings"
    );
  if (AppConstants.platform == "win") {
    is(
      contrastControlRadios.value,
      0,
      "HCM radio group should be set to Automatic for windows"
    );

    // Verify correct default value
    assertMetricIs("a11y.theme", "default");
  } else {
    is(
      contrastControlRadios.value,
      1,
      "HCM radio group should be be set to Off for non-windows platforms"
    );

    // Verify correct default value
    assertMetricIs("a11y.theme", "always");

    // We should not have logged any colors
    assertMetricIs("a11y.hcm_foreground", null);
    assertMetricIs("a11y.hcm_background", null);

    // If we change the colors, our probes should not be updated
    await setForegroundColor("#ffffff"); // white
    await setBackgroundColor("#000000"); // black

    assertMetricIs("a11y.hcm_foreground", null);
    assertMetricIs("a11y.hcm_background", null);
  }

  await reset();
  gBrowser.removeCurrentTab();
});

add_task(async function testOn() {
  await openPreferencesViaOpenPreferencesAPI(PREFS_PANE, { leaveOpen: true });
  const contrastControlRadios =
    gBrowser.selectedBrowser.contentDocument.getElementById(
      "contrastControlSettings"
    );

  await selectContrastOption("contrastSettingsOn");

  is(
    contrastControlRadios.value,
    2,
    "HCM radio group should be set to On, Custom"
  );

  // Verify correct initial value
  assertMetricIs("a11y.theme", "never");

  // We should have logged the default foreground and background colors
  assertMetricIs("a11y.hcm_background", WHITE);
  assertMetricIs("a11y.hcm_foreground", BLACK);

  await setBackgroundColor("#000000");
  assertMetricIs("a11y.hcm_background", BLACK);

  await setForegroundColor("#ffffff");
  assertMetricIs("a11y.hcm_foreground", WHITE);

  await reset();
  gBrowser.removeCurrentTab();
});

add_task(async function testAuto() {
  await openPreferencesViaOpenPreferencesAPI(PREFS_PANE, { leaveOpen: true });
  const contrastControlRadios =
    gBrowser.selectedBrowser.contentDocument.getElementById(
      "contrastControlSettings"
    );

  await selectContrastOption("contrastSettingsAuto");

  is(
    contrastControlRadios.value,
    0,
    "HCM radio group should be set to Automatic"
  );

  // Verify correct initial value
  assertMetricIs("a11y.theme", "default");

  // We should not have logged any colors
  assertMetricIs("a11y.hcm_foreground", null);
  assertMetricIs("a11y.hcm_background", null);

  // If we change the colors, our probes should not be updated anywhere
  await setForegroundColor("#ffffff"); // white
  await setBackgroundColor("#000000"); // black

  assertMetricIs("a11y.hcm_foreground", null);
  assertMetricIs("a11y.hcm_background", null);

  await reset();
  gBrowser.removeCurrentTab();
});

add_task(async function testOff() {
  await openPreferencesViaOpenPreferencesAPI(PREFS_PANE, { leaveOpen: true });
  const contrastControlRadios =
    gBrowser.selectedBrowser.contentDocument.getElementById(
      "contrastControlSettings"
    );

  await selectContrastOption("contrastSettingsOff");

  is(contrastControlRadios.value, 1, "HCM radio group should be set to Off");

  // Verify correct initial value
  assertMetricIs("a11y.theme", "always");

  // We should not have logged any colors
  assertMetricIs("a11y.hcm_foreground", null);
  assertMetricIs("a11y.hcm_background", null);

  // If we change the colors, our probes should not be updated anywhere
  await setForegroundColor("#ffffff"); // white
  await setBackgroundColor("#000000"); // black

  assertMetricIs("a11y.hcm_foreground", null);
  assertMetricIs("a11y.hcm_background", null);

  await reset();
  gBrowser.removeCurrentTab();
});

add_task(async function testBackplate() {
  is(
    Services.prefs.getBoolPref("browser.display.permit_backplate"),
    true,
    "Backplate is init'd to true"
  );

  await pushPref("browser.display.permit_backplate", false);

  // Verify correct recorded value
  assertMetricIs("a11y.backplate", false);

  await pushPref("browser.display.permit_backplate", true);

  // Verify correct recorded value
  assertMetricIs("a11y.backplate", true);

  await reset();
});

add_task(async function testAlwaysUnderlineLinks() {
  const expectedInitVal = false;
  await openPreferencesViaOpenPreferencesAPI(PREFS_PANE, { leaveOpen: true });
  const checkbox = gBrowser.selectedBrowser.contentDocument.getElementById(
    "alwaysUnderlineLinks"
  );
  is(
    checkbox.checked,
    expectedInitVal,
    "Always underline links checkbox has correct initial state"
  );
  await changeAndWaitForPrefSheet(() => checkbox.click());

  is(
    checkbox.checked,
    !expectedInitVal,
    "Always underline links checkbox should be modified"
  );
  is(
    Services.prefs.getBoolPref("layout.css.always_underline_links"),
    !expectedInitVal,
    "Always underline links pref reflects new value."
  );
  assertMetricIs("a11y.always_underline_links", !expectedInitVal);

  await changeAndWaitForPrefSheet(() => checkbox.click());
  is(
    Services.prefs.getBoolPref("layout.css.always_underline_links"),
    expectedInitVal,
    "Always underline links pref is restored."
  );
  assertMetricIs("a11y.always_underline_links", expectedInitVal);
  await reset();
  gBrowser.removeCurrentTab();
});
