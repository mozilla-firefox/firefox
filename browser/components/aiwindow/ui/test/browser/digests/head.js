/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  new URL("../head.js", getRootDirectory(gTestPath)).href,
  this
);

/**
 * Deletes every stored digest, so each test starts without any.
 */
async function deleteAllDigests() {
  const { DigestStore } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
  );
  for (const { id } of await DigestStore.getDigests()) {
    await DigestStore.deleteDigest(id);
  }
}
