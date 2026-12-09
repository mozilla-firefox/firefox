/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MAX_AITAB_CONTEXT_TABS } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/aitab/AITabSources.sys.mjs"
);

const MORE_THAN_LIMIT_TAB_COUNT = MAX_AITAB_CONTEXT_TABS + 2;

const tabUrl = index => `https://example.com/?tab=${index}`;

describe("when selecting URLs to build an AITab", () => {
  describe("when the user chooses more tabs than the limit", () => {
    const page = useSharedAITabWindow({ engine: true });
    let gUrlsOldestFirst;
    let gUrlsNewestFirst;

    async function createAITabFromAllTabs() {
      const { selectedTab } = page.win.gBrowser;
      const selectMenu = await openTabContextMenu(page.win, selectedTab);
      await activateItemAndWait(
        selectMenu,
        page.win.document.getElementById("context_selectAllTabs")
      );
      const createMenu = await openTabContextMenu(page.win, selectedTab);
      return activateAndWaitForAITabCreation(page.win, () =>
        activateItemAndWait(
          createMenu,
          page.win.document.getElementById("context_createAITab")
        )
      );
    }

    beforeEach(async () => {
      gUrlsOldestFirst = Array.from(
        { length: MORE_THAN_LIMIT_TAB_COUNT },
        (_, i) => tabUrl(i)
      );
      gUrlsNewestFirst = gUrlsOldestFirst.toReversed();
      await openTabsOldestFirst(page.win, gUrlsOldestFirst);
    });

    it("should keep only the most recently accessed tabs, up to the limit", async () => {
      const tab = await createAITabFromAllTabs();
      await assertAITabCreatedFrom(
        tab,
        gUrlsNewestFirst.slice(0, MAX_AITAB_CONTEXT_TABS),
        page.engine
      );
    });

    it("should keep an open AITab page that was accessed most recently", async () => {
      const smartPageUrl = "about:smartpage?page=some_page";
      await BrowserTestUtils.openNewForegroundTab(
        page.win.gBrowser,
        smartPageUrl
      );

      const tab = await createAITabFromAllTabs();
      await assertAITabCreatedFrom(
        tab,
        [
          smartPageUrl,
          ...gUrlsNewestFirst.slice(0, MAX_AITAB_CONTEXT_TABS - 1),
        ],
        page.engine
      );
    });
  });
});
