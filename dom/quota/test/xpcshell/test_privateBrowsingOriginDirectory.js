/**
 * Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

/**
 * Private browsing origin directories can be left behind in the default and
 * temporary repositories by profiles that predate the private repository.
 * Temporary storage initialization must remove them, both when the metadata
 * file names the private origin and when the metadata file is missing and the
 * origin is restored from the directory name.
 */

async function testPrivateBrowsingOriginDirectory() {
  const packages = [
    "privateBrowsingOriginDirectory_profile",
    "defaultStorageDirectory_shared",
  ];

  info("Clearing");

  let request = clear();
  await requestFinished(request);

  info("Verifying storage");

  verifyStorage(packages, "beforeInstall");

  info("Installing packages");

  installPackages(packages);

  info("Verifying storage");

  verifyStorage(packages, "afterInstall");

  info("Initializing storage");

  request = init();
  await requestFinished(request);

  // ToDo: Remove this code once we support unknown directories in respository
  // (bug 1594075).
  let invalidDir = getRelativeFile("storage/default/invalid+++example.com");
  invalidDir.remove(true);
  invalidDir = getRelativeFile("storage/temporary/invalid+++example.com");
  invalidDir.remove(true);

  info("Initializing temporary storage");

  request = initTemporaryStorage();
  await requestFinished(request);

  info("Verifying storage");

  verifyStorage(packages, "afterInitTemporaryStorage");

  request = clear();
  await requestFinished(request);
}

async function testSteps() {
  add_task(
    {
      pref_set: [
        [
          "dom.quotaManager.temporaryStorage.clearNonPersistedZeroUsageOrigins",
          false,
        ],
      ],
    },
    testPrivateBrowsingOriginDirectory
  );
}
