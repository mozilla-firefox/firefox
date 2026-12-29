/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const AITAB_PREF = "browser.smartwindow.aitab.enabled";
const UNKNOWN_SLUG = "unknown-slug";
const STORED_SLUG = "stored-slug";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AITAB_PAGE_TYPES:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs",
  AITabStore:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs",
});

describe("about:smartpage store integration", () => {
  usePrefs([[AITAB_PREF, true]]);

  beforeEach(async () => {
    await lazy.AITabStore.destroyDatabase();
  });

  afterEach(async () => {
    await lazy.AITabStore.destroyDatabase();
  });

  const tabs = useTabs();

  it("shows the unavailable state for an unknown slug", async () => {
    const tab = await tabs.open(`about:smartpage?page=${UNKNOWN_SLUG}`);

    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      await content.customElements.whenDefined("aitab-page");
      const element = content.document.querySelector("aitab-page");
      const page = element.wrappedJSObject;

      await page.updateComplete;
      await ContentTaskUtils.waitForMutationCondition(
        element.shadowRoot,
        { childList: true },
        () => element.shadowRoot.querySelector(".aitab-sheet, aitab-error")
      );

      Assert.equal(
        page.status,
        "unavailable",
        "An unknown slug produces the unavailable error state"
      );
      Assert.equal(page.page, null, "No page data is returned");
      Assert.ok(
        element.shadowRoot.querySelector("aitab-error"),
        "The error component is rendered"
      );
    });
  });

  describe("refreshing a generated page", () => {
    const context = useAITabGenerationChat();
    let destination = null;

    // Close the window the page moved to before the chat window and its mock
    // engine go.
    afterEach(async () => {
      if (destination && !destination.closed) {
        await BrowserTestUtils.closeWindow(destination);
      }
      destination = null;
    });

    it("renders a revision when the user returns to the page tab", async () => {
      const originalTitle = "Lisbon hotels";
      const updatedTitle = "Lisbon hotels for families";
      const viewerURL = await createTestAITab(context, originalTitle);
      const pageTab = await openGeneratedAITab(context, viewerURL);
      await waitForAITabHeading(pageTab, originalTitle);
      const windowId =
        pageTab.linkedBrowser.browsingContext.currentWindowGlobal.innerWindowId;

      await selectAITabTestTab(context.chatTab);
      await reviseTestAITab(context, viewerURL, updatedTitle);

      await selectAITabTestTab(pageTab);
      await waitForAITabHeading(pageTab, updatedTitle);

      Assert.equal(
        pageTab.linkedBrowser.browsingContext.currentWindowGlobal.innerWindowId,
        windowId,
        "The page document is unchanged after rendering the revision"
      );
    });

    describe("when the page is moved to a different window", () => {
      const originalTitle = "Lisbon hotels";
      const updatedTitle = "Lisbon hotels for families";
      let pageTab;
      let otherTab;
      let windowId;

      beforeEach(async () => {
        context.viewerURL = await createTestAITab(context, originalTitle);
        const originalTab = await openGeneratedAITab(
          context,
          context.viewerURL
        );
        await waitForAITabHeading(originalTab, originalTitle);
        windowId =
          originalTab.linkedBrowser.browsingContext.currentWindowGlobal
            .innerWindowId;

        destination = await openAIWindow();
        otherTab = destination.gBrowser.selectedTab;
        pageTab = destination.gBrowser.adoptTab(originalTab, {
          tabIndex: destination.gBrowser.tabs.length,
          selectTab: true,
        });
        Assert.ok(pageTab, "The destination window adopts the page tab");
        await waitForAITabHeading(pageTab, originalTitle);
      });

      it("refreshes the selected page when its window becomes active", async () => {
        await focusWindow(context.win);

        await reviseTestAITab(context, context.viewerURL, updatedTitle);

        Assert.equal(
          destination.gBrowser.selectedTab,
          pageTab,
          "The page remains selected while its window is inactive"
        );

        await focusWindow(destination);

        await waitForAITabHeading(pageTab, updatedTitle);

        Assert.equal(
          pageTab.linkedBrowser.browsingContext.currentWindowGlobal
            .innerWindowId,
          windowId,
          "Moving and refreshing the page preserves its document"
        );
      });

      it("refreshes when the moved page tab is selected again", async () => {
        await selectAITabTestTab(otherTab);
        await focusWindow(context.win);
        await reviseTestAITab(context, context.viewerURL, updatedTitle);
        await focusWindow(destination);
        Assert.equal(
          destination.gBrowser.selectedTab,
          otherTab,
          "The page is still in a background tab after window activation"
        );

        await selectAITabTestTab(pageTab);

        await waitForAITabHeading(pageTab, updatedTitle);

        Assert.equal(
          pageTab.linkedBrowser.browsingContext.currentWindowGlobal
            .innerWindowId,
          windowId,
          "Moving and refreshing the page preserves its document"
        );
      });
    });
  });

  describe("with a stored page", () => {
    let storedPage;

    beforeEach(async () => {
      storedPage = await lazy.AITabStore.create({
        convId: "stored-conversation",
        slug: STORED_SLUG,
        title: "Stored AI Tab",
        components: {
          surface: {
            components: [],
            dataModel: {},
          },
        },
      });
    });

    it("loads the stored page through the actor pair", async () => {
      const tab = await tabs.open(`about:smartpage?page=${STORED_SLUG}`);

      await SpecialPowers.spawn(
        tab.linkedBrowser,
        [storedPage],
        async expectedPage => {
          await content.customElements.whenDefined("aitab-page");
          const element = content.document.querySelector("aitab-page");
          const pageComponent = element.wrappedJSObject;

          await pageComponent.updateComplete;
          await ContentTaskUtils.waitForMutationCondition(
            element.shadowRoot,
            { childList: true },
            () => element.shadowRoot.querySelector(".aitab-sheet, aitab-error")
          );

          Assert.equal(
            pageComponent.status,
            "ready",
            "The stored page reaches the ready state"
          );
          Assert.equal(
            pageComponent.page.slug,
            expectedPage.slug,
            "The requested page is returned"
          );
          Assert.equal(
            pageComponent.page.title,
            expectedPage.title,
            "The stored title is returned"
          );
          Assert.deepEqual(
            pageComponent.page.components,
            expectedPage.components,
            "The stored components are returned"
          );
          Assert.ok(
            element.shadowRoot.querySelector(".aitab-sheet"),
            "The page content is rendered"
          );
        }
      );
    });
  });

  describe("page actions by page type", () => {
    it("offers refresh on a chat page", async () => {
      const tab = await openStoredPageOfType(tabs, lazy.AITAB_PAGE_TYPES.CHAT);
      const actions = await readPageActions(tab.linkedBrowser);

      Assert.ok(actions.editable, "A chat page is sent as editable");
      Assert.ok(actions.refresh, "Refresh is offered");
      Assert.ok(actions.delete, "Delete is offered");
    });

    it("does not offer refresh on a digest page", async () => {
      const tab = await openStoredPageOfType(
        tabs,
        lazy.AITAB_PAGE_TYPES.DIGEST
      );
      const actions = await readPageActions(tab.linkedBrowser);

      Assert.ok(!actions.editable, "A digest page is sent as not editable");
      Assert.ok(
        !actions.refresh,
        "Refresh, which rewrites the page, is hidden"
      );
      Assert.ok(actions.delete, "Delete is still offered");
    });

    it("does not offer refresh on a research page", async () => {
      const tab = await openStoredPageOfType(
        tabs,
        lazy.AITAB_PAGE_TYPES.RESEARCH
      );
      const actions = await readPageActions(tab.linkedBrowser);

      Assert.ok(!actions.editable, "A research page is sent as not editable");
      Assert.ok(
        !actions.refresh,
        "Refresh, which rewrites the page, is hidden"
      );
      Assert.ok(actions.delete, "Delete is still offered");
    });
  });
});

