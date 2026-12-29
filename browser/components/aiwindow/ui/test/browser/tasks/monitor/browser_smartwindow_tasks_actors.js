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
  topic: "compare cat food",
  shortTitle: "Cat food",
  reportTitle: "Comparing Cat Food Options",
  status: "ready",
  startedAt: 1000,
  finishedAt: 2000,
  pagesRead: 4,
  slug: "comparing-cat-food-options",
  convId: "conv-1",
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
  topic: "what are rugrats?",
  shortTitle: "",
  reportTitle: "",
  status: "running",
  startedAt: 3000,
  finishedAt: null,
  pagesRead: 1,
  slug: "",
  convId: "",
  sources: [],
};

describe("the Smart Window tasks page", () => {
  describe("with Smart Window enabled", () => {
    describe("open in a tab", () => {
      let tab;

      beforeEach(async () => {
        tab = await useTabs().open("about:smartwindowtasks");
      });

      it("should register the SmartWindowTasks actor", () => {
        const actor =
          tab.linkedBrowser.browsingContext.currentWindowGlobal.getActor(
            "SmartWindowTasks"
          );

        Assert.ok(actor, "SmartWindowTasks actor should be registered");
      });

      it("should localize the interrupted check error", async () => {
        await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
          const message = await content.document.l10n.formatValue(
            "smartwindow-tasks-history-error-interrupted"
          );

          Assert.ok(message, "The interrupted check error should be localized");
          Assert.ok(
            !message.includes("{"),
            "The interrupted check error should have no unresolved references"
          );
        });
      });

      it("should get the constants from the parent process", async () => {
        await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
          // Wait for page to load
          if (content.document.readyState !== "complete") {
            await ContentTaskUtils.waitForEvent(content, "load");
          }

          // Wait for custom element to be defined
          await content.customElements.whenDefined("ai-tasks");

          const aiTasks = content.document.querySelector("ai-tasks");
          Assert.ok(aiTasks, "AI Tasks component exists");

          const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;

          // Wait for initialization to complete
          await ContentTaskUtils.waitForCondition(
            () => aiTasksJS.monitors !== undefined,
            "AI Tasks should initialize and load monitors"
          );

          // Test that constants were loaded from the parent process
          const actor = content.windowGlobalChild.getActor("SmartWindowTasks");
          const result = await actor.sendQuery(
            "SmartWindowTasks:GetConstants",
            {}
          );

          Assert.ok(result.success, "Should get constants from parent");
          Assert.ok(result.constants, "Constants should be returned");
          Assert.ok(
            result.constants.SCHEDULE_TYPES,
            "Schedule types should be defined"
          );
          Assert.ok(
            result.constants.TOTAL_NUM_URLS_IN_MONITOR,
            "URL limit should be defined"
          );
        });
      });

      it("should list, create and delete monitors", async () => {
        await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
          // Wait for page to load
          if (content.document.readyState !== "complete") {
            await ContentTaskUtils.waitForEvent(content, "load");
          }

          // Wait for custom element to be defined
          await content.customElements.whenDefined("ai-tasks");

          const aiTasks = content.document.querySelector("ai-tasks");
          const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;

          // Wait for initialization to complete
          await ContentTaskUtils.waitForCondition(
            () => aiTasksJS.monitors !== undefined,
            "AI Tasks should initialize and load monitors"
          );

          const actor = content.windowGlobalChild.getActor("SmartWindowTasks");

          // Test listing monitors
          const listResult = await actor.sendQuery(
            "SmartWindowTasks:ListMonitors",
            {}
          );

          Assert.ok(listResult.success, "Should list monitors successfully");
          Assert.ok(
            Array.isArray(listResult.monitors),
            "Should return array of monitors"
          );

          const initialCount = listResult.monitors.length;

          // Test creating a monitor
          const createResult = await actor.sendQuery(
            "SmartWindowTasks:CreateMonitor",
            {
              prompt: "Test monitor from actor test",
              watchUrls: ["https://example.com/test"],
              pageTitle: "Actor Test Monitor",
              schedule: {
                type: "daily",
                hour: 9,
                minute: 0,
              },
              source: "test",
            }
          );

          Assert.ok(createResult.success, "Should create monitor successfully");
          Assert.ok(createResult.monitor, "Should return created monitor");

          // Verify monitor was created
          const verifyResult = await actor.sendQuery(
            "SmartWindowTasks:ListMonitors",
            {}
          );
          Assert.equal(
            verifyResult.monitors.length,
            initialCount + 1,
            "Monitor count should increase by 1"
          );

          // Find the newly created monitor
          const newMonitor = verifyResult.monitors.find(
            m => m.monitorPrompt === "Test monitor from actor test"
          );
          Assert.ok(newMonitor, "Should find the newly created monitor");
          Assert.equal(
            newMonitor.title,
            "Actor Test Monitor",
            "Monitor should have correct title"
          );

          // Clean up the created monitor to avoid affecting other tests
          // Skip confirmation dialog in tests
          const deleteResult = await actor.sendQuery(
            "SmartWindowTasks:DeleteMonitor",
            { id: newMonitor.id, skipConfirmation: true }
          );

          Assert.ok(deleteResult.success, "Should delete monitor successfully");
          Assert.ok(deleteResult.deleted, "Monitor should be deleted");
          Assert.ok(
            !deleteResult.cancelled,
            "Deletion should not be cancelled"
          );

          // Verify cleanup
          const finalResult = await actor.sendQuery(
            "SmartWindowTasks:ListMonitors",
            {}
          );
          Assert.equal(
            finalResult.monitors.length,
            initialCount,
            "Monitor count should return to initial value after cleanup"
          );
        });
      });

      it("should pause, unpause and toggle a monitor", async () => {
        await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
          // Wait for page to load
          if (content.document.readyState !== "complete") {
            await ContentTaskUtils.waitForEvent(content, "load");
          }

          // Wait for custom element to be defined
          await content.customElements.whenDefined("ai-tasks");

          const aiTasks = content.document.querySelector("ai-tasks");
          const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;

          // Wait for initialization to complete
          await ContentTaskUtils.waitForCondition(
            () => aiTasksJS.monitors !== undefined,
            "AI Tasks should initialize and load monitors"
          );

          const actor = content.windowGlobalChild.getActor("SmartWindowTasks");

          // Create a test monitor
          const createResult = await actor.sendQuery(
            "SmartWindowTasks:CreateMonitor",
            {
              prompt: "Test pause monitor",
              watchUrls: ["https://example.com/test-pause"],
              pageTitle: "Pause Test Monitor",
              schedule: {
                type: "daily",
                hour: 9,
                minute: 0,
              },
              source: "test",
            }
          );

          Assert.ok(createResult.success, "Should create monitor successfully");
          const monitorId = createResult.monitor;
          Assert.ok(monitorId, "Should return monitor ID");

          // Test pausing the monitor
          const pauseResult = await actor.sendQuery(
            "SmartWindowTasks:PauseMonitor",
            {
              id: monitorId,
              pause: true,
            }
          );

          Assert.ok(pauseResult.success, "Should pause monitor successfully");

          // Verify monitor is paused (enabled=false)
          const listAfterPause = await actor.sendQuery(
            "SmartWindowTasks:ListMonitors",
            {}
          );
          const pausedMonitor = listAfterPause.monitors.find(
            m => m.id === monitorId
          );
          Assert.ok(pausedMonitor, "Should find the monitor");
          Assert.equal(
            pausedMonitor.enabled,
            false,
            "Monitor should be disabled after pause"
          );

          // Test unpausing the monitor
          const unpauseResult = await actor.sendQuery(
            "SmartWindowTasks:PauseMonitor",
            { id: monitorId, pause: false }
          );

          Assert.ok(
            unpauseResult.success,
            "Should unpause monitor successfully"
          );

          // Verify monitor is unpaused (enabled=true)
          const listAfterUnpause = await actor.sendQuery(
            "SmartWindowTasks:ListMonitors",
            {}
          );
          const unpausedMonitor = listAfterUnpause.monitors.find(
            m => m.id === monitorId
          );
          Assert.equal(
            unpausedMonitor.enabled,
            true,
            "Monitor should be enabled after unpause"
          );

          // Test toggle behavior (when pause parameter is undefined)
          const toggleResult = await actor.sendQuery(
            "SmartWindowTasks:PauseMonitor",
            { id: monitorId }
          );

          Assert.ok(
            toggleResult.success,
            "Should toggle monitor state successfully"
          );

          // Verify monitor state is toggled (should be false now)
          const listAfterToggle = await actor.sendQuery(
            "SmartWindowTasks:ListMonitors",
            {}
          );
          const toggledMonitor = listAfterToggle.monitors.find(
            m => m.id === monitorId
          );
          Assert.equal(
            toggledMonitor.enabled,
            false,
            "Monitor should be toggled to disabled"
          );

          // Clean up the created monitor
          // Skip confirmation dialog in tests
          const deleteResult = await actor.sendQuery(
            "SmartWindowTasks:DeleteMonitor",
            { id: monitorId, skipConfirmation: true }
          );

          Assert.ok(deleteResult.success, "Should delete monitor successfully");
        });
      });

      it("should answer a request to check a monitor now", async () => {
        await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
          // Wait for page to load
          if (content.document.readyState !== "complete") {
            await ContentTaskUtils.waitForEvent(content, "load");
          }

          // Wait for custom element to be defined
          await content.customElements.whenDefined("ai-tasks");

          const aiTasks = content.document.querySelector("ai-tasks");
          const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;

          // Wait for initialization to complete
          await ContentTaskUtils.waitForCondition(
            () => aiTasksJS.monitors !== undefined,
            "AI Tasks should initialize and load monitors"
          );

          const actor = content.windowGlobalChild.getActor("SmartWindowTasks");

          // Create a test monitor
          const createResult = await actor.sendQuery(
            "SmartWindowTasks:CreateMonitor",
            {
              prompt: "Test check now functionality",
              watchUrls: ["https://example.com/test"],
              pageTitle: "Check Now Test Monitor",
              schedule: {
                type: "daily",
                hour: 9,
                minute: 0,
              },
              source: "test",
            }
          );

          Assert.ok(createResult.success, "Should create monitor successfully");
          const monitorId = createResult.monitor;
          Assert.ok(monitorId, "Should return monitor ID");

          // Test running the monitor now - simulating clicking "Check Now" button
          const runResult = await actor.sendQuery(
            "SmartWindowTasks:RunMonitor",
            {
              id: monitorId,
            }
          );

          // The actor call should return a response
          Assert.notStrictEqual(
            runResult.success,
            undefined,
            "Should get a response from RunMonitor"
          );

          // Log the result for debugging
          if (runResult.success) {
            info("Monitor check now completed successfully");
          } else if (runResult.error) {
            info(`Monitor check now returned: ${runResult.error}`);
          }

          // Clean up the created monitor
          // Skip confirmation dialog in tests
          const deleteResult = await actor.sendQuery(
            "SmartWindowTasks:DeleteMonitor",
            { id: monitorId, skipConfirmation: true }
          );

          Assert.ok(deleteResult.success, "Should delete monitor successfully");
        });
      });

      it("should open a watched page URL from a monitor card in a new tab", async () => {
        const WATCH_URL = "https://example.com/watched-page";

        const newTabPromise = BrowserTestUtils.waitForNewTab(
          gBrowser,
          WATCH_URL
        );

        await SpecialPowers.spawn(tab.linkedBrowser, [WATCH_URL], async url => {
          if (content.document.readyState !== "complete") {
            await ContentTaskUtils.waitForEvent(content, "load");
          }
          await content.customElements.whenDefined("ai-tasks");

          const aiTasks = content.document.querySelector("ai-tasks");
          aiTasks.dispatchEvent(
            new content.CustomEvent("SmartWindowTasks:RequestOpenUrl", {
              bubbles: true,
              detail: { url },
            })
          );
        });

        const openedTab = useTabs().track(await newTabPromise);

        Assert.equal(
          openedTab.linkedBrowser.currentURI.spec,
          WATCH_URL,
          "The watched page opens in a new tab"
        );
      });

      describe("with research reports", () => {
        const sandbox = useSandbox();

        beforeEach(() => {
          const reports = [RUNNING_REPORT, READY_REPORT];
          sandbox.stub(ResearchAgent, "listReports").returns(reports);
          sandbox
            .stub(ResearchAgent, "getReport")
            .callsFake(id => reports.find(r => r.reportId === id) ?? null);
        });

        /**
         * Sends a message to the parent actor from the tasks page.
         *
         * @param {string} name - Message name
         * @param {object} [data]
         * @returns {Promise<object>} The parent's reply
         */
        function queryTasksActor(name, data = {}) {
          return SpecialPowers.spawn(
            tab.linkedBrowser,
            [name, data],
            async (messageName, messageData) => {
              const actor =
                content.windowGlobalChild.getActor("SmartWindowTasks");
              return actor.sendQuery(messageName, messageData);
            }
          );
        }

        it("should list research reports with only what the page shows", async () => {
          const result = await queryTasksActor("SmartWindowTasks:ListResearch");

          Assert.ok(result.success, "Research reports are listed");
          Assert.deepEqual(
            result.reports,
            [
              {
                id: "report-running",
                title: "what are rugrats?",
                shortTitle: "what are rugrats?",
                topic: "what are rugrats?",
                status: "running",
                startedAt: 3000,
                finishedAt: null,
                sources: [],
                hasReport: false,
              },
              {
                id: "report-ready",
                title: "Comparing Cat Food Options",
                shortTitle: "Cat food",
                topic: "compare cat food",
                status: "ready",
                startedAt: 1000,
                finishedAt: 2000,
                sources: [
                  { url: "https://example.com/", fromTab: true },
                  { url: "https://example.org/a", fromTab: false },
                  { url: "https://example.net/c", fromTab: false },
                  { url: "https://example.net/d", fromTab: false },
                ],
                hasReport: true,
              },
            ],
            "Each report is listed in order with its titles, status, dates and only the pages it read"
          );
        });

        it("should open a finished report in a new tab", async () => {
          const reportUrl = AITab.buildViewerURL(READY_REPORT.slug);
          const newTabPromise = BrowserTestUtils.waitForNewTab(
            gBrowser,
            reportUrl
          );

          await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
            await content.customElements.whenDefined("ai-tasks");
            content.document.querySelector("ai-tasks").dispatchEvent(
              new content.CustomEvent(
                "SmartWindowTasks:RequestOpenResearchReport",
                {
                  bubbles: true,
                  detail: { reportId: "report-ready" },
                }
              )
            );
          });

          const openedTab = useTabs().track(await newTabPromise);
          Assert.equal(
            openedTab.linkedBrowser.currentURI.spec,
            reportUrl,
            "The report's smart page opens in a new tab"
          );
        });

        it("should refuse to open a report that isn't finished or doesn't exist", async () => {
          const tabCount = gBrowser.tabs.length;

          for (const reportId of ["report-running", "report-missing"]) {
            const result = await queryTasksActor(
              "SmartWindowTasks:OpenResearchReport",
              { reportId }
            );
            Assert.ok(!result.success, `"${reportId}" isn't opened`);
          }
          Assert.equal(gBrowser.tabs.length, tabCount, "No tab is opened");
        });

        it("should delete a report through the ResearchAgent", async () => {
          const deleteReport = sandbox
            .stub(ResearchAgent, "deleteReport")
            .callsFake(async id => id === "report-running");

          const deleted = await queryTasksActor(
            "SmartWindowTasks:DeleteResearchReport",
            { reportId: "report-running" }
          );
          Assert.ok(deleted.success, "A known report is deleted");
          Assert.equal(
            deleted.reportId,
            "report-running",
            "The reply names the report it's for"
          );
          Assert.ok(
            deleteReport.calledOnceWith("report-running"),
            "The ResearchAgent deletes the report, which also stops it"
          );

          const missing = await queryTasksActor(
            "SmartWindowTasks:DeleteResearchReport",
            { reportId: "report-missing" }
          );
          Assert.ok(!missing.success, "An unknown report isn't deleted");
          Assert.equal(
            missing.reportId,
            "report-missing",
            "A failed reply names the report too"
          );
        });

        describe("with research enabled", () => {
          usePrefs([["browser.smartwindow.research.enabled", true]]);

          it("should say research is enabled", async () => {
            const { constants } = await queryTasksActor(
              "SmartWindowTasks:GetConstants"
            );
            Assert.strictEqual(
              constants.researchEnabled,
              true,
              "The page is told research is enabled"
            );
          });
        });

        describe("with research disabled", () => {
          usePrefs([["browser.smartwindow.research.enabled", false]]);

          it("should say research is disabled", async () => {
            const { constants } = await queryTasksActor(
              "SmartWindowTasks:GetConstants"
            );
            Assert.strictEqual(
              constants.researchEnabled,
              false,
              "The page is told research is disabled"
            );
          });
        });
      });
    });

    describe("when AI Controls block Smart Window", () => {
      usePrefs([["browser.ai.control.smartWindow", "blocked"]]);

      it("should show the unavailable state and refuse to create a monitor", async () => {
        await BrowserTestUtils.withNewTab(
          "about:smartwindowtasks",
          async browser => {
            await SpecialPowers.spawn(browser, [], async () => {
              await content.customElements.whenDefined("ai-tasks");
              const aiTasks = content.document.querySelector("ai-tasks");

              const actor =
                content.windowGlobalChild.getActor("SmartWindowTasks");
              const result = await actor.sendQuery(
                "SmartWindowTasks:GetConstants"
              );

              Assert.ok(result.constants.isBlocked, "Constants report blocked");

              await ContentTaskUtils.waitForMutationCondition(
                aiTasks.shadowRoot,
                { childList: true, subtree: true },
                () => aiTasks.shadowRoot?.querySelector(".unavailable-wrapper")
              );
              Assert.ok(
                !aiTasks.shadowRoot.querySelector(".page-wrapper"),
                "The tasks page is not shown"
              );

              const createResult = await actor.sendQuery(
                "SmartWindowTasks:CreateMonitor",
                {
                  prompt: "Blocked monitor",
                  watchUrls: ["https://example.com/"],
                  schedule: { type: "daily", hour: 9, minute: 0 },
                  source: "test",
                }
              );

              Assert.ok(!createResult.success, "Creating a monitor fails");
            });
          }
        );
      });
    });

    describe("when AI Controls change while the page is open", () => {
      usePrefs([["browser.ai.control.smartWindow", "default"]]);

      it("should switch between the tasks page and the unavailable state", async () => {
        await BrowserTestUtils.withNewTab(
          "about:smartwindowtasks",
          async browser => {
            const waitForPage = selector =>
              SpecialPowers.spawn(browser, [selector], async sel => {
                await content.customElements.whenDefined("ai-tasks");
                const aiTasks = content.document.querySelector("ai-tasks");
                await ContentTaskUtils.waitForMutationCondition(
                  aiTasks.shadowRoot,
                  { childList: true, subtree: true },
                  () => aiTasks.shadowRoot?.querySelector(sel)
                );
              });

            await waitForPage(".page-wrapper");

            Services.prefs.setStringPref(
              "browser.ai.control.smartWindow",
              "blocked"
            );
            await waitForPage(".unavailable-wrapper");

            Services.prefs.setStringPref(
              "browser.ai.control.smartWindow",
              "default"
            );
            await waitForPage(".page-wrapper");
          }
        );
      });
    });
  });

  describe("with Smart Window disabled", () => {
    usePrefs([["browser.smartwindow.enabled", false]]);

    it("should not make the SmartWindowTasks actor available", async () => {
      await BrowserTestUtils.withNewTab(
        "about:smartwindowtasks",
        async browser => {
          Assert.throws(
            () =>
              browser.browsingContext.currentWindowGlobal.getActor(
                "SmartWindowTasks"
              ),
            /NotFoundError/,
            "SmartWindowTasks actor should not be available when disabled"
          );
        }
      );
    });
  });
});
