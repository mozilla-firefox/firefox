/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartFormFillTelemetry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartFormFillTelemetry.sys.mjs"
);

const { MAX_SELECTED_TABS } = ChromeUtils.importESModule(
  "chrome://browser/content/aiwindow/modules/SmartFormFillConstants.mjs"
);

const EXPECTED_FORMS = 2;
const SOURCE_TAB_URL = "https://example.net/";

describe("Smart Form Fill metadata telemetry", () => {
  describe("classification", () => {
    it("records one classification flow per form", async () => {
      await withFormPage({}, async ({ win, browser, actor }) => {
        await runRoundOnForm(browser, actor, "#email");
        await closeFormReview(win, browser);
        await runRoundOnForm(browser, actor, "#reason");

        const requests = recordedExtras("formFillClassifyRequest");
        const [contact, details] = requests;

        Assert.equal(
          requests.length,
          EXPECTED_FORMS,
          "One classification request per form"
        );
        Assert.ok(
          contact.flow_id,
          "The first form's request carries a flow id"
        );
        Assert.ok(
          details.flow_id,
          "The second form's request carries a flow id"
        );
        Assert.notEqual(
          contact.flow_id,
          details.flow_id,
          "Each form gets its own flow id"
        );
        Assert.equal(
          Number(contact.fields_total),
          2,
          "fields_total counts the email and tel fields"
        );
        Assert.equal(
          Number(details.fields_total),
          1,
          "fields_total counts the textarea"
        );

        for (const request of requests) {
          Assert.equal(
            request.model,
            TEST_MODEL_INFO.model,
            "The request reports the model it was dispatched with"
          );
          Assert.equal(
            request.prompt_version,
            TEST_MODEL_INFO.promptVersion,
            "The request reports the prompt version it was dispatched with"
          );
        }

        const responses = await waitForEvents(
          "formFillClassifyResponse",
          EXPECTED_FORMS
        );

        // Responses land in whatever order the requests complete, so each one is
        // looked up by the flow of its request.
        for (const request of requests) {
          const response = responses.find(
            candidate => candidate.flow_id === request.flow_id
          );

          Assert.ok(response, `Flow ${request.flow_id} recorded its response`);
          Assert.equal(
            response.error,
            "false",
            "A successful classification records no error"
          );
          Assert.strictEqual(
            response.error_message,
            undefined,
            "A success carries no error code"
          );
          Assert.equal(
            response.fields_typed,
            request.fields_total,
            `Expected fields_typed to equal fields_total, flow ${request.flow_id} had every field named`
          );
          Assert.equal(
            response.fields_unknown,
            "0",
            `Expected no unknown fields, flow ${request.flow_id} had every field named`
          );
        }
      });
    });

    it("starts a new flow when the form's fields change", async () => {
      await withFormPage({}, async ({ win, browser, actor }) => {
        await runRoundOnForm(browser, actor);

        // That a changed form is asked about again is covered by
        // browser_smartwindow_smartformfill_metadata_lifecycle.js. What only shows
        // here is that the second round stops sharing a flow with the first, so the
        // two attempts are not merged into one in the data.
        await addFieldToForm(browser);
        await closeFormReview(win, browser);
        await runRoundOnForm(browser, actor);

        const [first, second] = recordedExtras("formFillClassifyRequest");

        Assert.ok(first.flow_id, "The first round carries a flow id");
        Assert.ok(second.flow_id, "The second round carries a flow id");
        Assert.notEqual(
          first.flow_id,
          second.flow_id,
          "A form whose fields changed starts a new flow"
        );
      });
    });

    it("records the error of a failed classification", async () => {
      const failure = new Error("Error");
      failure.clientReason = "connectionFailure";

      await withFormPage(
        {
          classifyFields: async (request, { onDispatch }) => {
            onDispatch?.(TEST_MODEL_INFO);

            throw failure;
          },
        },
        async ({ browser, actor }) => {
          await runRoundOnForm(browser, actor);

          const responses = await waitForEvents("formFillClassifyResponse", 1);

          for (const response of responses) {
            Assert.equal(
              response.error,
              "true",
              `Flow ${response.flow_id} is reported as failed`
            );
            Assert.equal(
              response.error_message,
              "connectionFailure",
              `Flow ${response.flow_id} reports what the failure was attributed to`
            );
          }

          Assert.equal(
            recordedExtras("formRelevantTabsOutcome").length,
            0,
            "Expected no tab outcome when classification fails, no fill can run"
          );
        }
      );
    });

    describe("counting classified fields", () => {
      beforeEach(() => {
        Services.fog.testResetFOG();
      });

      // A field is either named, explicitly declined, or missing from the answer,
      // and each of the three lands in at most one of the two counters.
      it("counts a named type as typed", () => {
        const response = recordClassifyResponse("email");

        Assert.equal(
          response.fields_typed,
          "1",
          "Expected fields_typed to count a field only for a named type, got email"
        );
        Assert.equal(
          response.fields_unknown,
          "0",
          "Expected fields_unknown to count a field only for other/unknown, got email"
        );
      });

      it("counts an explicitly declined type as unknown", () => {
        const response = recordClassifyResponse("other");

        Assert.equal(
          response.fields_typed,
          "0",
          "Expected fields_typed to count a field only for a named type, got other"
        );
        Assert.equal(
          response.fields_unknown,
          "1",
          "Expected fields_unknown to count a field only for other/unknown, got other"
        );
      });

      it("counts an unknown type as unknown", () => {
        const response = recordClassifyResponse("unknown");

        Assert.equal(
          response.fields_typed,
          "0",
          "Expected fields_typed to count a field only for a named type, got unknown"
        );
        Assert.equal(
          response.fields_unknown,
          "1",
          "Expected fields_unknown to count a field only for other/unknown, got unknown"
        );
      });

      it("counts a field missing from the answer in neither counter", () => {
        const response = recordClassifyResponse(undefined);

        Assert.equal(
          response.fields_typed,
          "0",
          "Expected fields_typed to count a field only for a named type, got undefined"
        );
        Assert.equal(
          response.fields_unknown,
          "0",
          "Expected fields_unknown to count a field only for other/unknown, got undefined"
        );
      });
    });
  });

  describe("relevant tabs", () => {
    it("records the relevant tabs request of a round", async () => {
      await withFormPage({}, async ({ browser, actor }) => {
        await runRoundOnForm(browser, actor);

        const requests = await waitForEvents("formRelevantTabsRequest", 1);

        Assert.equal(requests.length, 1, "The round records one request");

        const responses = await waitForEvents("formRelevantTabsResponse", 1);

        for (const request of requests) {
          Assert.equal(
            request.model,
            TEST_MODEL_INFO.model,
            "The request reports the model it was dispatched with"
          );
          Assert.equal(
            request.prompt_version,
            TEST_MODEL_INFO.promptVersion,
            "The request reports the prompt version it was dispatched with"
          );
          Assert.greater(
            Number(request.tabs_sent),
            0,
            "The request reports the tabs the model got to choose from"
          );

          const response = responses.find(
            candidate => candidate.flow_id === request.flow_id
          );
          Assert.ok(response, `Flow ${request.flow_id} recorded its response`);
          Assert.equal(
            response.error,
            "false",
            "A successful round records no error"
          );
        }
      });
    });

    it("records the error of a failed relevant tabs request", async () => {
      // Carries no client reason, so it has to be reported as the catch-all rather
      // than as anything the error itself holds.
      const failure = new Error("Error");
      failure.name = "TabFailure";
      failure.error = "a backend message that must not be recorded";

      await withFormPage(
        {
          findRelevantTabs: async (request, { onDispatch }) => {
            onDispatch?.(TEST_MODEL_INFO);

            throw failure;
          },
        },
        async ({ browser, actor }) => {
          await runRoundOnForm(browser, actor);

          // Losing the tab selection is not fatal: the round goes on without tabs
          // as context, so the only thing to check is that the failure was
          // reported rather than the round looking like a success.
          const responses = await waitForEvents("formRelevantTabsResponse", 1);

          for (const response of responses) {
            Assert.equal(
              response.error,
              "true",
              `Flow ${response.flow_id} is reported as failed`
            );
            Assert.equal(
              response.error_message,
              "genericError",
              `Flow ${response.flow_id} reports a failure it cannot attribute as the catch-all`
            );
            Assert.strictEqual(
              response.tabs_selected,
              undefined,
              "No answer came back, so no selected tab count is reported"
            );
            Assert.strictEqual(
              response.tabs_used,
              undefined,
              "No answer came back, so no used tab count is reported"
            );
          }
        }
      );
    });

    it("records tabs that were never offered as selected but not used", async () => {
      await withFormPage(
        {
          // The response schema does not constrain the ids to the ones that were
          // offered, so the model can answer with one that was never in the list.
          findRelevantTabs: async (request, { onDispatch }) => {
            onDispatch?.(TEST_MODEL_INFO);

            return {
              selectedTabs: [
                { id: "made-up-1", relevance: "high" },
                { id: "made-up-2", relevance: "high" },
                { id: "made-up-3", relevance: "medium" },
              ],
            };
          },
        },
        async ({ browser, actor }) => {
          await runRoundOnForm(browser, actor);

          const [response] = await waitForEvents("formRelevantTabsResponse", 1);

          const { tabs_selected, tabs_used, tabs_high, tabs_medium, tabs_low } =
            response;
          Assert.deepEqual(
            { tabs_selected, tabs_used, tabs_high, tabs_medium, tabs_low },
            {
              tabs_selected: "3",
              tabs_used: "0",
              tabs_high: "2",
              tabs_medium: "1",
              tabs_low: "0",
            },
            "Expected relevance counts over all 3 selected tabs, and tabs_used to exclude unoffered ones"
          );
        }
      );
    });

    it("records tabs below the relevance threshold as not used", async () => {
      // The sub-threshold tab is ranked ahead of more qualifying tabs than the cap
      // allows, so dropping it only after the cap was applied would leave a slot
      // unused.
      const relevanceByIndex = [
        "low",
        "high",
        "medium",
        ...Array(MAX_SELECTED_TABS - 1).fill("high"),
      ];
      const { offered, usedUrls, extra } =
        await runRoundAnsweringRelevance(relevanceByIndex);

      Assert.equal(
        offered.length,
        relevanceByIndex.length,
        "The request offered more tabs than the selection cap allows"
      );
      Assert.equal(
        extra.tabs_selected,
        String(relevanceByIndex.length),
        "tabs_selected is what the model returned"
      );
      Assert.equal(
        extra.tabs_used,
        String(MAX_SELECTED_TABS),
        "The tab below the threshold takes none of the selection slots"
      );
      Assert.deepEqual(
        usedUrls,
        expectedContextUrls(offered, relevanceByIndex),
        "Only tabs at or above the threshold became context"
      );
    });
  });
});

