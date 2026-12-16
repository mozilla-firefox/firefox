/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ExtensionTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/ExtensionXPCShellUtils.sys.mjs"
);

const { TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/TestUtils.sys.mjs"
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

/**
 * Test case: Bg page adds item while storage panel is open. Panel edits item's value.
 * - Load extension with background page.
 * - Open the add-on storage panel.
 * - With the storage panel still open, add item from the background page.
 * - Edit the value of the item in the storage panel
 * - The data in the storage panel should match the item added by the extension.
 * - The storage actor is correctly parsing and setting the string representation of
 *     the value in the storage local database when the item's value is edited in the
 *     storage panel
 */
add_task(
  async function test_editing_items_in_panel_parses_supported_values_correctly() {
    const extension = await startupExtension(
      getExtensionConfig({ background: extensionScriptWithMessageListener })
    );

    const host = await extension.awaitMessage("extension-origin");

    const { commands, extensionStorage } = await openAddonStoragePanel(
      extension.id
    );

    const oldItem = { a: 123 };
    const key = Object.keys(oldItem)[0];
    const oldValue = oldItem[key];
    // A tuple representing information for a new value entered into the panel for oldItem:
    // [
    //   value,
    //   editItem string representation of value,
    //   toStoreObject string representation of value,
    // ]
    const valueInfo = [
      [true, "true", "true"],
      ["hi", "hi", "hi"],
      [456, "456", "456"],
      [{ b: 789 }, "{b: 789}", '{"b":789}'],
      [[1, 2, 3], "[1, 2, 3]", "[1,2,3]"],
      [null, "null", "null"],
    ];
    for (const [value, editItemValueStr, toStoreObjectValueStr] of valueInfo) {
      info("Setting a storage item through the extension");
      extension.sendMessage("storage-local-fireOnChanged");
      extension.sendMessage("storage-local-set", oldItem);
      await extension.awaitMessage("storage-local-set:done");
      await extension.awaitMessage("storage-local-onChanged");

      info(
        "Editing the storage item in the panel with a new value of a different type"
      );
      // When the user edits an item in the panel, they are entering a string into a
      // textbox. This string is parsed by the storage actor's editItem method.
      await extensionStorage.editItem({
        host,
        field: "value",
        items: {
          uniqueKey: getExtensionStorageUniqueKey("local", key),
          name: key,
          value: editItemValueStr,
        },
        oldValue,
      });

      info(
        "Verifying item in the storage actor matches the item edited in the panel"
      );
      const { data } = await extensionStorage.getStoreObjects(host);
      Assert.deepEqual(
        data,
        [
          {
            uniqueKey: getExtensionStorageUniqueKey("local", key),
            area: "local",
            name: key,
            value: { str: toStoreObjectValueStr },
            isValueEditable: true,
          },
        ],
        "Got the expected results on populated storage.local"
      );

      // The view layer is separate from the database layer; therefore while values are
      // stringified (via toStoreObject) for display in the client, the value (and its type)
      // in the database is unchanged.
      info(
        "Verifying the expected new value matches the value fetched in the extension"
      );
      extension.sendMessage("storage-local-get", key);
      const extItem = await extension.awaitMessage("storage-local-get:done");
      Assert.deepEqual(
        value,
        extItem[key],
        `The string value ${editItemValueStr} was correctly parsed to ${value}`
      );
    }

    await shutdown(extension, commands);
  }
);

/**
 * Test case: Modifying storage items from the panel update extension storage local data.
 * - Load extension with background page.
 * - Open the add-on storage panel. From the panel:
 *   - Edit the value of a storage item,
 *   - Remove a storage item,
 *   - Remove all of the storage items,
 * - For each modification, the storage data retrieved by the extension should match the
 *   data in the panel.
 */
add_task(
  async function test_modifying_items_in_panel_updates_extension_storage_local_data() {
    const extension = await startupExtension(
      getExtensionConfig({ background: extensionScriptWithMessageListener })
    );

    const host = await extension.awaitMessage("extension-origin");

    const { commands, extensionStorage } = await openAddonStoragePanel(
      extension.id
    );

    const DEFAULT_VALUE = "value"; // global in devtools/server/actors/resources/storage/index.js
    let items = {
      guid_1: DEFAULT_VALUE,
      guid_2: DEFAULT_VALUE,
      guid_3: DEFAULT_VALUE,
    };

    info("Adding storage items from the extension");
    let storesUpdate = extensionStorage.once("single-store-update");
    extension.sendMessage("storage-local-set", items);
    await extension.awaitMessage("storage-local-set:done");

    info("Waiting for the storage actor to emit a 'stores-update' event");
    let data = await storesUpdate;
    Assert.deepEqual(
      {
        added: {
          extensionStorage: {
            [host]: [
              getExtensionStorageUniqueKey("local", "guid_1"),
              getExtensionStorageUniqueKey("local", "guid_2"),
              getExtensionStorageUniqueKey("local", "guid_3"),
            ],
          },
        },
        changed: undefined,
        deleted: undefined,
      },
      data,
      "The change data from the storage actor's 'stores-update' event matches the changes made in the client."
    );

    info("Waiting for panel to edit some items");
    storesUpdate = extensionStorage.once("single-store-update");
    await extensionStorage.editItem({
      host,
      field: "value",
      items: {
        uniqueKey: getExtensionStorageUniqueKey("local", "guid_1"),
        name: "guid_1",
        value: "anotherValue",
      },
      DEFAULT_VALUE,
    });

    info("Waiting for the storage actor to emit a 'stores-update' event");
    data = await storesUpdate;
    Assert.deepEqual(
      {
        added: undefined,
        changed: {
          extensionStorage: {
            [host]: [getExtensionStorageUniqueKey("local", "guid_1")],
          },
        },
        deleted: undefined,
      },
      data,
      "The change data from the storage actor's 'stores-update' event matches the changes made in the client."
    );

    items = {
      guid_1: "anotherValue",
      guid_2: DEFAULT_VALUE,
      guid_3: DEFAULT_VALUE,
    };
    extension.sendMessage("storage-local-get", Object.keys(items));
    let extItems = await extension.awaitMessage("storage-local-get:done");
    Assert.deepEqual(
      items,
      extItems,
      `The storage items in the extension match the items in the panel`
    );

    info("Waiting for panel to remove an item");
    storesUpdate = extensionStorage.once("single-store-update");
    await extensionStorage.removeItem(
      host,
      getExtensionStorageUniqueKey("local", "guid_3")
    );

    info("Waiting for the storage actor to emit a 'stores-update' event");
    data = await storesUpdate;
    Assert.deepEqual(
      {
        added: undefined,
        changed: undefined,
        deleted: {
          extensionStorage: {
            [host]: [getExtensionStorageUniqueKey("local", "guid_3")],
          },
        },
      },
      data,
      "The change data from the storage actor's 'stores-update' event matches the changes made in the client."
    );

    items = {
      guid_1: "anotherValue",
      guid_2: DEFAULT_VALUE,
    };
    extension.sendMessage("storage-local-get", Object.keys(items));
    extItems = await extension.awaitMessage("storage-local-get:done");
    Assert.deepEqual(
      items,
      extItems,
      `The storage items in the extension match the items in the panel`
    );

    info("Waiting for panel to remove all items");
    const storesCleared = extensionStorage.once("single-store-cleared");
    await extensionStorage.removeAll(host);

    info("Waiting for the storage actor to emit a 'stores-cleared' event");
    data = await storesCleared;
    Assert.deepEqual(
      {
        clearedHostsOrPaths: {
          [host]: [],
        },
      },
      data,
      "The change data from the storage actor's 'stores-cleared' event matches the changes made in the client."
    );

    items = {};
    extension.sendMessage("storage-local-get", Object.keys(items));
    extItems = await extension.awaitMessage("storage-local-get:done");
    Assert.deepEqual(
      items,
      extItems,
      `The storage items in the extension match the items in the panel`
    );

    await shutdown(extension, commands);
  }
);

add_task(
  async function test_modifying_items_in_panel_updates_extension_storage_sync_data() {
    const extension = await startupExtension(
      getExtensionConfig({
        background: extensionScriptWithMessageListener,
        // storage.sync API requires the Add-on ID.
        manifest: {
          browser_specific_settings: {
            gecko: { id: "panel-updates-extension-storage-sync@xpcshell" },
          },
        },
      })
    );

    const host = await extension.awaitMessage("extension-origin");
    const { commands, extensionStorage } = await openAddonStoragePanel(
      extension.id
    );

    extension.sendMessage("storage-sync-set", {
      guid_1: "value",
      guid_2: "value",
      guid_3: "value",
    });
    await extension.awaitMessage("storage-sync-set:done");
    await TestUtils.waitForCondition(async () => {
      const { data } = await extensionStorage.getStoreObjects(host, null, {
        sessionString,
      });
      return data.length === 3;
    }, "Wait for storage.sync items to appear in the panel");

    await extensionStorage.editItem({
      host,
      field: "value",
      items: {
        uniqueKey: getExtensionStorageUniqueKey("sync", "guid_1"),
        name: "guid_1",
        value: "anotherValue",
      },
    });
    extension.sendMessage("storage-sync-get", null);
    Assert.deepEqual(
      await extension.awaitMessage("storage-sync-get:done"),
      {
        guid_1: "anotherValue",
        guid_2: "value",
        guid_3: "value",
      },
      "The edited storage.sync item matches the item in the panel"
    );

    await extensionStorage.removeItem(
      host,
      getExtensionStorageUniqueKey("sync", "guid_3")
    );
    extension.sendMessage("storage-sync-get", null);
    Assert.deepEqual(
      await extension.awaitMessage("storage-sync-get:done"),
      {
        guid_1: "anotherValue",
        guid_2: "value",
      },
      "The removed storage.sync item was removed from the extension"
    );

    await extensionStorage.removeAll(host);
    extension.sendMessage("storage-sync-get", null);
    Assert.deepEqual(
      await extension.awaitMessage("storage-sync-get:done"),
      {},
      "The storage.sync items were removed from the extension"
    );

    await shutdown(extension, commands);
  }
);
