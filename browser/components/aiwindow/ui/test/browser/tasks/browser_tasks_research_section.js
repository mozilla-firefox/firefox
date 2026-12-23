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
        buttons: Array.from(root.querySelectorAll(".actions moz-button"), b =>
          b.getAttribute("data-l10n-id")
        ),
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

/**
 * Waits for the research cards on the Tasks page to show the given titles.
 *
 * @param {MozBrowser} browser
 * @param {string[]} titles - Expected card titles, in order
 */
function waitForResearchCards(browser, titles) {
  return SpecialPowers.spawn(browser, [titles], async expected => {
    const tasks = content.document.querySelector("ai-tasks");
    await ContentTaskUtils.waitForCondition(
      () => {
        const items = Array.from(
          tasks.shadowRoot
            ?.querySelector("research-display")
            ?.shadowRoot?.querySelectorAll("research-report-item") ?? []
        );
        return (
          JSON.stringify(
            items.map(item =>
              item.shadowRoot?.querySelector(".title")?.textContent.trim()
            )
          ) === JSON.stringify(expected)
        );
      },
      `Waiting for the research cards ${JSON.stringify(expected)}`
    );
  });
}

/**
 * Waits for the first research card, already expanded, to offer to open its
 * report, which it does once the report shows as finished.
 *
 * @param {MozBrowser} browser
 */
