/* Any copyright is dedicated to the Public Domain.
https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const HOME_KEY = "Home";
let gTestRoot;
let gFakeHomePath;
let gFakeHomeFile;

add_setup(async () => {
  gTestRoot = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "testResolveArchiveDestFolderPath"
  );
  gFakeHomePath = PathUtils.join(gTestRoot, "FakeHome");
  await IOUtils.makeDirectory(gFakeHomePath);

  gFakeHomeFile = await IOUtils.getFile(gFakeHomePath);

  let dirsvc = Services.dirsvc.QueryInterface(Ci.nsIProperties);
  let originalFile;
  try {
    originalFile = dirsvc.get(HOME_KEY, Ci.nsIFile);
    dirsvc.undefine(HOME_KEY);
  } catch (e) {
    // dirsvc.get will throw if nothing provides for the key and dirsvc.undefine
    // will throw if it's not a persistent entry, in either case we don't want
    // to set the original file in cleanup.
    originalFile = undefined;
  }

  dirsvc.set(HOME_KEY, gFakeHomeFile);
  registerCleanupFunction(() => {
    dirsvc.undefine(HOME_KEY);
    if (originalFile) {
      dirsvc.set(HOME_KEY, originalFile);
    }
  });
});

/**
 * Tests that we create the destination folder if the parent folder exists
 * and the destination folder does not.
 */
add_task(async function test_create_folder() {
  const PARENT_FOLDER = PathUtils.join(gTestRoot, "TestFolder");
  await IOUtils.makeDirectory(PARENT_FOLDER);
  let bs = new BackupService();

  const DESTINATION_PATH = PathUtils.join(
    PARENT_FOLDER,
    BackupService.BACKUP_DIR_NAME
  );
  let path = await bs.resolveArchiveDestFolderPath(DESTINATION_PATH);

  Assert.equal(path, DESTINATION_PATH, "Got back the expected folder path.");
  Assert.ok(await IOUtils.exists(path), "The destination folder was created.");
  Assert.equal(
    (await IOUtils.getChildren(path)).filter(p => !p.endsWith("desktop.ini"))
      .length,
    0,
    "Destination folder should be empty, ignore desktop.ini."
  );
  await IOUtils.remove(PARENT_FOLDER, { recursive: true });
});

/**
 * Tests that we will recreate the configured destination folder if the parent
 * folder does not exist. This recreates the entire configured folder
 * hierarchy.
 */
add_task(async function test_create_parent_folder_hierarchy() {
  const MISSING_PARENT_FOLDER = PathUtils.join(gTestRoot, "DoesNotExistYet");
  Assert.ok(
    !(await IOUtils.exists(MISSING_PARENT_FOLDER)),
    "Folder should not exist yet."
  );
  let bs = new BackupService();

  const CONFIGURED_DESTINATION_PATH = PathUtils.join(
    MISSING_PARENT_FOLDER,
    BackupService.BACKUP_DIR_NAME
  );
  let path = await bs.resolveArchiveDestFolderPath(CONFIGURED_DESTINATION_PATH);
  Assert.equal(
    path,
    CONFIGURED_DESTINATION_PATH,
    "Got back the expected folder path."
  );
  Assert.ok(await IOUtils.exists(path), "The destination folder was created.");

  await IOUtils.remove(MISSING_PARENT_FOLDER, { recursive: true });
});

/**
 * Tests that we return the destination folder if the parent folder exists
 * along with the destination folder.
 */
add_task(async function test_find_folder() {
  const PARENT_FOLDER = PathUtils.join(gTestRoot, "TestFolder");
  const DESTINATION_PATH = PathUtils.join(
    PARENT_FOLDER,
    BackupService.BACKUP_DIR_NAME
  );
  await IOUtils.makeDirectory(DESTINATION_PATH, { createAncestors: true });

  let bs = new BackupService();
  let path = await bs.resolveArchiveDestFolderPath(DESTINATION_PATH);

  Assert.equal(path, DESTINATION_PATH, "Got back the expected folder path.");
  Assert.ok(await IOUtils.exists(path), "The destination folder exists.");
  Assert.equal(
    (await IOUtils.getChildren(path)).filter(p => !p.endsWith("desktop.ini"))
      .length,
    0,
    "Destination folder should be empty, ignore desktop.ini."
  );
  await IOUtils.remove(PARENT_FOLDER, { recursive: true });
});

const LOCALIZED_FOLDER_NAME = "äöü€中文";

function desktopIniText(name) {
  return `\r\n[.ShellClassInfo]\r\nLocalizedResourceName=${name}\r\n`;
}

