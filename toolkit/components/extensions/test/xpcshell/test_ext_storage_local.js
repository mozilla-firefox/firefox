"use strict";

ChromeUtils.defineESModuleGetters(this, {
  ExtensionStorageIDB: "resource://gre/modules/ExtensionStorageIDB.sys.mjs",
});

AddonTestUtils.init(this);

add_task(async function setup() {
  await ExtensionTestUtils.startAddonManager();
});

add_task(async function test_local_cache_invalidation() {
  function background(checkGet) {
    browser.test.onMessage.addListener(async msg => {
      if (msg === "set-initial") {
        await browser.storage.local.set({
          "test-prop1": "value1",
          "test-prop2": "value2",
        });
        browser.test.sendMessage("set-initial-done");
      } else if (msg === "check") {
        await checkGet("local", "test-prop1", "value1");
        await checkGet("local", "test-prop2", "value2");
        browser.test.sendMessage("check-done");
      }
    });

    browser.test.sendMessage("ready");
  }

  let extension = ExtensionTestUtils.loadExtension({
    manifest: {
      permissions: ["storage"],
    },
    background: `(${background})(${checkGetImpl})`,
  });

  await extension.startup();
  await extension.awaitMessage("ready");

  extension.sendMessage("set-initial");
  await extension.awaitMessage("set-initial-done");

  Services.obs.notifyObservers(null, "extension-invalidate-storage-cache");

  extension.sendMessage("check");
  await extension.awaitMessage("check-done");

  await extension.unload();
});

add_task(function test_storage_local_file_backend() {
  return runWithPrefs([[ExtensionStorageIDB.BACKEND_ENABLED_PREF, false]], () =>
    test_background_page_storage("local")
  );
});

add_task(function test_storage_local_idb_backend() {
  return runWithPrefs([[ExtensionStorageIDB.BACKEND_ENABLED_PREF, true]], () =>
    test_background_page_storage("local")
  );
});

add_task(function test_storage_local_onChanged_event_page() {
  return runWithPrefs([[ExtensionStorageIDB.BACKEND_ENABLED_PREF, true]], () =>
    test_storage_change_event_page("local")
  );
});

add_task(async function test_storage_local_empty_events() {
  return runWithPrefs([[ExtensionStorageIDB.BACKEND_ENABLED_PREF, true]], () =>
    test_storage_empty_events("local")
  );
});

add_task(async function test_storage_local_idb_get_bytes_in_use() {
  return runWithPrefs([[ExtensionStorageIDB.BACKEND_ENABLED_PREF, true]], () =>
    test_get_bytes_in_use("local", true)
  );
});

add_task(async function test_storage_local_file_get_bytes_in_use() {
  return runWithPrefs([[ExtensionStorageIDB.BACKEND_ENABLED_PREF, false]], () =>
    test_get_bytes_in_use("local", false)
  );
});

add_task(
  {
    pref_set: [[ExtensionStorageIDB.BACKEND_ENABLED_PREF, true]],
  },
  async function test_storage_local_idb_onChanged_right_after_addListener() {
    const extension = ExtensionTestUtils.loadExtension({
      manifest: {
        permissions: ["storage"],
      },
      async background() {
        const onChanged = new Promise(resolve =>
          browser.storage.onChanged.addListener(resolve)
        );
        await browser.storage.local.set({ key: "value" });
        const changes = await onChanged;
        browser.test.sendMessage("newValue", changes.key.newValue);
      },
    });

    // The Services.cpmm fallback used once the context is destroyed is
    // covered by test_storage_local_call_from_destroying_context in
    // test_ext_storage_tab.js.
    const messageName = `Extension:StorageLocalOnChanged:${extension.uuid}`;
    const mmMessages = [];
    const listener = msg => mmMessages.push(msg.data);
    Services.ppmm.addMessageListener(messageName, listener);

    await extension.startup();
    equal(
      await extension.awaitMessage("newValue"),
      "value",
      "The context gets its own change"
    );
    deepEqual(
      mmMessages,
      [],
      "storage onChange event should have not been sent through the message manager"
    );

    Services.ppmm.removeMessageListener(messageName, listener);
    await extension.unload();
  }
);
