/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_testCSSVisibilityChange.js",
  description:
    "Audit a11y performance when changing the CSS visibility of subtree's ancestor.",
});

addAccessibleTask(
  `
  <div id="container" style="visibility: visible; display: none;">
    <p>Maybe visible</p>
    <div style="visibility: visible;">
      Always visible
      <table id="table"></table>
    </div>
  </div>
  <div id="last" style="visibility: hidden;">I am a marker</div>
  `,
  async function testCSSVisibilityChange(browser) {
    info(`Adding ${LARGE_NODE_COUNT} rows to table`);
    const containerShown = waitForEvent(EVENT_SHOW, "container");
    await invokeContentTask(browser, [LARGE_NODE_COUNT], count => {
      const table = content.document.getElementById("table");
      for (let r = 0; r < count; ++r) {
        const cell = table.insertRow().insertCell();
        cell.textContent = r;
      }
      content.document
        .getElementById("container")
        .style.removeProperty("display");
    });
    await containerShown;

    await timeThis(async () => {
      info("Hiding subtree, showing last element");
      let lastShown = waitForEvent(EVENT_SHOW, "last");
      await invokeContentTask(browser, [], () => {
        const container = content.document.getElementById("container");
        container.style.visibility = "hidden";
        const last = content.document.getElementById("last");
        last.style.visibility = "visible";
      });
      info("Waiting for last show event");
      await lastShown;
    });
  }
);
