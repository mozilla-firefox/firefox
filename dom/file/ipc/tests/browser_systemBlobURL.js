/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const BASE_URI = "http://mochi.test:8888/browser/dom/file/ipc/tests/empty.html";
const DATA = "hello world!";

// Blob URLs created by the system principal in the parent process must not be
// readable by system principal code running in a content process.
add_task(async function test_systemBlobURL_notReadableFromContent() {
  let blobURL = URL.createObjectURL(new Blob([DATA]));
  ok(blobURL.startsWith("blob:system/"), `System blob URL: ${blobURL}`);

  let response = await fetch(blobURL);
  is(await response.text(), DATA, "The parent process can read the blob");

  await BrowserTestUtils.withNewTab(BASE_URI, async browser => {
    let result = await SpecialPowers.spawn(
      browser,
      [blobURL],
      async innerBlobURL => {
        let sandbox = Cu.Sandbox(
          Services.scriptSecurityManager.getSystemPrincipal(),
          { wantGlobalProperties: ["fetch"] }
        );
        sandbox.url = innerBlobURL;

        try {
          let text = await Cu.evalInSandbox(
            "fetch(url).then(r => r.text())",
            sandbox
          );
          return { text };
        } catch (e) {
          return { error: String(e) };
        }
      }
    );

    ok(
      result.error,
      `The content process cannot read the system blob: ${result.error}`
    );
    isnot(result.text, DATA, "No data leaked to the content process");
  });

  URL.revokeObjectURL(blobURL);
});
