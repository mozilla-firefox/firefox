/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("the Smart Window tasks page", () => {
  describe("with Smart Window enabled", () => {
    let pushedEnabledPref = false;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.enabled", true]],
      });
      pushedEnabledPref = true;
    });

    afterEach(async () => {
      if (pushedEnabledPref) {
        await SpecialPowers.popPrefEnv();
        pushedEnabledPref = false;
      }
    });

    describe("open in a tab", () => {
      let tab;

      beforeEach(async () => {
        tab = await BrowserTestUtils.openNewForegroundTab(
          gBrowser,
          "about:smartwindowtasks"
        );
      });

      afterEach(() => {
        if (tab) {
          BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
          tab = null;
        }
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
            "ai-tasks-alert-history-error-interrupted"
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

        const openedTab = await newTabPromise;

        Assert.equal(
          openedTab.linkedBrowser.currentURI.spec,
          WATCH_URL,
          "The watched page opens in a new tab"
        );

        BrowserTestUtils.removeTab(openedTab, { skipSessionStore: true });
      });
    });

    describe("when AI Controls block Smart Window", () => {
      let pushedBlockedPref = false;

      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["browser.ai.control.smartWindow", "blocked"]],
        });
        pushedBlockedPref = true;
      });

      afterEach(async () => {
        if (pushedBlockedPref) {
          await SpecialPowers.popPrefEnv();
          pushedBlockedPref = false;
        }
      });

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

              await ContentTaskUtils.waitForCondition(
                () => aiTasks.shadowRoot?.querySelector(".unavailable-wrapper"),
                "The unavailable state is shown"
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
      let pushedDefaultPref = false;

      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["browser.ai.control.smartWindow", "default"]],
        });
        pushedDefaultPref = true;
      });

      afterEach(async () => {
        if (pushedDefaultPref) {
          await SpecialPowers.popPrefEnv();
          pushedDefaultPref = false;
        }
      });

      it("should switch between the tasks page and the unavailable state", async () => {
        await BrowserTestUtils.withNewTab(
          "about:smartwindowtasks",
          async browser => {
            const waitForPage = selector =>
              SpecialPowers.spawn(browser, [selector], async sel => {
                await content.customElements.whenDefined("ai-tasks");
                const aiTasks = content.document.querySelector("ai-tasks");
                await ContentTaskUtils.waitForCondition(
                  () => aiTasks.shadowRoot?.querySelector(sel),
                  `${sel} is shown`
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
    let pushedDisabledPref = false;

    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.enabled", false]],
      });
      pushedDisabledPref = true;
    });

    afterEach(async () => {
      if (pushedDisabledPref) {
        await SpecialPowers.popPrefEnv();
        pushedDisabledPref = false;
      }
    });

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
