/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const SUPPORTED_REGIONS_PREF = "browser.smartwindow.agent.supportedRegions";
const TEST_REGION = "US";
const TEST_MARKETS = JSON.stringify([[TEST_REGION, ["en-*"]]]);
const TASKS_URL = "about:smartwindowtasks";
const OPEN_URL =
  "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartbar/test_context_url_page.html";

describe("Monitor creation on the Tasks page", () => {
  // Pin the home region so the region gate is deterministic. Individual tests
  // control support via the SUPPORTED_REGIONS_PREF pref.
  useHomeRegion(TEST_REGION);

  let tab;
  let pageTab;

  const removeTabs = () => {
    const tabs = [tab, pageTab];
    tab = null;
    pageTab = null;
    for (const opened of tabs) {
      if (opened) {
        BrowserTestUtils.removeTab(opened, { skipSessionStore: true });
      }
    }
  };

  afterEach(removeTabs);

  describe("in a supported region", () => {
    pushPrefsForEachTest([[SUPPORTED_REGIONS_PREF, TEST_MARKETS]], removeTabs);

    it("loads with an Add Monitor button", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

      // Wait for page to load
      await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
        if (content.document.readyState !== "complete") {
          await ContentTaskUtils.waitForEvent(content, "load");
        }

        // Wait for custom element to be defined
        await content.customElements.whenDefined("ai-tasks");

        const aiTasks = content.document.querySelector("ai-tasks");
        Assert.ok(aiTasks, "ai-tasks element exists");

        // Check that shadow root exists
        Assert.ok(aiTasks.shadowRoot, "ai-tasks has shadow root");

        // Check that the add button exists
        const addButton = aiTasks.shadowRoot.querySelector(".add-task-button");
        Assert.ok(addButton, "Add Monitor button exists");
      });
    });

    it("opens the create dialog from the Add Monitor button and closes it on cancel", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

      await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
        // Wait for page to load
        if (content.document.readyState !== "complete") {
          await ContentTaskUtils.waitForEvent(content, "load");
        }

        // Wait for custom element to be defined
        await content.customElements.whenDefined("ai-tasks");

        const aiTasks = content.document.querySelector("ai-tasks");
        const addButton = aiTasks.shadowRoot.querySelector(".add-task-button");
        const dialog = aiTasks.shadowRoot.querySelector("dialog");

        // Click the add button
        addButton.click();

        // The card renders into the dialog once it is open
        await ContentTaskUtils.waitForMutationCondition(
          dialog,
          { childList: true },
          () => dialog.querySelector("agent-monitor-item")
        );

        // Check that dialog is now open
        Assert.ok(dialog, "Dialog element exists");
        Assert.ok(dialog.open, "Dialog is open");

        // The form is an agent-monitor-item create card
        const card = dialog.querySelector("agent-monitor-item");
        Assert.ok(card, "Create card exists");
        Assert.equal(
          card.getAttribute("mode"),
          "create",
          "Card is in create mode"
        );
        await (card.wrappedJSObject || card).updateComplete;
        const cardShadow = card.shadowRoot;

        // Check card title exists and is localized (avoid asserting on copy)
        const title = cardShadow.querySelector(".monitor-card-state-title");
        Assert.ok(title, "Dialog title element exists");
        Assert.ok(
          title.hasAttribute("data-l10n-id"),
          "Dialog title is localized"
        );

        // Check that form elements exist
        const nameInput = cardShadow.querySelector("moz-input-text");
        const alertTextarea = cardShadow.querySelector("moz-textarea");
        const pageInput = cardShadow.querySelector("moz-input-url");
        const cancelButton = cardShadow.querySelector("#cancel-create-button");
        const startButton = cardShadow.querySelector(
          'moz-button[data-l10n-id="smartwindow-tasks-form-create-button"]'
        );

        Assert.ok(nameInput, "Name input exists");
        Assert.ok(alertTextarea, "Alert textarea exists");
        Assert.ok(pageInput, "Page URL input exists");
        Assert.ok(cancelButton, "Cancel button exists");
        Assert.ok(startButton, "Create alert button exists");

        // Validation runs on submit so it can surface per-field errors.
        Assert.ok(
          !startButton.hasAttribute("disabled"),
          "Start button is enabled"
        );

        // Close the dialog
        cancelButton.click();

        // Wait for dialog to close
        await ContentTaskUtils.waitForMutationCondition(
          dialog,
          { attributes: true, attributeFilter: ["open"] },
          () => !dialog.open
        );
        Assert.ok(!dialog.open, "Dialog closed after cancel");
      });
    });

    it("flags every missing field on submit and clears each once it is filled", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

      await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
        // Wait for page to load
        if (content.document.readyState !== "complete") {
          await ContentTaskUtils.waitForEvent(content, "load");
        }

        // Wait for custom element to be defined
        await content.customElements.whenDefined("ai-tasks");

        const aiTasks = content.document.querySelector("ai-tasks");
        const addButton = aiTasks.shadowRoot.querySelector(".add-task-button");
        const dialog = aiTasks.shadowRoot.querySelector("dialog");

        // Open the dialog
        addButton.click();
        await ContentTaskUtils.waitForMutationCondition(
          dialog,
          { childList: true },
          () => dialog.querySelector("agent-monitor-item")
        );

        const card = dialog.querySelector("agent-monitor-item");
        const cardJS = card.wrappedJSObject || card;
        await cardJS.updateComplete;
        const cardShadow = card.shadowRoot;

        // The card is content, so its Lit properties are only reachable through
        // the waived wrapper.
        const setInputValue = (element, value) => {
          const elementJS = element.wrappedJSObject || element;
          elementJS.value = value;
          element.dispatchEvent(new content.Event("input", { bubbles: true }));
        };

        const nameInput = cardShadow.querySelector("moz-input-text");
        const alertTextarea = cardShadow.querySelector("moz-textarea");
        const pageInput = cardShadow.querySelector("moz-input-url");
        const addPageButton = cardShadow.querySelector(".add-page-btn");
        const startButton = cardShadow.querySelector(
          'moz-button[data-l10n-id="smartwindow-tasks-form-create-button"]'
        );

        const errorIds = () =>
          [...cardShadow.querySelectorAll(".error-message")]
            .map(el => el.getAttribute("data-l10n-id"))
            .sort();

        // Submitting an empty form reveals every missing field error.
        Assert.ok(
          !startButton.hasAttribute("disabled"),
          "Start button is enabled"
        );

        startButton.click();
        await cardJS.updateComplete;

        Assert.deepEqual(
          errorIds(),
          [
            "smartwindow-tasks-form-error-condition-required",
            "smartwindow-tasks-form-error-name-required",
            "smartwindow-tasks-form-error-no-pages",
          ],
          "Submitting empty surfaces name, condition and pages errors"
        );
        Assert.ok(dialog.open, "Dialog stays open while the form is invalid");

        // Filling each field clears its own error.
        setInputValue(nameInput, "Test Monitor");
        await cardJS.updateComplete;
        Assert.ok(
          !cardShadow.querySelector(
            "[data-l10n-id='smartwindow-tasks-form-error-name-required']"
          ),
          "Name error clears once a name is entered"
        );

        setInputValue(alertTextarea, "Watch for price changes");
        await cardJS.updateComplete;
        Assert.ok(
          !cardShadow.querySelector(
            "[data-l10n-id='smartwindow-tasks-form-error-condition-required']"
          ),
          "Condition error clears once a description is entered"
        );

        // A page no test visits, so it has no title and keeps the hostname
        setInputValue(pageInput, "https://example.com/never-visited");
        await cardJS.updateComplete;
        addPageButton.click();

        await ContentTaskUtils.waitForMutationCondition(
          cardShadow,
          { childList: true, subtree: true },
          () => {
            const pills = cardShadow.querySelectorAll(
              ".page-pills-row smartwindow-chip"
            );
            return pills && Boolean(pills.length);
          }
        );

        // Check that URL pill exists
        const pagePill = cardShadow.querySelector(
          ".page-pills-row smartwindow-chip"
        );
        Assert.ok(pagePill, "URL pill should exist");

        // Check that the pill contains the expected URL text
        Assert.ok(
          pagePill.getAttribute("label").includes("example.com"),
          "URL pill should display the domain"
        );

        Assert.ok(
          !cardShadow.querySelector(".error-message"),
          "All errors are cleared once the form is complete"
        );

        // Now start button should be enabled
        await ContentTaskUtils.waitForMutationCondition(
          startButton,
          { attributes: true, attributeFilter: ["disabled"] },
          () => !startButton.hasAttribute("disabled")
        );

        // Close dialog
        cardShadow.querySelector("#cancel-create-button").click();
        await ContentTaskUtils.waitForMutationCondition(
          dialog,
          { attributes: true, attributeFilter: ["open"] },
          () => !dialog.open
        );
      });
    });

    describe("with an empty monitor store", () => {
      // Reset MonitorAgent state to ensure clean test environment
      beforeEach(async () => {
        await MonitorAgent._resetForTesting();
      });

      afterEach(async () => {
        removeTabs();
        await MonitorAgent._resetForTesting();
      });

      it("creates and saves a monitor from the filled-in dialog", async () => {
        // MonitorAgent will auto-initialize on first use
        const initialMonitors = await MonitorAgent.listMonitors();
        const initialCount = initialMonitors.length;

        tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

        await SpecialPowers.spawn(
          tab.linkedBrowser,
          [initialCount],
          async count => {
            // Wait for page to load
            if (content.document.readyState !== "complete") {
              await ContentTaskUtils.waitForEvent(content, "load");
            }

            // Wait for custom element to be defined
            await content.customElements.whenDefined("ai-tasks");

            const aiTasks = content.document.querySelector("ai-tasks");
            const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;
            const addMonitorButton =
              aiTasks.shadowRoot.querySelector(".add-task-button");

            addMonitorButton.click();

            await ContentTaskUtils.waitForMutationCondition(
              aiTasks.shadowRoot,
              {
                attributes: true,
                attributeFilter: ["open"],
                childList: true,
                subtree: true,
              },
              () => aiTasks.shadowRoot?.querySelector("dialog[open]")
            );

            const dialog = aiTasks.shadowRoot.querySelector("dialog");
            const card = dialog.querySelector("agent-monitor-item");
            const cardJS = card.wrappedJSObject || card;
            await cardJS.updateComplete;
            const cardShadow = card.shadowRoot;

            // The card is content, so its Lit properties are only reachable through
            // the waived wrapper.
            const setInputValue = (element, value) => {
              const elementJS = element.wrappedJSObject || element;
              elementJS.value = value;
              element.dispatchEvent(
                new content.Event("input", { bubbles: true })
              );
            };

            const nameInput = cardShadow.querySelector("moz-input-text");
            const alertTextarea = cardShadow.querySelector("moz-textarea");
            const pageInput = cardShadow.querySelector("moz-input-url");
            const startButton = cardShadow.querySelector(
              'moz-button[data-l10n-id="smartwindow-tasks-form-create-button"]'
            );

            // Fill in the form
            setInputValue(nameInput, "Product Monitor");
            setInputValue(alertTextarea, "Test monitor for price changes");
            setInputValue(pageInput, "https://example.com/product");

            // Press Enter to add the URL to the watched pages
            pageInput.dispatchEvent(
              new content.KeyboardEvent("keydown", {
                key: "Enter",
                bubbles: true,
              })
            );

            // Wait for URL pill to appear
            await ContentTaskUtils.waitForMutationCondition(
              cardShadow,
              { childList: true, subtree: true },
              () => {
                const pills = cardShadow.querySelectorAll(
                  ".page-pills-row smartwindow-chip"
                );
                return pills && Boolean(pills.length);
              }
            );

            await ContentTaskUtils.waitForMutationCondition(
              startButton,
              { attributeFilter: ["disabled"] },
              () => !startButton.disabled
            );

            startButton.click();

            await ContentTaskUtils.waitForMutationCondition(
              aiTasks.shadowRoot,
              {
                attributes: true,
                attributeFilter: ["open"],
                childList: true,
                subtree: true,
              },
              () => !aiTasks.shadowRoot.querySelector("dialog[open]")
            );

            const display =
              aiTasks.shadowRoot.querySelector("monitors-display");
            await display.wrappedJSObject.updateComplete;
            await ContentTaskUtils.waitForMutationCondition(
              display.shadowRoot,
              { childList: true, attributes: true, subtree: true },
              () => aiTasksJS.monitors.length > count
            );

            Assert.equal(
              aiTasksJS.monitors.length,
              count + 1,
              "One new monitor was created"
            );

            const newMonitor =
              aiTasksJS.monitors[aiTasksJS.monitors.length - 1];
            Assert.equal(
              newMonitor.monitorPrompt,
              "Test monitor for price changes",
              "Monitor has correct prompt"
            );
            Assert.ok(
              newMonitor.watchUrls.includes("https://example.com/product"),
              "Monitor has correct URL"
            );
            Assert.equal(
              newMonitor.schedule.type,
              "daily",
              "Monitor has correct schedule type"
            );
          }
        );

        const finalMonitors = await MonitorAgent.listMonitors();
        Assert.equal(
          finalMonitors.length,
          initialCount + 1,
          "Monitor was saved to database"
        );
      });
    });

    it("shows the Add Monitor button and the monitors list", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

      await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
        if (content.document.readyState !== "complete") {
          await ContentTaskUtils.waitForEvent(content, "load");
        }

        await content.customElements.whenDefined("ai-tasks");

        const aiTasks = content.document.querySelector("ai-tasks");
        const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;

        // The actor freezes _constants once it responds, while the defaults are a
        // plain copy. Wait for that so we assert on the resolved region value
        // rather than the default constant.
        if (!Object.isFrozen(aiTasksJS._constants)) {
          await ContentTaskUtils.waitForEvent(
            aiTasks,
            "SmartWindowTasks:RequestConstants:Response",
            false,
            event => event.detail.success,
            true
          );
        }
        Assert.ok(
          Object.isFrozen(aiTasksJS._constants),
          "Constants are resolved from the actor"
        );

        Assert.ok(
          aiTasksJS._constants.isMonitorRegionSupported,
          "Region support should resolve to true"
        );
        await aiTasksJS.updateComplete;

        const addButton = aiTasks.shadowRoot.querySelector(".add-task-button");
        Assert.ok(addButton, "Add Monitor button exists");
        Assert.ok(
          !addButton.hasAttribute("disabled"),
          "Add Monitor button is enabled in a supported region"
        );
        Assert.ok(
          aiTasks.shadowRoot.querySelector("monitors-display"),
          "Monitors list is shown in a supported region"
        );
        Assert.ok(
          !aiTasks.shadowRoot.querySelector(".unavailable-wrapper"),
          "Unavailable message is hidden in a supported region"
        );
      });
    });

    it("labels an added page that is open with its tab title", async () => {
      pageTab = await BrowserTestUtils.openNewForegroundTab(gBrowser, OPEN_URL);
      const openTitle = pageTab.linkedBrowser.contentTitle;
      Assert.ok(openTitle, "The open test page has a title");
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

      await SpecialPowers.spawn(
        tab.linkedBrowser,
        [OPEN_URL, openTitle],
        async (url, title) => {
          await content.customElements.whenDefined("ai-tasks");
          const aiTasks = content.document.querySelector("ai-tasks");
          aiTasks.shadowRoot.querySelector(".add-task-button").click();

          await ContentTaskUtils.waitForMutationCondition(
            aiTasks.shadowRoot,
            {
              attributes: true,
              attributeFilter: ["open"],
              childList: true,
              subtree: true,
            },
            () =>
              aiTasks.shadowRoot?.querySelector(
                "dialog[open] agent-monitor-item"
              )
          );
          const card = aiTasks.shadowRoot.querySelector(
            "dialog[open] agent-monitor-item"
          );
          const cardJS = card.wrappedJSObject || card;
          await cardJS.updateComplete;

          cardJS.pendingUrl = url;
          await cardJS.updateComplete;
          card.shadowRoot.querySelector(".add-page-btn").click();

          const chip = () =>
            card.shadowRoot.querySelector(".page-pills-row smartwindow-chip");
          await ContentTaskUtils.waitForMutationCondition(
            card.shadowRoot,
            {
              attributes: true,
              attributeFilter: ["label"],
              childList: true,
              subtree: true,
            },
            () => chip()?.getAttribute("label") === title
          );
          Assert.equal(
            chip().getAttribute("label"),
            title,
            "An added page that is open is labelled with its tab title"
          );
        }
      );
    });

    describe("with the model mocked", () => {
      const mock = useMockEngine();

      it("has no Write it for me button in the create dialog", async () => {
        const WATCH_URL = "https://example.com/product";

        tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

        await SpecialPowers.spawn(tab.linkedBrowser, [WATCH_URL], async url => {
          await content.customElements.whenDefined("ai-tasks");
          const aiTasks = content.document.querySelector("ai-tasks");
          aiTasks.shadowRoot.querySelector(".add-task-button").click();

          await ContentTaskUtils.waitForMutationCondition(
            aiTasks.shadowRoot,
            {
              attributes: true,
              attributeFilter: ["open"],
              childList: true,
              subtree: true,
            },
            () =>
              aiTasks.shadowRoot?.querySelector(
                "dialog[open] agent-monitor-item"
              )
          );
          const card = aiTasks.shadowRoot.querySelector(
            "dialog[open] agent-monitor-item"
          );
          await card.updateComplete;
          const field = selector => card.shadowRoot.querySelector(selector);

          Assert.ok(
            !field(".suggest-button, .suggest-status"),
            "The blank form has no Write it for me button"
          );
          Assert.ok(
            field(".create-header .monitor-card-state-title"),
            "but keeps its title"
          );

          card.wrappedJSObject.pendingUrl = url;
          await card.updateComplete;
          field(".add-page-btn").click();
          await card.updateComplete;
          Assert.deepEqual(
            Array.from(card.wrappedJSObject.pageUrls),
            [url],
            "A page was added to the form"
          );
          Assert.ok(
            !field(".suggest-button, .suggest-status"),
            "With a page in the form there is still no button"
          );

          // The card's actor is on this page for page titles. Asked for a
          // suggestion by hand, it answers with nothing.
          const answered = ContentTaskUtils.waitForEvent(
            card,
            "agent-monitor-item:suggestion",
            false,
            null,
            true
          );
          card.dispatchEvent(
            new content.CustomEvent("agent-monitor-item:request-suggestion", {
              bubbles: true,
              composed: true,
              detail: Cu.cloneInto({ requestId: 7, watchUrls: [url] }, content),
            })
          );
          const { requestId, title, condition } = (await answered).detail;
          Assert.deepEqual(
            { requestId, title, condition },
            { requestId: 7, title: "", condition: "" },
            "The request is answered with no suggestion"
          );
          Assert.equal(
            field(".monitor-name-input").wrappedJSObject.value,
            "",
            "and the form is left alone"
          );
        });

        Assert.equal(
          mock.engine.engines.size,
          0,
          "The Tasks page never gets as far as the model"
        );
      });
    });
  });

  describe("in an unsupported region", () => {
    pushPrefsForEachTest([[SUPPORTED_REGIONS_PREF, ""]], removeTabs);

    it("shows the unavailable message instead of the Add Monitor button and the monitors list", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

      await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
        if (content.document.readyState !== "complete") {
          await ContentTaskUtils.waitForEvent(content, "load");
        }

        await content.customElements.whenDefined("ai-tasks");

        const aiTasks = content.document.querySelector("ai-tasks");
        const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;

        // The actor freezes _constants once it responds, while the defaults are a
        // plain copy. Wait for that so we assert on the resolved region value
        // rather than the default constant.
        if (!Object.isFrozen(aiTasksJS._constants)) {
          await ContentTaskUtils.waitForEvent(
            aiTasks,
            "SmartWindowTasks:RequestConstants:Response",
            false,
            event => event.detail.success,
            true
          );
        }
        Assert.ok(
          Object.isFrozen(aiTasksJS._constants),
          "Constants are resolved from the actor"
        );

        Assert.ok(
          !aiTasksJS._constants.isMonitorRegionSupported,
          "Region support should resolve to false"
        );
        await aiTasksJS.updateComplete;

        Assert.ok(
          aiTasks.shadowRoot.querySelector(".unavailable-wrapper"),
          "Unavailable message is shown in an unsupported region"
        );
        Assert.ok(
          !aiTasks.shadowRoot.querySelector(".add-task-button"),
          "Add Monitor button is hidden in an unsupported region"
        );
        Assert.ok(
          !aiTasks.shadowRoot.querySelector("monitors-display"),
          "Monitors list is hidden in an unsupported region"
        );
      });
    });
  });

  describe("with a secondary supported region as home", () => {
    useHomeRegion("CA");

    pushPrefsForEachTest(
      [
        [
          SUPPORTED_REGIONS_PREF,
          JSON.stringify([
            ["US", ["en-*"]],
            ["CA", ["en-*"]],
          ]),
        ],
      ],
      removeTabs
    );

    it("shows the Add Monitor button", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);

      await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
        if (content.document.readyState !== "complete") {
          await ContentTaskUtils.waitForEvent(content, "load");
        }

        await content.customElements.whenDefined("ai-tasks");

        const aiTasks = content.document.querySelector("ai-tasks");
        const aiTasksJS = aiTasks.wrappedJSObject || aiTasks;

        if (!Object.isFrozen(aiTasksJS._constants)) {
          await ContentTaskUtils.waitForEvent(
            aiTasks,
            "SmartWindowTasks:RequestConstants:Response",
            false,
            event => event.detail.success,
            true
          );
        }
        Assert.ok(
          Object.isFrozen(aiTasksJS._constants),
          "Constants are resolved from the actor"
        );

        Assert.ok(
          aiTasksJS._constants.isMonitorRegionSupported,
          "A home region of CA covered by the markets resolves to supported"
        );
        await aiTasksJS.updateComplete;

        Assert.ok(
          aiTasks.shadowRoot.querySelector(".add-task-button"),
          "Add Monitor button is shown for the CA region"
        );
      });
    });
  });

  describe("when a card asks for page titles", () => {
    let openTitle;

    beforeEach(async () => {
      pageTab = await BrowserTestUtils.openNewForegroundTab(gBrowser, OPEN_URL);
      openTitle = pageTab.linkedBrowser.contentTitle;
      tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TASKS_URL);
    });

    it("looks up only pages that can be watched", async () => {
      const titles = await requestTitles(tab.linkedBrowser, [
        "javascript:void(0)",
        "about:robots",
        OPEN_URL,
      ]);

      Assert.deepEqual(
        titles,
        { [OPEN_URL]: openTitle },
        "Pages that can't be watched are dropped and the open page resolves"
      );
    });

    it("looks up no more pages than one monitor holds", async () => {
      const unvisited = [1, 2, 3, 4, 5].map(
        n => `https://example.org/unvisited-${n}`
      );

      const titles = await requestTitles(tab.linkedBrowser, [
        ...unvisited,
        OPEN_URL,
      ]);

      Assert.deepEqual(
        titles,
        {},
        "Only as many pages as one monitor holds are looked up"
      );
    });
  });
});

