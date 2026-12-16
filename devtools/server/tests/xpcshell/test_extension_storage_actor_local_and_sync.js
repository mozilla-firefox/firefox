/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ExtensionTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/ExtensionXPCShellUtils.sys.mjs"
);

const {
  createMissingIndexedDBDirs,
  extensionScriptWithMessageListener,
  getExtensionConfig,
  openAddonStoragePanel,
  shutdown,
  startupExtension,
} = require("resource://test/webextension-helpers.js");
const {
  SEPARATOR_GUID,
} = require("resource://devtools/server/actors/resources/storage/index.js");

const l10n = new Localization(["devtools/client/storage.ftl"], true);
const sessionString = l10n.formatValueSync("storage-expires-session");
const getExtensionStorageUniqueKey = (area, name) =>
  name + SEPARATOR_GUID + area;

// Ignore rejection related to the storage.onChanged listener being removed while the extension context is being closed.
const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);
PromiseTestUtils.allowMatchingRejectionsGlobally(
  /Message manager disconnected/
);

const { createAppInfo, promiseStartupManager } = AddonTestUtils;

AddonTestUtils.init(this);
createAppInfo("xpcshell@tests.mozilla.org", "XPCShell", "1", "42");

ExtensionTestUtils.init(this);

add_setup(async function setup() {
  await promiseStartupManager();
  const dir = createMissingIndexedDBDirs();

  Assert.ok(
    dir.exists(),
    "Should have a 'storage/permanent' dir in the profile dir"
  );
});

add_task(async function test_remove_all_clears_local_and_sync() {
  const extension = await startupExtension(
    getExtensionConfig({
      background: extensionScriptWithMessageListener,
      // storage.sync API requires the Add-on ID.
      manifest: {
        browser_specific_settings: {
          gecko: { id: "extension-storage-remove-all@test" },
        },
      },
    })
  );
  const host = await extension.awaitMessage("extension-origin");

  extension.sendMessage("storage-local-set", { localItem: "localValue" });
  await extension.awaitMessage("storage-local-set:done");
  extension.sendMessage("storage-sync-set", { syncItem: "syncValue" });
  await extension.awaitMessage("storage-sync-set:done");

  const { commands, extensionStorage } = await openAddonStoragePanel(
    extension.id
  );

  const { data } = await extensionStorage.getStoreObjects(host, null, {
    sessionString,
  });
  Assert.deepEqual(
    data,
    [
      {
        uniqueKey: getExtensionStorageUniqueKey("local", "localItem"),
        area: "local",
        name: "localItem",
        value: { str: "localValue" },
        isValueEditable: true,
      },
      {
        uniqueKey: getExtensionStorageUniqueKey("sync", "syncItem"),
        area: "sync",
        name: "syncItem",
        value: { str: "syncValue" },
        isValueEditable: true,
      },
    ],
    "Both storage.local and storage.sync items are present before removing all"
  );

  info("Removing all items should clear both storage.local and storage.sync");
  await extensionStorage.removeAll(host);

  extension.sendMessage("storage-local-get", null);
  Assert.deepEqual(
    await extension.awaitMessage("storage-local-get:done"),
    {},
    "The storage.local items were removed from the extension"
  );
  extension.sendMessage("storage-sync-get", null);
  Assert.deepEqual(
    await extension.awaitMessage("storage-sync-get:done"),
    {},
    "The storage.sync items were removed from the extension"
  );

  await shutdown(extension, commands);
});