function utf16LEWithBOM(text) {
  let bytes = [0xff, 0xfe];
  for (let i = 0; i < text.length; i++) {
    let codeUnit = text.charCodeAt(i);
    bytes.push(codeUnit & 0xff, codeUnit >> 8);
  }
  return new Uint8Array(bytes);
}

/**
 * Runs resolveArchiveDestFolderPath on a fresh destination folder, with the
 * localized folder name stubbed to contain non-ASCII characters.
 *
 * @param {Function} [setupFn] - optional async function called with the
 *   desktop.ini path after the destination folder is created, but before
 *   resolveArchiveDestFolderPath runs
 * @returns {Promise<{destPath: string, desktopIni: string}>}
 */
async function resolveWithLocalizedName(setupFn) {
  let sandbox = sinon.createSandbox();
  sandbox
    .stub(BackupService, "BACKUP_DIR_TRANSLATION")
    .get(() => LOCALIZED_FOLDER_NAME);

  let parentFolder = await IOUtils.createUniqueDirectory(
    gTestRoot,
    "DesktopIni"
  );
  let destPath = PathUtils.join(parentFolder, BackupService.BACKUP_DIR_NAME);
  await IOUtils.makeDirectory(destPath);
  let desktopIni = PathUtils.join(destPath, "desktop.ini");
  registerCleanupFunction(() =>
    IOUtils.remove(parentFolder, { recursive: true })
  );

  try {
    if (setupFn) {
      await setupFn(desktopIni);
    }
    let bs = new BackupService();
    await bs.resolveArchiveDestFolderPath(destPath);
  } finally {
    sandbox.restore();
  }
  return { destPath, desktopIni };
}

/**
 * Tests that a newly created desktop.ini is encoded as UTF-16 LE with a BOM,
 * and that the file and its folder get the expected Windows attributes.
 */
add_task(
  { skip_if: () => AppConstants.platform != "win" },
  async function test_desktop_ini_created_as_utf16() {
    let { destPath, desktopIni } = await resolveWithLocalizedName();

    let bytes = await IOUtils.read(desktopIni);
    Assert.deepEqual(
      Array.from(bytes),
      Array.from(utf16LEWithBOM(desktopIniText(LOCALIZED_FOLDER_NAME))),
      "desktop.ini is UTF-16 LE encoded with a BOM."
    );
    Assert.equal(
      new TextDecoder("utf-16le").decode(bytes),
      desktopIniText(LOCALIZED_FOLDER_NAME),
      "desktop.ini decodes to the localized folder name."
    );

    let fileAttrs = await IOUtils.getWindowsAttributes(desktopIni);
    Assert.ok(fileAttrs.system, "desktop.ini has the system attribute.");
    Assert.ok(fileAttrs.hidden, "desktop.ini has the hidden attribute.");
    let folderAttrs = await IOUtils.getWindowsAttributes(destPath);
    Assert.ok(folderAttrs.system, "Folder has the system attribute.");
  }
);

/**
 * Tests that a desktop.ini written by the earlier UTF-8 code path is replaced
 * with a UTF-16 LE encoded one.
 */
add_task(
  { skip_if: () => AppConstants.platform != "win" },
  async function test_desktop_ini_legacy_utf8_repaired() {
    let { desktopIni } = await resolveWithLocalizedName(async path => {
      await IOUtils.writeUTF8(path, desktopIniText(LOCALIZED_FOLDER_NAME));
      await IOUtils.setWindowsAttributes(path, { system: true, hidden: true });
    });

    Assert.deepEqual(
      Array.from(await IOUtils.read(desktopIni)),
      Array.from(utf16LEWithBOM(desktopIniText(LOCALIZED_FOLDER_NAME))),
      "Legacy UTF-8 desktop.ini was rewritten as UTF-16 LE with a BOM."
    );

    let fileAttrs = await IOUtils.getWindowsAttributes(desktopIni);
    Assert.ok(fileAttrs.system, "desktop.ini has the system attribute.");
    Assert.ok(fileAttrs.hidden, "desktop.ini has the hidden attribute.");
  }
);

/**
 * Tests that a desktop.ini customized by the user is left untouched.
 */
add_task(
  { skip_if: () => AppConstants.platform != "win" },
  async function test_desktop_ini_customized_untouched() {
    let customized = utf16LEWithBOM(desktopIniText("My own backups"));
    let { desktopIni } = await resolveWithLocalizedName(path =>
      IOUtils.write(path, customized)
    );

    Assert.deepEqual(
      Array.from(await IOUtils.read(desktopIni)),
      Array.from(customized),
      "Customized desktop.ini was not modified."
    );
  }
);
