/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.download.openInSystemViewerContextMenuItem", true],
      ["browser.download.alwaysOpenInSystemViewerContextMenuItem", true],
    ],
  });
  await task_resetState();
  let downloadDir = await setDownloadDir();
  let pdfFile = await createDownloadedFile(
    PathUtils.join(downloadDir, "downloaded.pdf"),
    DATA_PDF
  );
  let downloadList = await Downloads.getList(Downloads.PUBLIC);
  await downloadList.add(
    await Downloads.createDownload({
      source: { url: "https://example.com/downloaded.pdf" },
      target: { path: pdfFile.path },
      succeeded: true,
      contentType: "application/pdf",
    })
  );

  const originalGetMimeInfo = DownloadsCommon.getMimeInfo;
  registerCleanupFunction(async () => {
    DownloadsCommon.getMimeInfo = originalGetMimeInfo;
    await task_resetState();
  });
});

async function expectedLabel(id, handler) {
  let [{ attributes }] = await document.l10n.formatMessages([
    handler ? { id: `${id}-named`, args: { handler } } : { id },
  ]);
  return attributes.find(a => a.name == "label").value;
}

add_task(async function test_system_viewer_labels_when_menu_opens() {
  await task_openPanel();
  let item;
  await TestUtils.waitForCondition(() => {
    item = document.querySelector("#downloadsListBox richlistitem");
    return item?.hasAttribute("viewable-internally");
  }, "The PDF download can be viewed internally");
  let itemTarget = item.querySelector(".downloadMainArea");
  let contextMenu = DownloadsView.contextMenu;

  const originalGetMimeInfo = DownloadsCommon.getMimeInfo;
  for (let handler of [null, "Viewer A", "Viewer B", null]) {
    DownloadsCommon.getMimeInfo = download => {
      let mimeInfo = originalGetMimeInfo.call(DownloadsCommon, download);
      return {
        type: mimeInfo.type,
        preferredAction: mimeInfo.preferredAction,
        defaultDescription: handler,
      };
    };
    let expected = [
      await expectedLabel("downloads-cmd-use-system-default", handler),
      await expectedLabel("downloads-cmd-always-use-system-default", handler),
    ];

    let seen;
    let shown = BrowserTestUtils.waitForEvent(
      contextMenu,
      "popupshown",
      false,
      ({ target }) => {
        if (target != contextMenu) {
          return false;
        }
        seen = [
          ".downloadUseSystemDefaultMenuItem",
          ".downloadAlwaysUseSystemDefaultMenuItem",
        ].map(selector => {
          let menuitem = contextMenu.querySelector(selector);
          return { hidden: menuitem.hidden, label: menuitem.label };
        });
        return true;
      }
    );
    EventUtils.synthesizeMouseAtCenter(itemTarget, {
      type: "contextmenu",
      button: 2,
    });
    await shown;
    Assert.deepEqual(
      seen,
      expected.map(label => ({ hidden: false, label })),
      `The system viewer items show the ${
        handler ? `"${handler}"` : "generic"
      } labels when the menu opens`
    );
    let hidden = BrowserTestUtils.waitForEvent(contextMenu, "popuphidden");
    contextMenu.hidePopup();
    await hidden;
  }
  DownloadsCommon.getMimeInfo = originalGetMimeInfo;

  let panelHidden = BrowserTestUtils.waitForEvent(
    DownloadsPanel.panel,
    "popuphidden"
  );
  DownloadsPanel.hidePanel();
  await panelHidden;
});
