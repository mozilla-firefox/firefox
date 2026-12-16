/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_addManyNodes.js",
  description: "Audit a11y performance when adding 100000 nodes to DOM.",
});

addAccessibleTask(
  `<div id="container" role="group"></div>`,
  async function testManyShowEvents(browser) {
    await timeThis(async () => {
      info("Adding many children");
      let lastShown = waitForEvent(EVENT_SHOW, "last");
      await invokeContentTask(browser, [XXLARGE_NODE_COUNT], count => {
        const container = content.document.getElementById("container");
        for (let c = 0; c < count; ++c) {
          const child = content.document.createElement("p");
          child.textContent = c;
          container.append(child);
        }
        container.lastChild.id = "last";
      });
      info("Waiting for last show event");
      await lastShown;
    });
  }
);
