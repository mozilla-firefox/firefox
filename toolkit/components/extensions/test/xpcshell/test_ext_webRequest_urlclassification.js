"use strict";

const PREF = "extensions.webRequest.urlClassification.enabled";

async function getUrlClassificationFlags() {
  let extension = ExtensionTestUtils.loadExtension({
    manifest: { permissions: ["webRequest"] },
    background() {
      browser.test.sendMessage("flags", {
        flags: browser.webRequest.UrlClassificationFlags,
      });
    },
  });
  await extension.startup();
  let { flags } = await extension.awaitMessage("flags");
  await extension.unload();
  return flags;
}

/**
 * If this test fails, likely nsIClassifiedChannel has added or changed a
 * CLASSIFIED_* flag.  Those changes must be in sync with
 * ChannelWrapper.webidl/cpp and child/ext-webRequest.js.
 */
add_task(
  { pref_set: [[PREF, true]] },
  async function test_webrequest_url_classification_flags() {
    let flags = await getUrlClassificationFlags();
    ok(!!flags, `UrlClassificationFlags: ${JSON.stringify(flags)}`);

    let prefix = /^(?:CLASSIFIED_)/;
    let entries = 0;
    for (let c of Object.keys(Ci.nsIClassifiedChannel).filter(name =>
      prefix.test(name)
    )) {
      let entry = c.replace(prefix, "").toLowerCase();
      if (!entry.startsWith("socialtracking")) {
        strictEqual(flags[entry.toUpperCase()], entry, `${entry} is in IDL`);
        entries++;
      }
    }
    equal(Object.keys(flags).length, entries, "same number of entries");
  }
);

add_task(
  { pref_set: [[PREF, false]] },
  async function test_webrequest_url_classification_flags_disabled() {
    let flags = await getUrlClassificationFlags();
    strictEqual(flags, undefined, "UrlClassificationFlags is undefined");
  }
);
