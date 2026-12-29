/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the single-row Top Sites shown below the Smartbar in the AI Window
 * fullpage (New Tab) mode.
 *
 * These verify that:
 * - Top Sites render (capped at MAX_TOP_SITES) once starter prompts resolve, so
 *   the prompts row and Top Sites paint together instead of shifting.
 * - The browser.smartwindow.hideTopSites pref hides Top Sites live.
 * - Turning Shortcuts off in the New Tab settings also hides them.
 * - Background (hidden) tabs reveal Top Sites without waiting on starters,
 *   which never load for a non-selected tab.
 * - The smartwindow-topsites component renders tiles, falls back through the
 *   icon sources, and dispatches a selection event.
 */

"use strict";

const HIDE_TOP_SITES_PREF = "browser.smartwindow.hideTopSites";
const TOPSITES_FEED_ENABLED_PREF =
  "browser.newtabpage.activity-stream.feeds.topsites";
const MAX_TOP_SITES = 8;

const SAMPLE_SITES = [
  { url: "https://example.com/", label: "Example" },
  { url: "https://example.org/", label: "Example Org" },
];

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smart Window Top Sites", () => {
  const sandbox = useSandbox();

  it("render after starters resolve", async () => {
    sandbox.stub(AboutNewTab, "getTopSites").returns(SAMPLE_SITES);

    const aiWindow = await openResolvedTopSitesPage();

    const tiles = await getRenderedTopSiteTiles(aiWindow);
    Assert.deepEqual(
      tiles.map(t => t.querySelector(".sw-topsite-title").textContent.trim()),
      ["Example", "Example Org"],
      "Tile titles should match the provided sites"
    );
    Assert.deepEqual(
      tiles.map(t => t.getAttribute("href")),
      ["https://example.com/", "https://example.org/"],
      "Tile hrefs should match the provided sites"
    );
  });

  it("render when the store populates late", async () => {
    // On a fresh browser start AboutNewTab's store can still be empty when the AI
    // window first reads it. Simulate that by returning no sites on connect, then
    // populating and firing "newtab-top-sites-changed" to confirm the row appears.
    const getTopSites = sandbox.stub(AboutNewTab, "getTopSites").returns([]);
    const aiWindow = await openResolvedTopSitesPage();
    Assert.equal(
      getTopSiteTiles(aiWindow).length,
      0,
      "No Top Sites should render while the store is empty"
    );

    getTopSites.returns(SAMPLE_SITES);
    Services.obs.notifyObservers(null, "newtab-top-sites-changed");

    Assert.equal(
      (await getRenderedTopSiteTiles(aiWindow)).length,
      SAMPLE_SITES.length,
      "Top Sites should render once the store populates and notifies"
    );
  });

  it("are capped at MAX_TOP_SITES", async () => {
    const manySites = Array.from({ length: MAX_TOP_SITES + 4 }, (_, i) => ({
      url: `https://site${i}.example/`,
      label: `Site ${i}`,
    }));
    sandbox.stub(AboutNewTab, "getTopSites").returns(manySites);

    const aiWindow = await openResolvedTopSitesPage();

    Assert.equal(
      (await getRenderedTopSiteTiles(aiWindow)).length,
      MAX_TOP_SITES,
      "Only the first MAX_TOP_SITES tiles should render in a single row"
    );
  });

  it("are gated on starter resolution", async () => {
    sandbox.stub(AboutNewTab, "getTopSites").returns(SAMPLE_SITES);
    const aiWindow = await openResolvedTopSitesPage();
    Assert.equal(
      (await getRenderedTopSiteTiles(aiWindow)).length,
      SAMPLE_SITES.length,
      "Top Sites should render once starters resolve"
    );

    // Reproduce the pre-resolution state to confirm Top Sites stay hidden,
    // which is what keeps them from painting before the prompts row and jumping.
    aiWindow.startersResolved = false;
    await aiWindow.updateComplete;

    Assert.equal(
      getTopSiteTiles(aiWindow).length,
      0,
      "Top Sites should not render before starters resolve"
    );

    aiWindow.startersResolved = true;
    await aiWindow.updateComplete;

    Assert.equal(
      (await getRenderedTopSiteTiles(aiWindow)).length,
      SAMPLE_SITES.length,
      "Top Sites should render again once starters resolve"
    );
  });

  // Background tabs defer starter prompts until they are shown. Top Sites
  // can render while hidden without causing a visible layout shift.
  it("are revealed in a background tab", async () => {
    sandbox.stub(AboutNewTab, "getTopSites").returns(SAMPLE_SITES);
    await openOnlyAIWindowTab(win);

    const bgTab = BrowserTestUtils.addTab(win.gBrowser, AIWINDOW_URL);
    await BrowserTestUtils.browserLoaded(bgTab.linkedBrowser);
    const aiWindow = await AIWindowUI.waitForAiWindow(bgTab.linkedBrowser);

    Assert.ok(
      bgTab.linkedBrowser.contentDocument.hidden,
      "Background tab document should be hidden"
    );
    await aiWindow.updateComplete;
    await waitForChange(
      aiWindow.shadowRoot,
      () => aiWindow.shadowRoot.querySelector("smartwindow-topsites"),
      "Top Sites render while the tab is hidden"
    );
    Assert.equal(
      (await getRenderedTopSiteTiles(aiWindow)).length,
      SAMPLE_SITES.length,
      "Top Sites should render in a hidden background tab without starters"
    );
    Assert.ok(
      aiWindow.startersResolved,
      "Hidden background tab should resolve Top Sites gating immediately"
    );
  });

  it("publishes the background tab's starter set once it becomes visible", async () => {
    await openOnlyAIWindowTab(win);
    const tab = await useTabs().open(AIWINDOW_URL, { win, background: true });
    const aiWindow = await AIWindowUI.waitForAiWindow(tab.linkedBrowser);
    const published = promiseStartersSettled(
      win,
      detail =>
        detail.tab === tab &&
        detail.mode === "fullpage" &&
        detail.outcome === "published"
    );

    await BrowserTestUtils.switchTab(win.gBrowser, tab);
    const detail = await published;

    Assert.equal(
      detail.conversationId,
      aiWindow.conversationId,
      "The starter set belongs to the tab's conversation"
    );
    Assert.greater(
      detail.starters.length,
      0,
      "The now-visible tab has starters"
    );
  });

  describe("with the hide pref off", () => {
    usePrefs([[HIDE_TOP_SITES_PREF, false]]);

    it("hide when the hide pref turns on", async () => {
      sandbox.stub(AboutNewTab, "getTopSites").returns(SAMPLE_SITES);
      const aiWindow = await openResolvedTopSitesPage();
      Assert.equal(
        (await getRenderedTopSiteTiles(aiWindow)).length,
        SAMPLE_SITES.length,
        "Top Sites should render while the hide pref is false"
      );

      // Flipping the pref on clears Top Sites via the lazy pref observer.
      Services.prefs.setBoolPref(HIDE_TOP_SITES_PREF, true);

      Assert.equal(
        (await getRenderedTopSiteTiles(aiWindow)).length,
        0,
        "Top Sites should hide when the hide pref flips to true"
      );
    });

    describe("and Shortcuts on in the New Tab settings", () => {
      usePrefs([[TOPSITES_FEED_ENABLED_PREF, true]]);

      it("hide when Shortcuts turn off", async () => {
        sandbox.stub(AboutNewTab, "getTopSites").returns(SAMPLE_SITES);
        const aiWindow = await openResolvedTopSitesPage();
        Assert.equal(
          (await getRenderedTopSiteTiles(aiWindow)).length,
          SAMPLE_SITES.length,
          "Top Sites should render while both prefs allow them"
        );

        // Turning Shortcuts off in the New Tab settings must clear the row.
        Services.prefs.setBoolPref(TOPSITES_FEED_ENABLED_PREF, false);

        Assert.equal(
          (await getRenderedTopSiteTiles(aiWindow)).length,
          0,
          "Top Sites should hide when Shortcuts are disabled in New Tab settings"
        );
      });
    });
  });

  describe("component", () => {
    let doc;

    beforeEach(async () => {
      await openOnlyAIWindowTab(win);
      doc = win.gBrowser.selectedBrowser.contentDocument;
    });

    it("renders no container without sites", async () => {
      const el = await appendTopSitesElement(doc, []);

      Assert.equal(
        el.shadowRoot.querySelector(".sw-topsites-container"),
        null,
        "No container should render when there are no sites"
      );
    });

    it("falls back from tippyTopIcon to favicon to page-icon", async () => {
      const el = await appendTopSitesElement(doc, [
        {
          url: "https://a.example/",
          label: "A",
          tippyTopIcon: "page-icon:https://a.example/icon",
          favicon: "page-icon:https://a.example/fav",
        },
        {
          url: "https://b.example/",
          label: "B",
          favicon: "page-icon:https://b.example/fav",
        },
        { url: "https://c.example/", label: "C" },
      ]);

      const imgs = el.shadowRoot.querySelectorAll(".sw-topsite-icon img");
      Assert.equal(
        imgs[0].getAttribute("src"),
        "page-icon:https://a.example/icon",
        "tippyTopIcon takes precedence"
      );
      Assert.equal(
        imgs[1].getAttribute("src"),
        "page-icon:https://b.example/fav",
        "favicon is used when there is no tippyTopIcon"
      );
      Assert.equal(
        imgs[2].getAttribute("src"),
        "page-icon:https://c.example/",
        "page-icon is the final fallback"
      );
    });

    it("dispatches the selected tile's url and position", async () => {
      const el = await appendTopSitesElement(doc, [
        { url: "https://a.example/", label: "A" },
        { url: "https://b.example/", label: "B" },
        { url: "https://c.example/", label: "C" },
      ]);
      const selected = new Promise(resolve =>
        el.addEventListener(
          "SmartWindowTopSites:site-selected",
          e => resolve(e.detail),
          { once: true }
        )
      );

      el.shadowRoot.querySelectorAll(".sw-topsite")[2].click();

      const detail = await selected;
      Assert.equal(
        detail.url,
        "https://c.example/",
        "Selection event should carry the selected site url"
      );
      Assert.equal(
        detail.position,
        2,
        "Selection event should carry the 0-indexed tile position"
      );
    });
  });

  describe("telemetry", () => {
    useTelemetry();

    it("records enabled and one impression", async () => {
      sandbox.stub(AboutNewTab, "getTopSites").returns(SAMPLE_SITES);

      const aiWindow = await openResolvedTopSitesPage();

      Assert.equal(
        (await getRenderedTopSiteTiles(aiWindow)).length,
        SAMPLE_SITES.length,
        "Top Sites tiles should render"
      );
      await Services.fog.testFlushAllChildren();
      Assert.strictEqual(
        Glean.smartWindow.topsitesEnabled.testGetValue(),
        true,
        "topsites_enabled should be true when Top Sites are shown"
      );
      const impressions = Glean.smartWindow.topsitesImpression.testGetValue();
      Assert.equal(
        impressions?.length,
        1,
        "A single topsites_impression event should be recorded per row load"
      );
      Assert.equal(
        impressions[0].extra.visible_topsites,
        String(SAMPLE_SITES.length),
        "Impression should report the number of visible Top Sites"
      );
    });

    it("records a click with its position and the visible count", async () => {
      const sites = [
        { url: "https://example.com/", label: "Example" },
        { url: "https://example.org/", label: "Example Org" },
        { url: "https://example.net/", label: "Example Net" },
      ];
      sandbox.stub(AboutNewTab, "getTopSites").returns(sites);
      // Stub navigation so clicking a tile records telemetry without loading a page.
      sandbox.stub(URILoadingHelper, "openTrustedLinkIn");
      const aiWindow = await openResolvedTopSitesPage();
      const tiles = await getRenderedTopSiteTiles(aiWindow);
      Assert.equal(tiles.length, sites.length, "Top Sites tiles render");

      // Click the third tile (0-indexed position 2).
      tiles[2].click();

      await Services.fog.testFlushAllChildren();
      const clicks = Glean.smartWindow.topsitesClick.testGetValue();
      Assert.equal(
        clicks.length,
        1,
        "One topsites_click event should be recorded"
      );
      Assert.equal(
        clicks[0].extra.position,
        "2",
        "Click should report the 0-indexed tile position"
      );
      Assert.equal(
        clicks[0].extra.visible_topsites,
        String(sites.length),
        "Click should report the number of visible Top Sites"
      );
      Assert.ok(
        URILoadingHelper.openTrustedLinkIn.calledOnce,
        "Clicking a tile should trigger navigation"
      );
      Assert.equal(
        URILoadingHelper.openTrustedLinkIn.firstCall.args[1],
        "https://example.net/",
        "Navigation should target the clicked site url"
      );
    });

    describe("with the hide pref on", () => {
      usePrefs([[HIDE_TOP_SITES_PREF, true]]);

      it("records enabled as false and no impression", async () => {
        sandbox.stub(AboutNewTab, "getTopSites").returns(SAMPLE_SITES);

        await openResolvedTopSitesPage();

        await Services.fog.testFlushAllChildren();
        Assert.strictEqual(
          Glean.smartWindow.topsitesEnabled.testGetValue(),
          false,
          "topsites_enabled should be false when the hide pref is set"
        );
        Assert.equal(
          Glean.smartWindow.topsitesImpression.testGetValue(),
          null,
          "No impression should be recorded while Top Sites are hidden"
        );
      });
    });
  });
});

