/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ResearchAgent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs"
);
const { AITab } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs"
);

const READY_REPORT = {
  id: "report-ready",
  reportId: "report-ready",
  topic: "What do I need to stay warm and light at Havasupai, Nov 12–15?",
  shortTitle: "Havasupai gear, Nov 12–15",
  reportTitle: "Havasupai Gear Guide",
  status: "ready",
  startedAt: 1000,
  finishedAt: 2000,
  pagesRead: 4,
  slug: "havasupai-gear-guide",
  sources: [
    { id: "tab_1", url: "https://example.com/", extracted: true },
    { id: "result_1", url: "https://example.org/a", extracted: true },
    { id: "result_2", url: "https://example.org/b", extracted: false },
    { id: "result_3", url: "https://example.net/c", extracted: true },
    { id: "result_4", url: "https://example.net/d", extracted: true },
  ],
};

const RUNNING_REPORT = {
  id: "report-running",
  reportId: "report-running",
  topic: "Is a JR pass worth it if I base myself in Kyoto?",
  shortTitle: "Skip the pass, base in Kyoto",
  reportTitle: "",
  status: "running",
  startedAt: 3000,
  finishedAt: null,
  pagesRead: 0,
  slug: "",
  sources: [],
};

/**
 * Opens the Tasks page and waits for its research reports to load.
 *
 * @returns {Promise<MozBrowser>}
 */
async function openTasksPage() {
  const tab = await useTabs().open("about:smartwindowtasks");
  await TestUtils.waitForCondition(
    () => ResearchAgent.listReports.called,
    "Waiting for the page to ask for research reports"
  );
  return tab.linkedBrowser;
}

/**
 * Reads the research cards on the Tasks page, expanding each one.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<object>} The group heading and count, and each card
 */
function readResearchGroup(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const tasks = content.document.querySelector("ai-tasks");
    const group = await ContentTaskUtils.waitForCondition(
      () =>
        tasks.shadowRoot
          ?.querySelector("research-display")
          ?.shadowRoot?.querySelector("ai-tasks-group.research-group"),
      "Waiting for the research group"
    );
    const items = Array.from(group.querySelectorAll("research-report-item"));
    const cards = [];
    for (const item of items) {
      await item.updateComplete;
      item.shadowRoot.querySelector(".chev").click();
      await item.updateComplete;
      const root = item.shadowRoot;
      const sources = root.querySelector(".sources [data-l10n-id]");
      cards.push({
        title: root.querySelector(".title").textContent.trim(),
        topic: root.querySelector(".topic").textContent.trim(),
        sourcesL10nId: sources?.getAttribute("data-l10n-id") ?? null,
        sourcesL10nArgs: sources
          ? JSON.parse(sources.getAttribute("data-l10n-args"))
          : null,
        icons: Array.from(root.querySelectorAll(".source-icon"), img =>
          img.getAttribute("src")
        ),
        iconsLoaded: await Promise.all(
          Array.from(root.querySelectorAll(".source-icon"), img =>
            img
              .decode()
              .then(() => img.naturalWidth > 0)
              .catch(() => false)
          )
        ),
        openDisabled: root.querySelector("moz-button").hasAttribute("disabled"),
      });
    }
    return {
      headingL10nId: group.wrappedJSObject.headingL10nId,
      countL10nArgs: { ...group.wrappedJSObject.countL10nArgs },
      cards,
    };
  });
}

/**
 * Whether the Tasks page shows a research group, once it has loaded its
 * constants and reports.
 *
 * @param {MozBrowser} browser
 * @param {number} reportCount - How many reports the page should have loaded
 * @returns {Promise<boolean>}
 */
function hasResearchGroup(browser, reportCount) {
  return SpecialPowers.spawn(browser, [reportCount], async count => {
    const tasks = content.document.querySelector("ai-tasks").wrappedJSObject;
    await ContentTaskUtils.waitForCondition(
      () =>
        Object.isFrozen(tasks._constants) &&
        tasks.researchReports.length === count,
      "Waiting for the page to load its constants and reports"
    );
    await tasks.updateComplete;
    const display = tasks.shadowRoot.querySelector("research-display");
    await display?.updateComplete;
    return !!display?.shadowRoot.querySelector("ai-tasks-group.research-group");
  });
}

