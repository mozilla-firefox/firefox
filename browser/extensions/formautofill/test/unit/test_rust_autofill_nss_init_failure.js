/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The autofill operations that browser_creditCard_nss_init_failure.js does not
 * reach, when PSM cannot initialize NSS: addresses, card secrets, the bulk
 * operations the migrator and Sync use, passports and the Sync engines.
 *
 * Without PSM's NSS, the Rust components would initialize NSS themselves and
 * panic. RustAutofillStore gets the PSM service first, so opening the store
 * fails with an exception instead (bug 2103265). The Rust adapters never fall
 * back to another store: every operation rejects with that exception.
 */

/* import-globals-from ../../../../../services/sync/tests/unit/head_appinfo.js */
/* import-globals-from ../../../../../services/common/tests/unit/head_helpers.js */
/* import-globals-from ../../../../../services/sync/tests/unit/head_helpers.js */

"use strict";

const { PromiseTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromiseTestUtils.sys.mjs"
);
const { RustAutofillStore } = ChromeUtils.importESModule(
  "resource://autofill/RustAutofillStore.sys.mjs"
);
const { Passports } = ChromeUtils.importESModule(
  "resource://autofill/PassportStorage.sys.mjs"
);
const { RustAutofillAddressesAdapter } = ChromeUtils.importESModule(
  "resource://autofill/RustAutofillAddressStorage.sys.mjs"
);
const { RustAutofillCreditCardsAdapter } = ChromeUtils.importESModule(
  "resource://autofill/RustAutofillCreditCardStorage.sys.mjs"
);
const { BridgedAddressesEngine, BridgedCreditCardsEngine } =
  ChromeUtils.importESModule("resource://autofill/FormAutofillSync.sys.mjs");
const { Service } = ChromeUtils.importESModule(
  "resource://services-sync/service.sys.mjs"
);
const { EngineManager } = ChromeUtils.importESModule(
  "resource://services-sync/engines.sys.mjs"
);

const PSM_ERROR = Cr.NS_ERROR_FAILURE;
// What getService() throws when the component factory fails.
const GET_SERVICE_ERROR = Cr.NS_ERROR_XPC_GS_RETURNED_FAILURE;

const GUID = "aaaaaaaaaaaa";

const COLLECTIONS = [
  {
    name: "credit cards",
    AdapterClass: RustAutofillCreditCardsAdapter,
    EngineClass: BridgedCreditCardsEngine,
    record: {
      "cc-name": "John Doe",
      "cc-number": "4111111111111111",
      "cc-exp-month": 4,
      "cc-exp-year": 2040,
      "cc-type": "visa",
    },
  },
  {
    name: "addresses",
    AdapterClass: RustAutofillAddressesAdapter,
    EngineClass: BridgedAddressesEngine,
    record: {
      "given-name": "John",
      "family-name": "Doe",
      "street-address": "32 Vassar Street",
      "address-level2": "Cambridge",
      "address-level1": "MA",
      "postal-code": "02139",
      country: "US",
    },
  },
];

function checkPSMError(error, message) {
  Assert.equal(error.result, GET_SERVICE_ERROR, message);
  return true;
}

async function rejectsWithPSMError(promise, description) {
  await Assert.rejects(
    promise,
    error => checkPSMError(error, `${description} fails with the PSM error`),
    `${description} throws instead of crashing`
  );
}

add_setup(function mock_psm() {
  // An adapter starts opening the store when it is built, and the open fails
  // before any operation awaits it.
  PromiseTestUtils.allowMatchingRejectionsGlobally(
    /ServiceManager::GetService returned failure code/
  );
  const cid = MockRegistrar.register("@mozilla.org/psm;1", () => {
    throw Components.Exception("NSS could not be initialized", PSM_ERROR);
  });
  // The store and the adapters are singletons that keep the outcome of the
  // first open.
  RustAutofillStore._instance = null;
  for (const { AdapterClass } of COLLECTIONS) {
    AdapterClass._instance = null;
  }

  registerCleanupFunction(() => {
    MockRegistrar.unregister(cid);
    RustAutofillStore._instance = null;
    for (const { AdapterClass } of COLLECTIONS) {
      AdapterClass._instance = null;
    }
  });
});

