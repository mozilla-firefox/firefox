/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { RestartableStore } = ChromeUtils.importESModule(
  "resource://testing-common/StoreTestUtils.sys.mjs"
);

/**
 * @param {string} name - A file name in the profile's memories directory.
 * @returns {string} A path apart from the file the profile's store uses.
 */
function testStorePath(name) {
  return PathUtils.join(PathUtils.profileDir, "memories", name);
}
