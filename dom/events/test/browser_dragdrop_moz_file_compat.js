/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_PATH = getRootDirectory(gTestPath).replace(
  "chrome://mochitests/content",
  "https://example.com"
);
const PAGE = TEST_PATH + "file_dragdrop_moz_file_compat.html";

const MOZ_FILE = "application/x-moz-file";

async function createDraggedFile() {
  const path = PathUtils.join(
    PathUtils.tempDir,
    "browser_dragdrop_moz_file_compat.txt"
  );
  await IOUtils.writeUTF8(path, "dragged");
  registerCleanupFunction(() => IOUtils.remove(path, { ignoreAbsent: true }));
  return File.createFromFileName(path);
}

async function dropFile(hash) {
  const file = await createDraggedFile();
  return BrowserTestUtils.withNewTab(PAGE + hash, browser =>
    SpecialPowers.spawn(browser, [file], async draggedFile => {
      const doc = content.document;
      EventUtils.synthesizeDrop(
        doc.getElementById("dragsource"),
        doc.getElementById("droptarget"),
        [[{ type: "application/x-moz-file", data: draggedFile }]],
        "copy",
        content
      );
      return {
        seenTypes: JSON.parse(
          JSON.stringify(content.wrappedJSObject.seenTypes)
        ),
        getterCalled: content.wrappedJSObject.getterCalled,
      };
    })
  );
}

async function pasteFile(hash) {
  const path = await IOUtils.createUniqueFile(
    PathUtils.tempDir,
    "browser_dragdrop_moz_file_compat_paste.txt",
    0o600
  );
  await IOUtils.writeUTF8(path, "pasted");
  registerCleanupFunction(() => IOUtils.remove(path, { ignoreAbsent: true }));

  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath(path);
  const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(
    Ci.nsITransferable
  );
  trans.init(null);
  trans.addDataFlavor("application/x-moz-file");
  trans.setTransferData("application/x-moz-file", file);
  Services.clipboard.setData(trans, null, Ci.nsIClipboard.kGlobalClipboard);

  return BrowserTestUtils.withNewTab(PAGE + hash, async browser => {
    await SpecialPowers.spawn(browser, [], () => {
      content.document.getElementById("pastetarget").focus();
    });
    await BrowserTestUtils.synthesizeKey("v", { accelKey: true }, browser);
    return SpecialPowers.spawn(browser, [], async () => {
      await ContentTaskUtils.waitForCondition(
        () => content.wrappedJSObject.seenTypes.paste,
        "Waiting for the paste event"
      );
      return Array.from(content.wrappedJSObject.seenTypes.paste);
    });
  });
}

function checkTypes(seenTypes, expected, description) {
  for (const type of ["dragenter", "dragover", "drop"]) {
    Assert.deepEqual(
      seenTypes[type],
      expected,
      `${description}: types during ${type}`
    );
  }
}

add_task(async function test_no_signature() {
  const { seenTypes } = await dropFile("");
  checkTypes(seenTypes, ["Files"], "Page without a known signature");
});

add_task(async function test_synology_signature() {
  const { seenTypes } = await dropFile("#syno");
  checkTypes(seenTypes, [MOZ_FILE, "Files"], "Synology File Station page");
});

add_task(async function test_paste_no_signature() {
  Assert.deepEqual(
    await pasteFile(""),
    ["Files"],
    "Page without a known signature: types during paste"
  );
});

add_task(async function test_paste_synology_signature() {
  Assert.deepEqual(
    await pasteFile("#syno"),
    [MOZ_FILE, "Files"],
    "Synology File Station page: types during paste"
  );
});

add_task(async function test_synology_signature_getter() {
  const { seenTypes, getterCalled } = await dropFile("#syno-getter");
  checkTypes(seenTypes, ["Files"], "SYNO defined as a getter");
  ok(!getterCalled, "The page's SYNO getter was not called");
});

add_task(async function test_pref_disabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.events.dataTransfer.mozFileTypeCompatHack.enabled", false]],
  });
  const { seenTypes } = await dropFile("#syno");
  checkTypes(seenTypes, ["Files"], "Hack disabled by pref");
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_domain_blocklist() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "dom.events.dataTransfer.mozFileTypeCompatHack.disabled-domains",
        "example.com",
      ],
    ],
  });
  const { seenTypes } = await dropFile("#syno");
  checkTypes(seenTypes, ["Files"], "Domain on the blocklist");
  await SpecialPowers.popPrefEnv();
});