describe("the research section on the Tasks page", () => {
  const sandbox = useSandbox();

  /**
   * Gives each test the reports ResearchAgent lists.
   *
   * @param {Array<object>} reports
   */
  function useReports(reports) {
    beforeEach(() => {
      sandbox.stub(ResearchAgent, "listReports").returns(reports);
      sandbox
        .stub(ResearchAgent, "getReport")
        .callsFake(id => reports.find(r => r.reportId === id) ?? null);
    });
  }

  describe("with research enabled", () => {
    usePrefs([["browser.smartwindow.research.enabled", true]]);

    describe("and reports", () => {
      useReports([RUNNING_REPORT, READY_REPORT]);

      it("lists the reports in a Research group", async () => {
        const browser = await openTasksPage();
        const { headingL10nId, countL10nArgs, cards } =
          await readResearchGroup(browser);

        Assert.equal(
          headingL10nId,
          "smartwindow-tasks-page-group-research",
          "The group is headed Research"
        );
        Assert.deepEqual(
          countL10nArgs,
          { count: 2 },
          "The group counts its reports"
        );
        Assert.deepEqual(
          cards.map(card => card.title),
          ["Skip the pass, base in Kyoto", "Havasupai gear, Nov 12–15"],
          "Each card is titled with the report's short title, newest first"
        );
        Assert.deepEqual(
          cards.map(card => card.topic),
          [RUNNING_REPORT.topic, READY_REPORT.topic],
          "Each card shows the topic once expanded"
        );
      });

      it("shows the pages a report read", async () => {
        const browser = await openTasksPage();
        const [running, ready] = (await readResearchGroup(browser)).cards;

        Assert.equal(
          ready.sourcesL10nId,
          "smartwindow-research-item-sources-with-tabs",
          "A report that read a tab says how many pages came from tabs"
        );
        Assert.deepEqual(
          ready.sourcesL10nArgs,
          { count: 4, tabCount: 1 },
          "Only pages the report read are counted"
        );
        Assert.deepEqual(
          ready.icons,
          [
            "page-icon:https://example.com/",
            "page-icon:https://example.org/a",
            "page-icon:https://example.net/c",
          ],
          "The first three pages read show their icons"
        );
        Assert.deepEqual(
          ready.iconsLoaded,
          [true, true, true],
          "The icons load"
        );
        Assert.strictEqual(
          running.sourcesL10nId,
          null,
          "A report that read nothing yet shows no sources"
        );
      });

      it("only lets a finished report be opened", async () => {
        const browser = await openTasksPage();
        const [running, ready] = (await readResearchGroup(browser)).cards;

        Assert.ok(running.openDisabled, "A running report can't be opened");
        Assert.ok(!ready.openDisabled, "A finished report can be opened");
      });

      it("opens a finished report in a new tab", async () => {
        const browser = await openTasksPage();
        await readResearchGroup(browser);
        const reportUrl = AITab.buildViewerURL(READY_REPORT.slug);
        const newTab = BrowserTestUtils.waitForNewTab(gBrowser, reportUrl);

        await SpecialPowers.spawn(browser, [], () => {
          const group = content.document
            .querySelector("ai-tasks")
            .shadowRoot.querySelector("research-display")
            .shadowRoot.querySelector("ai-tasks-group.research-group");
          group
            .querySelectorAll("research-report-item")[1]
            .shadowRoot.querySelector("moz-button")
            .click();
        });

        const openedTab = useTabs().track(await newTab);
        Assert.equal(
          openedTab.linkedBrowser.currentURI.spec,
          reportUrl,
          "The report's smart page opens in a new tab"
        );
      });
    });

    describe("and no reports", () => {
      useReports([]);

      it("shows no Research group", async () => {
        const browser = await openTasksPage();
        Assert.ok(
          !(await hasResearchGroup(browser, 0)),
          "There is no Research group without reports"
        );
      });
    });
  });

  describe("with research disabled", () => {
    usePrefs([["browser.smartwindow.research.enabled", false]]);
    useReports([READY_REPORT]);

    it("shows no Research group", async () => {
      const browser = await openTasksPage();
      Assert.ok(
        !(await hasResearchGroup(browser, 1)),
        "There is no Research group when research is disabled"
      );
    });
  });
});
