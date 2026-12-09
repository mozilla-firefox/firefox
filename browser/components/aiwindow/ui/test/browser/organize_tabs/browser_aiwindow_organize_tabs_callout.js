/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SpecialMessageActions } = ChromeUtils.importESModule(
  "resource://messaging-system/lib/SpecialMessageActions.sys.mjs"
);

let win;

add_setup(async function setup() {
  // head.js restores the manager after the file.
  AutoTabGroupingSuggestions._manager = {
    async generateClusters() {
      return { clusterRepresentations: [] };
    },
    async getPredictedLabelForGroup() {
      return "";
    },
  };
  Services.fog.testResetFOG();
  win = await openSharedGroupingWindow();
});

describe("Organize Tabs callout", () => {
  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    await navigateToContent(win);
  });

  afterEach(async () => {
    await closePanelIfOpen(win);
  });

  it("opens the panel from its primary action", async () => {
    await SpecialMessageActions.handleAction(
      {
        type: "OPEN_ORGANIZE_TABS_PANEL",
        data: { source: "callout_click" },
      },
      win.gBrowser.selectedBrowser
    );

    const panel = await TestUtils.waitForCondition(
      () => win.document.getElementById("smartwindow-group-tabs-panel"),
      "The callout's primary action opened the Organize Tabs panel"
    );
    await TestUtils.waitForCondition(
      () => panel.state === "open",
      "The panel finished opening"
    );
    const opened = Glean.smartWindow.autoTabGroupMenuOpened.testGetValue();
    Assert.equal(opened?.length, 1, "One 'menu opened' event recorded");
    Assert.equal(
      opened[0].extra.source,
      "callout_click",
      "The callout is credited with opening the panel"
    );
  });
});
