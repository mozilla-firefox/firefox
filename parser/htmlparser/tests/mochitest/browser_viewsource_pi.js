"use strict";

add_task(async function () {
  const PAGE_URL = getRootDirectory(gTestPath) + "file_viewsource_pi.html";
  let viewSourceTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "view-source:" + PAGE_URL
  );

  let xhrPromise = new Promise(resolve => {
    let xhr = new XMLHttpRequest();
    xhr.open("GET", PAGE_URL, true);
    xhr.onload = event => resolve(event.target.responseText);
    xhr.send();
  });

  let [piTexts, errorCount, text] = await SpecialPowers.spawn(
    viewSourceTab.linkedBrowser,
    [],
    async function () {
      return [
        Array.from(
          content.document.querySelectorAll(".pi"),
          s => s.textContent
        ),
        content.document.querySelectorAll(".error").length,
        content.document.body.textContent,
      ];
    }
  );

  Assert.deepEqual(
    piTexts,
    ["<?start name=x>", "<?end>", "<?marker name=y>"],
    "Markers should be highlighted as processing instructions"
  );
  is(errorCount, 0, "Markers should not be flagged as parse errors");
  is(text, await xhrPromise, "Sources should match");
  BrowserTestUtils.removeTab(viewSourceTab);
});
