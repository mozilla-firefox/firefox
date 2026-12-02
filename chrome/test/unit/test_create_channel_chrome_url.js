/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

"use strict";

const { NetUtil } = ChromeUtils.importESModule(
  "resource://gre/modules/NetUtil.sys.mjs"
);

function testURL(url) {
  Services.io.newChannelFromURI(
    NetUtil.newURI(url),
    null, // aLoadingNode
    Services.scriptSecurityManager.getSystemPrincipal(),
    null, // aTriggeringPrincipal
    Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
    Ci.nsIContentPolicy.TYPE_OTHER
  );
}

add_task(async function test_create_channel_with_chrome_url() {
  try {
    testURL("chrome://path");
    Assert.ok(false);
  } catch (e) {
    // Chrome url fails canonicalization
    Assert.equal(e.result, Cr.NS_ERROR_FAILURE);
  }

  try {
    testURL("chrome://path/path/path");
    Assert.ok(false);
  } catch (e) {
    // Chrome url passes canonicalization
    Assert.equal(e.result, Cr.NS_ERROR_FILE_NOT_FOUND);
  }
});

add_task(async function test_disallowed_characters() {
  for (let char of [
    "%00",
    "%09",
    "%0A",
    "%0D",
    "%0a",
    "%0d",
    "%7F",
    "%20",
    "%22",
    "%25",
    "%252e",
    "%3A",
    "%3C",
    "%5C",
    "%7C",
    "%C3%A9",
    "~",
    "+",
    "!",
    "$",
    ",",
    ";",
    "=",
  ]) {
    for (let url of [
      `chrome://global/content/${char}a.js`,
      `chrome://global/content/a${char}b.js`,
      `chrome://global/content/a.js${char}`,
    ]) {
      Assert.throws(
        () => testURL(url),
        e => e.result == Cr.NS_ERROR_DOM_BAD_URI,
        `${url} should fail canonicalization`
      );
    }
  }
});

add_task(async function test_allowed_characters() {
  for (let url of [
    "chrome://path/path/Az09-_@2x.js",
    "chrome://path/path/a.js?a=b:c$d",
    "chrome://path/path/a.js#/$defs/a",
  ]) {
    Assert.throws(
      () => testURL(url),
      e => e.result == Cr.NS_ERROR_FILE_NOT_FOUND,
      `${url} should pass canonicalization`
    );
  }
});