function waitForOpenReportButton(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const item = content.document
      .querySelector("ai-tasks")
      .shadowRoot.querySelector("research-display")
      .shadowRoot.querySelector("research-report-item");
    await ContentTaskUtils.waitForMutationCondition(
      item.shadowRoot,
      { childList: true, subtree: true },
      () =>
        item.shadowRoot.querySelector(
          'moz-button[data-l10n-id="smartwindow-research-item-open-report"]'
        )
    );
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

      it("offers the actions that fit each report", async () => {
        const browser = await openTasksPage();
        const [running, ready] = (await readResearchGroup(browser)).cards;

        Assert.deepEqual(
          running.buttons,
          ["smartwindow-research-item-stop-and-delete"],
          "A running report can only be stopped and deleted"
        );
        Assert.deepEqual(
          ready.buttons,
          [
            "smartwindow-research-item-open-report",
            "smartwindow-research-item-delete",
          ],
          "A finished report can be opened or deleted"
        );
      });

      for (const { name, index, buttonL10nId } of [
        {
          name: "stops and deletes a running report",
          index: 0,
          buttonL10nId: "smartwindow-research-item-stop-and-delete",
        },
        {
          name: "deletes a finished report",
          index: 1,
          buttonL10nId: "smartwindow-research-item-delete",
        },
      ]) {
        it(name, async () => {
          const deleteReport = sandbox
            .stub(ResearchAgent, "deleteReport")
            .resolves(true);
          const browser = await openTasksPage();
          const { cards } = await readResearchGroup(browser);
          const remaining = cards
            .filter((_card, i) => i !== index)
            .map(card => card.title);

          await SpecialPowers.spawn(
            browser,
            [index, buttonL10nId],
            (cardIndex, l10nId) => {
              content.document
                .querySelector("ai-tasks")
                .shadowRoot.querySelector("research-display")
                .shadowRoot.querySelectorAll("research-report-item")
                [
                  cardIndex
                ].shadowRoot.querySelector(`moz-button[data-l10n-id="${l10nId}"]`)
                .click();
            }
          );

          await waitForResearchCards(browser, remaining);
          Assert.ok(
            deleteReport.calledOnceWith(
              [RUNNING_REPORT, READY_REPORT][index].reportId
            ),
            "The report is deleted through the ResearchAgent"
          );
        });
      }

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

    describe("and reports in every status", () => {
      const STATUSES = ["creating", "running", "ready", "failed", "stopped"];
      useReports(
        STATUSES.map((status, i) => ({
          ...RUNNING_REPORT,
          id: `report-${status}`,
          reportId: `report-${status}`,
          shortTitle: `Report ${i + 1}`,
          status,
        }))
      );

      it("shows each report's status, collapsed and expanded", async () => {
        const browser = await openTasksPage();
        const statuses = await SpecialPowers.spawn(browser, [], async () => {
          const tasks = content.document.querySelector("ai-tasks");
          const display = await ContentTaskUtils.waitForCondition(
            () =>
              tasks.shadowRoot
                ?.querySelector("research-display")
                ?.shadowRoot?.querySelector("ai-tasks-group") &&
              tasks.shadowRoot.querySelector("research-display"),
            "Waiting for the research group"
          );
          const items = Array.from(
            display.shadowRoot.querySelectorAll("research-report-item")
          );
          const read = () =>
            items.map(
              item =>
                item.shadowRoot
                  .querySelector(".status")
                  ?.getAttribute("data-l10n-id") ?? null
            );
          await Promise.all(items.map(item => item.updateComplete));
          const collapsed = read();
          for (const item of items) {
            item.shadowRoot.querySelector(".chev").click();
          }
          await Promise.all(items.map(item => item.updateComplete));
          const buttons = items.map(item =>
            Array.from(
              item.shadowRoot.querySelectorAll(".actions moz-button"),
              button => button.getAttribute("data-l10n-id")
            )
          );
          return { collapsed, expanded: read(), buttons };
        });

        const expected = [
          "smartwindow-research-item-status-running",
          "smartwindow-research-item-status-running",
          "smartwindow-research-item-status-ready",
          "smartwindow-research-item-status-failed",
          "smartwindow-research-item-status-stopped",
        ];
        Assert.deepEqual(
          statuses.collapsed,
          expected,
          "Each collapsed card shows its status, with a report being set up shown as running"
        );
        Assert.deepEqual(
          statuses.expanded,
          expected,
          "The status stays under the title once the card is expanded"
        );
        const stopAndDelete = ["smartwindow-research-item-stop-and-delete"];
        const deleteOnly = ["smartwindow-research-item-delete"];
        Assert.deepEqual(
          statuses.buttons,
          [stopAndDelete, stopAndDelete, deleteOnly, deleteOnly, deleteOnly],
          "Running reports can be stopped and deleted; others without a report can only be deleted"
        );
      });
    });

    describe("while the page is open", () => {
      const FINISHED_REPORT = {
        ...RUNNING_REPORT,
        status: "ready",
        finishedAt: 4000,
        slug: "jr-pass-kyoto",
      };
      let reports;
      let researchListener;

      beforeEach(() => {
        reports = [RUNNING_REPORT];
        researchListener = null;
        sandbox.stub(ResearchAgent, "listReports").callsFake(() => reports);
        sandbox
          .stub(ResearchAgent, "getReport")
          .callsFake(id => reports.find(r => r.reportId === id) ?? null);
        sandbox.stub(ResearchAgent, "on").callsFake((_event, listener) => {
          researchListener = listener;
        });
        sandbox.stub(ResearchAgent, "off");
      });

      /**
       * Changes what ResearchAgent lists and tells the page about it.
       *
       * @param {Array<object>} newReports
       */
      function updateReports(newReports) {
        reports = newReports;
        researchListener("research:update", newReports[0] ?? {});
      }

      it("updates a report when it finishes", async () => {
        const browser = await openTasksPage();
        const [running] = (await readResearchGroup(browser)).cards;
        Assert.deepEqual(
          running.buttons,
          ["smartwindow-research-item-stop-and-delete"],
          "The running report can't be opened yet"
        );
        Assert.ok(researchListener, "The page listens for research updates");

        updateReports([FINISHED_REPORT]);

        await waitForOpenReportButton(browser);
      });

      it("adds a new report and removes a deleted one", async () => {
        const browser = await openTasksPage();
        await readResearchGroup(browser);

        updateReports([READY_REPORT, RUNNING_REPORT]);
        await waitForResearchCards(browser, [
          READY_REPORT.shortTitle,
          RUNNING_REPORT.shortTitle,
        ]);

        updateReports([]);
        Assert.ok(
          !(await hasResearchGroup(browser, 0)),
          "The Research group goes away once its last report is deleted"
        );
      });

      it("reloads once for a burst of updates", async () => {
        const browser = await openTasksPage();
        await readResearchGroup(browser);
        const callsBefore = ResearchAgent.listReports.callCount;

        reports = [FINISHED_REPORT];
        for (let i = 0; i < 5; i++) {
          researchListener("research:update", FINISHED_REPORT);
        }
        await waitForOpenReportButton(browser);

        Assert.equal(
          ResearchAgent.listReports.callCount,
          callsBefore + 1,
          "Several updates in a row reload the reports once"
        );
      });

      it("runs a reload asked for during another one after it", async () => {
        const browser = await openTasksPage();
        await readResearchGroup(browser);
        const callsBefore = ResearchAgent.listReports.callCount;

        reports = [FINISHED_REPORT];
        await SpecialPowers.spawn(browser, [], async () => {
          const tasks =
            content.document.querySelector("ai-tasks").wrappedJSObject;
          await Promise.all([
            tasks.loadResearchReports(),
            tasks.loadResearchReports(),
            tasks.loadResearchReports(),
          ]);
        });

        Assert.equal(
          ResearchAgent.listReports.callCount,
          callsBefore + 2,
          "Reloads asked for during one run once more after it, not alongside it"
        );
      });

      it("reloads when the page is shown again", async () => {
        const browser = await openTasksPage();
        await readResearchGroup(browser);

        reports = [READY_REPORT, RUNNING_REPORT];
        await SpecialPowers.spawn(browser, [], () => {
          content.document.dispatchEvent(new content.Event("visibilitychange"));
        });

        await waitForResearchCards(browser, [
          READY_REPORT.shortTitle,
          RUNNING_REPORT.shortTitle,
        ]);
      });

      it("waits until a background page is shown to reload", async () => {
        const browser = await openTasksPage();
        await readResearchGroup(browser);
        const tasksTab = gBrowser.getTabForBrowser(browser);
        await useTabs().open("about:blank");
        await SpecialPowers.spawn(browser, [], () =>
          ContentTaskUtils.waitForCondition(
            () => content.document.visibilityState === "hidden",
            "Waiting for the Tasks page to be hidden"
          )
        );
        const callsBefore = ResearchAgent.listReports.callCount;
        const updateReachedPage = BrowserTestUtils.waitForContentEvent(
          browser,
          "SmartWindowTasks:ResearchChanged",
          true,
          null,
          true
        );

        updateReports([FINISHED_REPORT]);
        await updateReachedPage;
        Assert.equal(
          ResearchAgent.listReports.callCount,
          callsBefore,
          "A background page doesn't reload when a report changes"
        );

        await BrowserTestUtils.switchTab(gBrowser, tasksTab);
        await waitForOpenReportButton(browser);
        Assert.equal(
          ResearchAgent.listReports.callCount,
          callsBefore + 1,
          "The page reloads once it's shown again"
        );
      });

      it("stops listening when the page closes", async () => {
        const browser = await openTasksPage();
        await readResearchGroup(browser);
        const listener = researchListener;

        BrowserTestUtils.removeTab(gBrowser.getTabForBrowser(browser));

        await TestUtils.waitForCondition(
          () => ResearchAgent.off.calledWith("research:update", listener),
          "Waiting for the page to stop listening"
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

    it("doesn't listen for research updates", async () => {
      const on = sandbox.spy(ResearchAgent, "on");
      const browser = await openTasksPage();
      await hasResearchGroup(browser, 1);

      Assert.ok(on.notCalled, "The page doesn't listen for research updates");
    });
  });
});
