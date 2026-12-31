/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const AITAB_PREF = "browser.smartwindow.aitab.enabled";
const READY_SLUG = "view_page";

const READY_PAGE = {
  convId: "conv-view",
  slug: READY_SLUG,
  title: "View",
  components: {
    surface: {
      components: [
        { id: "root", component: "Page", header: "hdr", children: [] },
        {
          id: "hdr",
          component: "Header",
          title: "View",
          references: {
            items: [{ title: "Example", href: "https://example.com/source" }],
          },
        },
      ],
      dataModel: {},
    },
  },
};

describe("AI Tab telemetry", () => {
  const tabs = useTabs();

  beforeEach(async () => {
    // Each test downloads the heading font again, as after a sync.
    await RemoteSettings("ai-window-aitab").emit("sync", { data: {} });
  });

  usePrefs([[AITAB_PREF, true]]);

  useTelemetry();

  it("records an unavailable view when the address has no page name", async () => {
    const viewRecorded = observeAITabView();
    await BrowserTestUtils.withNewTab("about:smartpage", async browser => {
      await SpecialPowers.spawn(browser, [], async () => {
        await content.customElements.whenDefined("aitab-page");
        const page =
          content.document.querySelector("aitab-page").wrappedJSObject;
        await page.updateComplete;
        await ContentTaskUtils.waitForMutationCondition(
          Cu.unwaiveXrays(page.shadowRoot),
          { childList: true },
          () => page.shadowRoot.querySelector(".aitab-sheet, aitab-error")
        );
      });
      await viewRecorded(browser);
    });

    const events = Glean.smartWindow.aitabView.testGetValue();
    Assert.equal(events.length, 1, "One view is recorded");
    Assert.equal(events[0].extra.outcome, "unavailable");
    Assert.equal(events[0].extra.font, "unavailable");
  });

  it("records an unavailable view when the page is not stored", async () => {
    const viewRecorded = observeAITabView();
    await BrowserTestUtils.withNewTab(
      "about:smartpage?page=missing_page",
      async browser => {
        await SpecialPowers.spawn(browser, [], async () => {
          await content.customElements.whenDefined("aitab-page");
          const page =
            content.document.querySelector("aitab-page").wrappedJSObject;
          await page.updateComplete;
          await ContentTaskUtils.waitForMutationCondition(
            Cu.unwaiveXrays(page.shadowRoot),
            { childList: true },
            () => page.shadowRoot.querySelector(".aitab-sheet, aitab-error")
          );
          Assert.equal(
            page.status,
            "unavailable",
            "A missing row leaves the page unavailable"
          );
        });
        await viewRecorded(browser);
      }
    );

    const view = Glean.smartWindow.aitabView.testGetValue()[0].extra;
    Assert.equal(view.outcome, "unavailable");
    Assert.equal(view.font, "unavailable");
  });

  describe("a stored page", () => {
    beforeEach(async () => {
      await clearAITabStore();
      await AITabStore.create(READY_PAGE);
    });

    afterEach(async () => {
      await clearAITabStore();
    });

    useTelemetry();

    it("records a ready view", async () => {
      const viewRecorded = observeAITabView();
      await BrowserTestUtils.withNewTab(
        `about:smartpage?page=${READY_SLUG}`,
        async browser => {
          await waitForReadyPage(browser);
          await viewRecorded(browser);
          const [view] = Glean.smartWindow.aitabView.testGetValue();
          Assert.equal(
            view.extra.outcome,
            "ready",
            "The ready view is recorded"
          );
          Assert.equal(
            view.extra.origin_id,
            READY_PAGE.convId,
            "With the chat that made the page"
          );
          Assert.equal(
            view.extra.font,
            "unavailable",
            "No heading font bytes leaves the face uninstalled"
          );
        }
      );
    });

    it("records link clicks", async () => {
      await BrowserTestUtils.withNewTab(
        `about:smartpage?page=${READY_SLUG}`,
        async browser => {
          await waitForReadyPage(browser);
          const actor =
            browser.browsingContext.currentWindowGlobal.getActor("AITab");
          Services.fog.testResetFOG();

          await actor.receiveMessage({
            name: "AITab:OpenLink",
            data: { url: "javascript:alert(1)" },
          });
          Assert.ok(
            !Glean.smartWindow.aitabLinkClick.testGetValue(),
            "A non-http link is not recorded"
          );

          const opened = BrowserTestUtils.waitForNewTab(
            gBrowser,
            "https://example.com/source"
          );
          await SpecialPowers.spawn(browser, [], async () => {
            const page = content.document.querySelector("aitab-page");
            const header = page.shadowRoot.querySelector("aitab-header");
            await header.wrappedJSObject.updateComplete;
            const group = header.shadowRoot.querySelector(
              "ai-grouped-chip-container"
            );
            await group.wrappedJSObject.updateComplete;
            const findMenu = () =>
              group.shadowRoot.querySelector("smartwindow-panel-list");
            await ContentTaskUtils.waitForMutationCondition(
              group.shadowRoot,
              { childList: true, subtree: true },
              findMenu
            );
            findMenu().dispatchEvent(
              new content.CustomEvent("item-selected", {
                bubbles: true,
                composed: true,
                detail: Cu.cloneInto(
                  { id: "https://example.com/source" },
                  content
                ),
              })
            );
          });
          tabs.track(await opened);

          await actor.receiveMessage({
            name: "AITab:OpenLink",
            data: {
              url: "https://example.com/source",
              preferSwitchToTab: true,
              component_type: "Header",
            },
          });
          const clicks = Glean.smartWindow.aitabLinkClick.testGetValue();
          Assert.equal(
            clicks.length,
            2,
            "The open and the later switch are recorded"
          );
          Assert.equal(clicks[0].extra.origin_id, READY_PAGE.convId);
          Assert.equal(clicks[0].extra.component_type, "Header");
          Assert.equal(clicks[0].extra.result, "new");
          Assert.equal(clicks[1].extra.result, "switch");

          const loose = BrowserTestUtils.waitForNewTab(
            gBrowser,
            "https://example.com/loose"
          );
          await SpecialPowers.spawn(browser, [], async () => {
            content.document.documentElement.dispatchEvent(
              new content.CustomEvent("AITab:OpenLink", {
                bubbles: true,
                composed: true,
                detail: Cu.cloneInto(
                  { url: "https://example.com/loose" },
                  content
                ),
              })
            );
          });
          tabs.track(await loose);
          const looseClicks = Glean.smartWindow.aitabLinkClick.testGetValue();
          Assert.equal(
            looseClicks.length,
            3,
            "A click outside a block is recorded"
          );
          Assert.equal(looseClicks[2].extra.component_type, "unknown");
          Assert.equal(looseClicks[2].extra.result, "new");
        }
      );
    });

    it("records one delete", async () => {
      const url = `about:smartpage?page=${READY_SLUG}`;
      await BrowserTestUtils.withNewTab(url, async first => {
        await waitForReadyPage(first);
        await BrowserTestUtils.withNewTab(url, async second => {
          await waitForReadyPage(second);
          Services.fog.testResetFOG();
          await BrowserTestUtils.switchTab(
            gBrowser,
            gBrowser.getTabForBrowser(first)
          );
          await deletePageThroughActor(first);
          await BrowserTestUtils.switchTab(
            gBrowser,
            gBrowser.getTabForBrowser(second)
          );
          await deletePageThroughActor(second);
          Assert.deepEqual(
            Glean.smartWindow.aitabDelete
              .testGetValue()
              .map(({ extra }) => extra),
            [{ origin_id: READY_PAGE.convId }],
            "Only a delete that removes a stored page is recorded"
          );
        });
      });
    });
  });
});

async function waitForReadyPage(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    await content.customElements.whenDefined("aitab-page");
    const page = content.document.querySelector("aitab-page").wrappedJSObject;
    await page.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      Cu.unwaiveXrays(page.shadowRoot),
      { childList: true },
      () => page.shadowRoot.querySelector(".aitab-sheet")
    );
  });
}