/**
 * @param {Element} aiWindow
 * @returns {Element[]} The Top Sites tiles the ai-window renders.
 */
function getTopSiteTiles(aiWindow) {
  const el = aiWindow?.shadowRoot?.querySelector("smartwindow-topsites");
  if (!el) {
    return [];
  }
  return Array.from(el.shadowRoot.querySelectorAll(".sw-topsite"));
}

async function getRenderedTopSiteTiles(aiWindow) {
  await aiWindow.updateComplete;
  await aiWindow.shadowRoot.querySelector("smartwindow-topsites")
    ?.updateComplete;
  return getTopSiteTiles(aiWindow);
}

/**
 * Opens a fresh Smart Window full page in the shared window and waits for its
 * starter prompts to resolve, so they can't flip startersResolved under the
 * test's assertions.
 *
 * @returns {Promise<Element>} The page's ai-window element.
 */
async function openResolvedTopSitesPage() {
  const previousTab = win.gBrowser.selectedTab;
  const settled = promiseStartersSettled(
    win,
    ({ tab, mode, outcome }) =>
      tab !== previousTab &&
      tab === win.gBrowser.selectedTab &&
      mode === "fullpage" &&
      outcome === "published"
  );
  const aiWindow = await openOnlyAIWindowTab(win);
  const { conversationId } = await settled;
  Assert.equal(
    conversationId,
    aiWindow.conversationId,
    "Starter prompts settled for the new tab's conversation"
  );
  return aiWindow;
}

/**
 * Appends a smartwindow-topsites element showing `sites` to the page.
 *
 * @param {Document} doc
 * @param {object[]} sites
 * @returns {Promise<Element>} The rendered element.
 */
async function appendTopSitesElement(doc, sites) {
  const el = doc.createElement("smartwindow-topsites");
  el.sites = sites;
  doc.body.appendChild(el);
  await el.updateComplete;
  return el;
}