/**
 * Pushes prefs before each test of the current suite and pops them after it.
 *
 * @param {Array<Array>} prefs - The prefs to set, as for SpecialPowers.pushPrefEnv
 * @param {Function} removeTabs - Closes the test's tabs before the prefs are popped
 */
function pushPrefsForEachTest(prefs, removeTabs) {
  let pushed = false;

  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv({ set: prefs });
    pushed = true;
  });

  afterEach(async () => {
    removeTabs();
    if (pushed) {
      pushed = false;
      await SpecialPowers.popPrefEnv();
    }
  });
}

/**
 * Asks the Tasks page for the titles of pages, as a card does.
 *
 * @param {MozBrowser} browser - The Tasks page's browser
 * @param {string[]} urls - The pages to look up
 * @returns {Promise<object>} The titles found, by URL
 */
function requestTitles(browser, urls) {
  return SpecialPowers.spawn(browser, [urls], async pageUrls => {
    const requester = content.document.createElement("div");
    content.document.body.append(requester);
    const answered = ContentTaskUtils.waitForEvent(
      requester,
      "agent-monitor-item:titles-resolved",
      false,
      null,
      true
    );
    requester.dispatchEvent(
      new content.CustomEvent("agent-monitor-item:resolve-titles", {
        bubbles: true,
        composed: true,
        detail: Cu.cloneInto({ urls: pageUrls }, content),
      })
    );
    const { detail } = await answered;
    requester.remove();
    return detail.titles;
  });
}