/**
 * Records the classification response for an answer naming one field.
 *
 * @param {string} [type] Type the answer gives the field, undefined for a field
 *   missing from the answer.
 * @returns {object} The recorded response event's extras.
 */
function recordClassifyResponse(type) {
  const telemetry = new SmartFormFillTelemetry();

  telemetry.sendClassifyResponseTelemetry(
    { flowId: crypto.randomUUID(), startTime: ChromeUtils.now() },
    { fields: [{ type }] }
  );

  return recordedExtras("formFillClassifyResponse")[0];
}

/**
 * Opens tabs the relevant-tab request can be answered with, leaving the form
 * page selected. Foreground tabs because addTab races its own load.
 *
 * @param {Window} win
 * @param {MozBrowser} browser The form page's browser.
 * @param {number} count How many tabs to open.
 * @returns {Promise<Array<MozTabbrowserTab>>} The opened tabs.
 */
async function openSourceTabs(win, browser, count) {
  const formTab = win.gBrowser.getTabForBrowser(browser);
  const tabs = [];

  for (let index = 0; index < count; index++) {
    tabs.push(
      await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        `${SOURCE_TAB_URL}?source=${index}`
      )
    );
  }

  if (win.gBrowser.selectedTab !== formTab) {
    await BrowserTestUtils.switchTab(win.gBrowser, formTab);
  }

  return tabs;
}

