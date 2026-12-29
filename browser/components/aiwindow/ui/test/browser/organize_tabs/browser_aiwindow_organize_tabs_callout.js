/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useFilePrefs([["browser.smartwindow.autoTabGrouping.enabled", true]]);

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
});

describe("Organize Tabs callout", () => {
  const page = useSharedAIWindow();

  beforeEach(async () => {
    await navigateToContent(page.win);
  });

  it("opens the panel from its primary action", async () => {
    const shown = promiseGroupingPanelShown(page.win);
    await SpecialMessageActions.handleAction(
      {
        type: "OPEN_ORGANIZE_TABS_PANEL",
        data: { source: "callout_click" },
      },
      page.browser
    );

    await shown;
    const opened = Glean.smartWindow.autoTabGroupMenuOpened.testGetValue();
    Assert.equal(opened?.length, 1, "One 'menu opened' event recorded");
    Assert.equal(
      opened[0].extra.source,
      "callout_click",
      "The callout is credited with opening the panel"
    );
  });
});
