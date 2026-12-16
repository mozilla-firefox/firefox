/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// eslint-disable-next-line no-unused-vars
const perfMetadata = buildPerfMetadata({
  name: "browser_implicitRoleARIAExpanded.js",
  description:
    "Audit a11y performance when adding 10000 elements with implicit ARIA roles",
});

// Measure the cost of building the accessibility tree for a large number of
// native HTML elements that carry aria-expanded but have no explicit role
// attribute. These elements (e.g. <button>) have an implicit ARIA role
// resolved via ComputedRole() exercised via ApplyARIAState (See bug 1893707).
addAccessibleTask(
  `<div id="container" role="group" style="display:none"></div>`,
  async function testImplicitRoleARIAExpanded(browser) {
    await timeThis(async () => {
      info("Adding many implicit-role elements with aria-expanded");
      await invokeContentTask(browser, [LARGE_NODE_COUNT], count => {
        const container = content.document.getElementById("container");
        for (let c = 0; c < count; ++c) {
          const button = content.document.createElement("button");
          button.setAttribute("aria-expanded", "false");
          container.append(button);
        }
      });
      info("Showing container");
      // We add the nodes to the container while it is hidden to
      // ensure we produce a single show event.
      // This makes the perf comparison more straightforward, i.e.
      // the perf cost of this test isn't drowned out by the show event cost.
      let containerShown = waitForEvent(EVENT_SHOW, "container");
      await invokeContentTask(browser, [], () => {
        content.document
          .getElementById("container")
          .style.removeProperty("display");
      });
      await containerShown;
    });
  }
);