/**
 * Runs one round answering the relevant-tab request with the given relevance
 * per offered tab.
 *
 * @param {Array<string>} relevanceByIndex Relevance to answer per offered tab.
 * @returns {Promise<{offered: Array<object>, usedUrls: Array<string>,
 *   extra: object}>} The tabs the request offered, the urls that became
 *   context, and the recorded response event's extras.
 */
async function runRoundAnsweringRelevance(relevanceByIndex) {
  let offered = [];
  let usedUrls = [];
  let extra;

  await withFormPage(
    {
      findRelevantTabs: async (request, { onDispatch }) => {
        onDispatch?.(TEST_MODEL_INFO);

        offered = request.tabs.slice(0, relevanceByIndex.length);

        return {
          selectedTabs: offered.map((tab, index) => ({
            id: tab.id,
            relevance: relevanceByIndex[index],
            reason: "Test source",
          })),
        };
      },

      generateFormValues: async (request, { onDispatch } = {}) => {
        usedUrls = request.context.relevantTabs.map(({ url }) => url);
        return generateEveryValue(request, { onDispatch });
      },
    },
    async ({ win, browser, actor }) => {
      const sourceTabs = await openSourceTabs(
        win,
        browser,
        relevanceByIndex.length
      );

      try {
        await runRoundOnForm(browser, actor);
        [extra] = await waitForEvents("formRelevantTabsResponse", 1);
      } finally {
        for (const tab of sourceTabs) {
          BrowserTestUtils.removeTab(tab);
        }
      }
    }
  );

  return { offered, usedUrls, extra };
}

/**
 * Picks the urls a round should send as context for the given relevance.
 *
 * @param {Array<object>} offered Tabs the request offered.
 * @param {Array<string>} relevanceByIndex Relevance answered per offered tab.
 * @returns {Array<string>} Urls of the tabs that should become context.
 */
function expectedContextUrls(offered, relevanceByIndex) {
  return offered
    .filter((_, index) => relevanceByIndex[index] !== "low")
    .map(({ url }) => url)
    .slice(0, MAX_SELECTED_TABS);
}
