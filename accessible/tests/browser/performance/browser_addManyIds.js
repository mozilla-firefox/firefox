/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_addManyIds.js",
  description: "Audit a11y performance when adding 10000 IDs to nodes in DOM.",
});

addAccessibleTask(``, async function testManyShowEvents(browser) {
  info("Setting up many links");
  let showEvt = waitForEvent(EVENT_SHOW, "container");
  await invokeContentTask(browser, [LARGE_NODE_COUNT], count => {
    content.document.body.innerHTML =
      `<div id="container" role="group">` +
      Array.from(new Array(count), () => `<a href="#">link</a>`).join(" ") +
      `</div>`;
    content.linkElements = Array.from(
      content.document.querySelectorAll("#container > a")
    );
  });
  info("Waiting for show event");
  await showEvt;

  await timeThis(async () => {
    info("Adding IDs to links");
    await invokeContentTask(browser, [], () => {
      for (let i = 0; i < content.linkElements.length; i++) {
        content.linkElements[i].setAttribute("id", `anchor-${i}`);
      }
    });
    info("Done adding IDs");
  });
});