add_task(async function test_local_and_sync_items_with_same_name() {
  const extension = await startupExtension(
    getExtensionConfig({
      background: extensionScriptWithMessageListener,
      // storage.sync API requires the Add-on ID.
      manifest: {
        browser_specific_settings: {
          gecko: { id: "extension-storage-sync@test" },
        },
      },
    })
  );
  const host = await extension.awaitMessage("extension-origin");

  extension.sendMessage("storage-local-set", { sameName: "localValue" });
  await extension.awaitMessage("storage-local-set:done");
  extension.sendMessage("storage-sync-set", { sameName: "syncValue" });
  await extension.awaitMessage("storage-sync-set:done");

  const { commands, extensionStorage } = await openAddonStoragePanel(
    extension.id
  );

  const { data } = await extensionStorage.getStoreObjects(host, null, {
    sessionString,
  });
  Assert.deepEqual(
    data,
    [
      {
        uniqueKey: getExtensionStorageUniqueKey("local", "sameName"),
        area: "local",
        name: "sameName",
        value: { str: "localValue" },
        isValueEditable: true,
      },
      {
        uniqueKey: getExtensionStorageUniqueKey("sync", "sameName"),
        area: "sync",
        name: "sameName",
        value: { str: "syncValue" },
        isValueEditable: true,
      },
    ],
    "Got items with the same name from storage.local and storage.sync"
  );

  info("Editing the storage.local item should not affect the storage.sync one");
  await extensionStorage.editItem({
    host,
    field: "value",
    items: {
      uniqueKey: getExtensionStorageUniqueKey("local", "sameName"),
      name: "sameName",
      value: "editedLocalValue",
    },
  });
  extension.sendMessage("storage-local-get", "sameName");
  Assert.deepEqual(
    await extension.awaitMessage("storage-local-get:done"),
    { sameName: "editedLocalValue" },
    "The storage.local item was edited in the extension"
  );
  extension.sendMessage("storage-sync-get", "sameName");
  Assert.deepEqual(
    await extension.awaitMessage("storage-sync-get:done"),
    { sameName: "syncValue" },
    "The storage.sync item was left untouched in the extension"
  );

  info(
    "Removing the storage.sync item should not affect the storage.local one"
  );
  await extensionStorage.removeItem(
    host,
    getExtensionStorageUniqueKey("sync", "sameName")
  );
  extension.sendMessage("storage-sync-get", "sameName");
  Assert.deepEqual(
    await extension.awaitMessage("storage-sync-get:done"),
    {},
    "The storage.sync item was removed from the extension"
  );
  extension.sendMessage("storage-local-get", "sameName");
  Assert.deepEqual(
    await extension.awaitMessage("storage-local-get:done"),
    { sameName: "editedLocalValue" },
    "The storage.local item was left untouched in the extension"
  );

  await shutdown(extension, commands);
});

/**
 * Test case: Bg page adds one storage.local item and one storage.sync item.
 * - Load extension with background page that automatically adds two storage items on startup.
 * - Open the add-on storage panel.
 * - Assert that both items are shown in the panel.
 */
add_task(async function test_panel_data_includes_storage_sync_items() {
  // Using the storage.sync API requires a non-temporary extension ID, see Bug 1323228.
  const EXTENSION_ID =
    "test_panel_data_includes_storage_sync_items@xpcshell.mozilla.org";
  const manifest = {
    browser_specific_settings: {
      gecko: {
        id: EXTENSION_ID,
      },
    },
  };

  info("Loading and starting extension");
  const extension = await startupExtension(
    getExtensionConfig({
      manifest,
      background: extensionScriptWithMessageListener,
    })
  );

  info("Waiting for message from test extension");
  const host = await extension.awaitMessage("extension-origin");

  extension.sendMessage("storage-local-set", { a: { b: 123 } });
  await extension.awaitMessage("storage-local-set:done");
  extension.sendMessage("storage-sync-set", { c: { d: 456 } });
  await extension.awaitMessage("storage-sync-set:done");

  info("Opening storage panel");
  const { commands, extensionStorage } = await openAddonStoragePanel(
    extension.id
  );

  const { data } = await extensionStorage.getStoreObjects(host, null, {
    sessionString,
  });
  Assert.deepEqual(
    data,
    [
      {
        uniqueKey: getExtensionStorageUniqueKey("local", "a"),
        area: "local",
        name: "a",
        value: { str: '{"b":123}' },
        isValueEditable: true,
      },
      {
        uniqueKey: getExtensionStorageUniqueKey("sync", "c"),
        area: "sync",
        name: "c",
        value: { str: '{"d":456}' },
        isValueEditable: true,
      },
    ],
    "Got the expected results on populated extension storage"
  );

  await shutdown(extension, commands);
});
