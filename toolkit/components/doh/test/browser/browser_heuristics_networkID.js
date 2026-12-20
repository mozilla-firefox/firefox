/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  ClientID: "resource://gre/modules/ClientID.sys.mjs",
});

function sha256(str) {
  let hasher = Cc["@mozilla.org/security/hash;1"].createInstance(
    Ci.nsICryptoHash
  );
  hasher.init(Ci.nsICryptoHash.SHA256);
  hasher.update(
    str.split("").map(c => c.charCodeAt(0)),
    str.length
  );
  return hasher.finish(true);
}

add_task(setup);

add_task(async function testHashedNetworkID() {
  setPassingHeuristics();
  let prefPromise = TestUtils.waitForPrefChange(prefs.BREADCRUMB_PREF);
  Services.prefs.setBoolPref(prefs.ENABLED_PREF, true);
  await prefPromise;
  await checkHeuristicsTelemetry("enable_doh", "startup");

  let events = await Glean.doh.evaluateV2Heuristics.testGetValue();
  let networkID = Cc["@mozilla.org/network/network-link-service;1"].getService(
    Ci.nsINetworkLinkService
  ).networkID;
  let expected = networkID
    ? sha256((await ClientID.getClientID()) + networkID)
    : "";
  is(
    events.at(-1).extra.networkID ?? "",
    expected,
    "networkID is the hash of the client ID and the network ID"
  );
});
