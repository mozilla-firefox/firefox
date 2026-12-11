/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
  KeyValueImporter: "moz-src:///toolkit/components/kvstore/kvstore.sys.mjs",
  KeyValueService: "moz-src:///toolkit/components/kvstore/kvstore.sys.mjs",
  SQLiteKeyValueService:
    "moz-src:///toolkit/components/kvstore/kvstore.sys.mjs",
  Sqlite: "resource://gre/modules/Sqlite.sys.mjs",
});

do_get_profile();
