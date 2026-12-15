/*
 * Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

"use strict";

add_task(async function test_file_dir_listing_basic() {
  const dir = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "dirListing"
  );
  registerCleanupFunction(() => IOUtils.remove(dir, { recursive: true }));

  await IOUtils.makeDirectory(PathUtils.join(dir, "subdir"));
  await IOUtils.writeUTF8(PathUtils.join(dir, "b.txt"), "b");
  await IOUtils.writeUTF8(PathUtils.join(dir, "a.txt"), "a");
  await IOUtils.writeUTF8(PathUtils.join(dir, ".hidden"), "hidden");

  const url = Services.io.newFileURI(new FileUtils.File(dir)).spec;
  const expectHidden = AppConstants.platform != "win";

  await BrowserTestUtils.withNewTab(
    { gBrowser, url },
    async function (browser) {
      await SpecialPowers.spawn(browser, [expectHidden], async hidden => {
        const doc = content.document;
        const sheet = Array.from(doc.styleSheets).find(s =>
          s.href?.endsWith("/dirListing/dirListing.css")
        );
        ok(sheet, "dirListing.css is linked");
        Assert.greater(sheet.cssRules.length, 0, "dirListing.css loaded");

        const table = doc.querySelector("table");
        is(table.getAttribute("order"), "", "dirListing.js ran");

        const rowNames = () =>
          Array.from(table.tBodies[0].rows, row =>
            row.cells[0].querySelector("a").textContent.trim()
          );
        const ascending = ["subdir", ".hidden", "a.txt", "b.txt"];

        const nameHeader = table.tHead.rows[0].cells[0];
        nameHeader.click();
        is(table.getAttribute("order"), "asc", "Sorted ascending");
        Assert.deepEqual(rowNames(), ascending, "Rows in ascending order");
        nameHeader.click();
        is(table.getAttribute("order"), "desc", "Sorted descending");
        Assert.deepEqual(
          rowNames(),
          ascending.toReversed(),
          "Rows in descending order"
        );
        if (!hidden) {
          return;
        }
        const showHidden = doc.getElementById("UI_showHidden");
        const hiddenRow = doc.querySelector("tr.hidden-object");
        ok(hiddenRow, "Have a hidden row");
        ok(
          ContentTaskUtils.isVisible(showHidden),
          "Show hidden toggle is visible"
        );
        ok(
          ContentTaskUtils.isVisible(hiddenRow),
          "Hidden row shown while toggle is checked"
        );
        showHidden.querySelector("input").click();
        ok(
          ContentTaskUtils.isHidden(hiddenRow),
          "Hidden row hidden after unchecking the toggle"
        );
      });
    }
  );
});
