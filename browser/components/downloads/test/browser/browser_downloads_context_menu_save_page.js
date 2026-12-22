/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

add_task(async function test_save_page_from_content_context_menu() {
  const { Downloads } = ChromeUtils.importESModule(
    "resource://gre/modules/Downloads.sys.mjs"
  );
  const pageURL =
    "https://example.org/document-builder.sjs?html=" +
    encodeURIComponent(
      "<title>Save page</title><p id='content'>Save this page</p>"
    );
  const list = await Downloads.getList(Downloads.PUBLIC);
  const directory = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "save-page"
  );
  const target = PathUtils.join(directory, "page.html");
  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath(target);

  const menu = document.getElementById("contentAreaContextMenu");
  const picker = SpecialPowers.MockFilePicker;
  picker.init(window.browsingContext);

  let download;
  try {
    // Select the destination without opening a native file picker.
    picker.setFiles([file]);
    picker.returnValue = Ci.nsIFilePicker.returnOK;

    info("Opening the local page to save");
    await BrowserTestUtils.withNewTab(pageURL, async browser => {
      const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
      await BrowserTestUtils.synthesizeMouseAtCenter(
        "#content",
        { type: "contextmenu", button: 2 },
        browser
      );
      await shown;
      info("Activating Save Page As");

      const downloadFinished = promiseDownloadFinished(list);
      menu.activateItem(document.getElementById("context-savepage"));
      download = await downloadFinished;
      Assert.ok(download.succeeded, "The page download succeeded");
      Assert.ok(
        (await IOUtils.readUTF8(target)).includes("Save this page"),
        "The saved file contains the page content"
      );
    });
  } finally {
    if (menu.state !== "closed") {
      menu.hidePopup();
    }
    picker.cleanup();

    try {
      if (download?.target.path === target) {
        await list.remove(download);
        await download.finalize(true);
      }
    } finally {
      await IOUtils.remove(directory, { recursive: true });
    }
  }
});