/**
 * Focuses a window and waits until it is the active one.
 *
 * @param {ChromeWindow} win - Window to focus.
 */
async function focusWindow(win) {
  const activated =
    Services.focus.activeWindow === win
      ? Promise.resolve()
      : BrowserTestUtils.waitForEvent(win, "activate");
  await SimpleTest.promiseFocus(win);
  await activated;
  Assert.equal(
    Services.focus.activeWindow,
    win,
    "The requested window is active"
  );
}

/**
 * Stores a page of the given type and opens it in a new foreground tab.
 *
 * @param {{open: Function}} tabs - From `useTabs()`.
 * @param {number} pageType - One of AITAB_PAGE_TYPES.
 * @returns {Promise<MozTabbrowserTab>} The tab showing the page.
 */
async function openStoredPageOfType(tabs, pageType) {
  await lazy.AITabStore.create({
    convId: "page-type-conversation",
    slug: STORED_SLUG,
    title: "Typed AI Tab",
    pageType,
    components: { surface: makeAITabSurface("Typed AI Tab") },
  });

  return tabs.open(`about:smartpage?page=${STORED_SLUG}`);
}

/**
 * Reports which page actions the header of a rendered page offers.
 *
 * @param {MozBrowser} browser - Browser showing the stored page.
 * @returns {Promise<{editable: boolean, refresh: boolean, delete: boolean}>}
 */
function readPageActions(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    await content.customElements.whenDefined("aitab-page");
    const page = content.document.querySelector("aitab-page");
    await page.wrappedJSObject.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      page.shadowRoot,
      { childList: true },
      () => page.shadowRoot.querySelector(".aitab-sheet")
    );

    const header = page.shadowRoot.querySelector("aitab-header");
    await header.updateComplete;
    const actions = header.shadowRoot.querySelector("aitab-page-actions");
    await actions.updateComplete;

    return {
      editable: page.wrappedJSObject.page.editable,
      refresh: !!actions.shadowRoot.querySelector(".aitab-action-refresh"),
      delete: !!actions.shadowRoot.querySelector(".aitab-action-delete"),
    };
  });
}
