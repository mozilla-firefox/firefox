/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PlacesPageLanguage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/places/PlacesPageLanguage.sys.mjs"
);
const { AsyncShutdown } = ChromeUtils.importESModule(
  "resource://gre/modules/AsyncShutdown.sys.mjs"
);

const PREF = "places.pageLanguage.featureGate";

add_setup(function () {
  Services.prefs.setBoolPref(PREF, true);
  Services.prefs.setBoolPref("toolkit.asyncshutdown.testing", true);
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(PREF);
    Services.prefs.clearUserPref("toolkit.asyncshutdown.testing");
  });
});

add_task(async function test_clearHistoryOnShutdown() {
  Cc["@mozilla.org/places/page-language;1"].getService(Ci.nsIObserver);
  const url = "https://example.com/";
  await PlacesTestUtils.addVisits(url);
  await PlacesPageLanguage.setPageLanguage(url, "en");
  await PlacesPageLanguage.computeSummary();
  Assert.ok(
    await PlacesPageLanguage.getLanguageProfile(),
    "The summary was stored"
  );

  info("Clear history at shutdown, like the Sanitizer does.");
  PlacesUtils.history.shutdownClient.jsclient.addBlocker(
    "test: clear history on shutdown",
    () => PlacesUtils.history.clear()
  );
  // Like in a real shutdown, appShutdownConfirmed comes before Places shuts
  // down.
  AsyncShutdown.appShutdownConfirmed._trigger();
  await shutdownPlaces();

  const db = await Sqlite.openConnection({
    path: PathUtils.join(PathUtils.profileDir, DB_FILENAME),
  });
  const rows = await db.execute("SELECT 1 FROM moz_meta WHERE key = :key", {
    key: PlacesPageLanguage.SUMMARY_KEY,
  });
  await db.close();
  Assert.equal(rows.length, 0, "The summary was deleted with the history");
});