add_task(async function test_open_rejects() {
  await rejectsWithPSMError(
    new RustAutofillStore().ensureOpen(),
    "Opening the store"
  );
});

add_task(async function test_addresses() {
  const adapter = RustAutofillAddressesAdapter.getInstance();
  const { record } = COLLECTIONS[1];

  await adapter.initialize();
  Assert.ok(adapter.isEmpty(), "The addresses are reported empty");

  await rejectsWithPSMError(adapter.getAll(), "Listing addresses");
  await rejectsWithPSMError(adapter.get(GUID), "Reading an address");
  await rejectsWithPSMError(adapter.add({ ...record }), "Saving an address");
  await rejectsWithPSMError(
    adapter.update(GUID, { ...record }),
    "Updating an address"
  );
  await rejectsWithPSMError(
    adapter.notifyUsed(GUID),
    "Marking an address used"
  );
  await rejectsWithPSMError(adapter.remove(GUID), "Removing an address");
  await rejectsWithPSMError(adapter.removeAll(), "Removing all addresses");
  await rejectsWithPSMError(
    adapter.getSavedFieldNames(),
    "Reading the saved address field names"
  );
});

add_task(async function test_card_secrets() {
  const cards = RustAutofillCreditCardsAdapter.getInstance();
  await rejectsWithPSMError(
    cards.decryptFields({ guid: GUID }, ["cc-number"]),
    "Revealing a card number"
  );
  await rejectsWithPSMError(cards.getSavedCounts(), "Counting saved cards");
});

add_task(async function test_bulk_operations() {
  // The migrator and Sync read and write whole collections.
  for (const { name, AdapterClass } of COLLECTIONS) {
    const adapter = AdapterClass.getInstance();
    await rejectsWithPSMError(adapter.addManyWithMeta([]), `Importing ${name}`);
    await rejectsWithPSMError(
      adapter.addManyTombstones([]),
      `Importing tombstones of the ${name}`
    );
    await rejectsWithPSMError(
      adapter.updateManyWithMeta([]),
      `Replacing ${name}`
    );
    await rejectsWithPSMError(adapter.removeMany([GUID]), `Deleting ${name}`);
    await rejectsWithPSMError(adapter.wipe(), `Wiping ${name}`);
  }
});

add_task(async function test_passports() {
  // Passports have no JSON store, so FormAutofillStorage.getPassports() always
  // opens the Rust store.
  const passports = new Passports(new RustAutofillStore().ensureOpen());
  const record = {
    "passport-name": "John Doe",
    "passport-country": "US",
    "passport-number": "X1234567",
  };

  await rejectsWithPSMError(passports.initialize(), "Initializing passports");
  await rejectsWithPSMError(passports.getAll(), "Reading passports");
  await rejectsWithPSMError(passports.get(GUID), "Reading one passport");
  await rejectsWithPSMError(passports.add({ ...record }), "Saving a passport");
  await rejectsWithPSMError(
    passports.update(GUID, { ...record }),
    "Updating a passport"
  );
  await rejectsWithPSMError(
    passports.notifyUsed(GUID),
    "Marking a passport used"
  );
  await rejectsWithPSMError(
    passports.getMatchRecords({ ...record }).next(),
    "Looking for a matching passport"
  );
  await rejectsWithPSMError(passports.remove(GUID), "Removing a passport");
  await rejectsWithPSMError(passports.removeAll(), "Removing all passports");
  await rejectsWithPSMError(
    passports.getSavedFieldNames(),
    "Reading the saved passport field names"
  );
});

add_task(async function test_sync() {
  for (const { name, AdapterClass, EngineClass } of COLLECTIONS) {
    await rejectsWithPSMError(
      AdapterClass.getInstance().bridgedEngine(),
      `Getting the bridged engine of the ${name}`
    );

    await rejectsWithPSMError(
      new EngineClass(Service).initialize(),
      `Initializing the ${name} engine`
    );

    const engineManager = new EngineManager(Service);
    await engineManager.register(EngineClass);
    Assert.equal(
      engineManager.getAll().length,
      0,
      `The ${name} engine is not registered when it fails to initialize`
    );
  }
});
