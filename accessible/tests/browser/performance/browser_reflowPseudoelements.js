/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_reflowPseudoelements.js",
  description:
    "Audit a11y performance when reflowing a table containing 15000 pseudoelements.",
  totalTimeAlertThreshold: 5.0,
});

addAccessibleTask(
  `<div id="container"></div>
  <style>
    .row::before {
      content: attr(data-number);
    }
  </style>`,
  async function testRemoveManySpellingErrors(browser) {
    // populate the container with pseudoelements
    const reorder = waitForEvent(EVENT_REORDER, "container");
    await invokeContentTask(browser, [XLARGE_NODE_COUNT], count => {
      const container = content.document.getElementById("container");
      for (let i = 0; i < count; i++) {
        const newRow = content.document.createElement("div");
        newRow.setAttribute("id", "data" + i);
        newRow.setAttribute("class", "row");
        newRow.setAttribute("data-number", i);
        container.appendChild(newRow);
      }
    });
    info("Waiting for container's EVENT_REORDER.");
    await reorder;

    await timeThis(async () => {
      info("Reflowing...");
      await invokeContentTask(browser, [], () => {
        // We use the following to trigger reflow.
        content.document.body.style.display = "flex";
        content.document.offsetHeight;
      });
      await waitForContentPaint(browser);

      const show = waitForEvent(EVENT_SHOW, "lastRow");
      await invokeContentTask(browser, [], () => {
        // Add a discernable "last row" so we can use its show event as a
        // marker for "all table content is rendered".
        const container = content.document.getElementById("container");
        const lastRow = content.document.createElement("div");
        lastRow.innerText = "I am the last row";
        lastRow.setAttribute("id", "lastRow");
        container.appendChild(lastRow);
      });
      await show;
      info("Last row has been shown after reflow.");
    });
  }
);
