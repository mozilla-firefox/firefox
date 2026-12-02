/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);

function getExposures() {
  return (Glean.nimbusEvents.exposure.testGetValue("events") ?? []).filter(
    e => e.extra.feature_id === "importImprovements"
  );
}

// The feature remembers that it sent an exposure for the rest of the session.
function resetExposure() {
  NimbusFeatures.importImprovements._didSendExposureEvent = false;
  Services.fog.testResetFOG();
}

/**
 * Imports a single bookmarks resource from the InternalTestingProfileMigrator
 * through MigratorBase.migrate.
 */
async function importBookmarks() {
  let sandbox = sinon.createSandbox();
  sandbox
    .stub(InternalTestingProfileMigrator.prototype, "getResources")
    .resolves([
      {
        type: MigrationUtils.resourceTypes.BOOKMARKS,
        migrate(callback) {
          callback(true);
        },
      },
    ]);
  let migrator = await MigrationUtils.getMigrator(
    InternalTestingProfileMigrator.key
  );
  try {
    await migrator.migrate(MigrationUtils.resourceTypes.BOOKMARKS, false, null);
  } finally {
    sandbox.restore();
    migrator.flushResourceCache();
    Services.prefs.clearUserPref("browser.migrate.interactions.bookmarks");
  }
}

add_setup(async function () {
  registerCleanupFunction(resetExposure);
});

add_task(async function test_enrollment_and_exposure() {
  resetExposure();
  Assert.ok(
    MigrationUtils.importImprovementsEnabled,
    "Improvements are enabled by default"
  );

  let doExperimentCleanup = await NimbusTestUtils.enrollWithFeatureConfig({
    featureId: "importImprovements",
    value: { enabled: false },
  });
  try {
    Assert.ok(
      !MigrationUtils.importImprovementsEnabled,
      "Improvements are disabled by the enrollment"
    );
    await withMigrationWizardDialog(async () => {});
    Assert.equal(
      getExposures().length,
      0,
      "No exposure is recorded when the wizard is shown"
    );

    await importBookmarks();
    await TestUtils.waitForCondition(
      () => getExposures().length == 1,
      "Exposure is recorded when an import runs"
    );

    await importBookmarks();
    Assert.equal(
      getExposures().length,
      1,
      "Exposure is recorded once per session"
    );
  } finally {
    await doExperimentCleanup();
  }

  Assert.ok(
    MigrationUtils.importImprovementsEnabled,
    "Improvements are enabled again after unenrolling"
  );
});

add_task(async function test_no_exposure_during_startup_migration() {
  resetExposure();
  let doExperimentCleanup = await NimbusTestUtils.enrollWithFeatureConfig({
    featureId: "importImprovements",
    value: { enabled: false },
  });
  let sandbox = sinon.createSandbox();
  try {
    sandbox.stub(MigrationUtils, "isStartupMigration").get(() => true);
    Assert.ok(
      MigrationUtils.importImprovementsEnabled,
      "Improvements are always enabled during a startup migration"
    );
    await MigrationUtils.recordImportImprovementsExposure();
    Assert.equal(
      getExposures().length,
      0,
      "No exposure is recorded during a startup migration"
    );

    sandbox.restore();
    Assert.ok(
      !MigrationUtils.importImprovementsEnabled,
      "The enrollment applies once the startup migration is over"
    );
    await MigrationUtils.recordImportImprovementsExposure();
    Assert.equal(
      getExposures().length,
      1,
      "Exposure is recorded once the startup migration is over"
    );
  } finally {
    sandbox.restore();
    await doExperimentCleanup();
  }
});
