/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let expectedModel;

add_setup(async function () {
  expectedModel = await setupSmartbarTelemetry();
});

describe("Smartbar engagement telemetry", () => {
  const page = useSharedAIWindow({ engine: true });
  useTelemetry();
  let browser;

  beforeEach(() => {
    browser = page.browser;
  });

  // TODO (bug 2025792): Add tests for `extra_key`s `bounce` and `disable`.
  describe("urlbar engagement", () => {
    afterEach(async () => {
      await PlacesUtils.history.clear();
    });

    it("carries the Smart Window extra keys for a chat", async () => {
      await typeInSmartbar(browser, "tell me a joke");

      await submitSmartbar(browser, { action: null });

      const events = Glean.urlbar.engagement.testGetValue() ?? [];
      const smartbarEvent = events.find(e => e.extra.sap === "smartbar");
      Assert.ok(smartbarEvent, "Should have a smartbar engagement event");
      const extra = smartbarEvent.extra;
      Assert.ok(extra.chat_id, "engagement has chat_id");
      Assert.equal(extra.intent, "chat", "engagement has correct intent");
      Assert.equal(
        extra.window_mode,
        "smartwindow",
        "engagement has correct window mode"
      );
      Assert.equal(
        extra.location,
        "fullpage",
        "engagement has correct location"
      );
      Assert.equal(extra.model, expectedModel, "engagement has correct model");
      Assert.equal(
        extra.selected_result,
        "ai_chat",
        "engagement has correct selected_result"
      );
    });

    it("reports the AI search fallback row when it is picked", async () => {
      await stubLoadURL(browser);
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "tell me a joke")
      );
      await waitForSmartbarAction(browser, "chat");

      await SpecialPowers.spawn(
        browser,
        [UrlbarShared.RESULT_TYPE.SEARCH],
        async searchResultType => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          const fallbackRow = await ContentTaskUtils.waitForCondition(
            () =>
              [...smartbar.querySelectorAll(".urlbarView-row")].find(
                row =>
                  row.result?.providerName == "UrlbarProviderAiChat" &&
                  row.result.type == searchResultType
              ),
            "Wait for the AiChat search fallback row to render"
          );
          EventUtils.synthesizeMouseAtCenter(fallbackRow, {}, content);
        }
      );

      const events = Glean.urlbar.engagement.testGetValue() ?? [];
      const smartbarEvent = events.find(e => e.extra.sap === "smartbar");
      Assert.equal(
        smartbarEvent?.extra.selected_result,
        "ai_search_fallback",
        "engagement has correct selected_result"
      );
      Assert.equal(
        smartbarEvent?.extra.results,
        "ai_chat,ai_search_fallback",
        "smartbar lists the correct results"
      );
    });

    it("carries the location for a dismissal", async () => {
      const testUrl = "https://example.com/smartbar-dismiss-telemetry/";
      await PlacesTestUtils.addVisits([
        { uri: testUrl, title: "Smartbar Dismiss Telemetry" },
      ]);

      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "smartbar-dismiss-telemetry")
      );

      await SpecialPowers.spawn(browser, [testUrl], async url => {
        const smartbar = content.document
          .querySelector("ai-window")
          .shadowRoot.querySelector("#ai-window-smartbar");
        await ContentTaskUtils.waitForMutationCondition(
          smartbar.view.panel,
          { childList: true, subtree: true },
          () =>
            [...smartbar.querySelectorAll(".urlbarView-row")].some(
              row => smartbar.view.getResultFromElement(row).payload.url == url
            )
        );
        for (let i = 0; i < 10; i++) {
          if (smartbar.view.selectedResult?.payload.url == url) {
            break;
          }
          EventUtils.synthesizeKey("KEY_ArrowDown", {}, content);
        }
        Assert.equal(
          smartbar.view.selectedResult?.payload.url,
          url,
          "The history row is selected"
        );
        EventUtils.synthesizeKey("KEY_Delete", { shiftKey: true }, content);
      });

      const events = await TestUtils.waitForCondition(() => {
        const dismissals = (
          Glean.urlbar.engagement.testGetValue() ?? []
        ).filter(
          e =>
            e.extra.sap === "smartbar" && e.extra.engagement_type === "dismiss"
        );
        return dismissals.length && dismissals;
      }, "Wait for the dismissal engagement");
      Assert.equal(events.length, 1, "One dismissal engagement was recorded");
      Assert.equal(
        events[0].extra.location,
        "fullpage",
        "dismissal has correct location"
      );
    });
  });

  describe("action menu", () => {
    it("records intent_change_preview when it opens", async () => {
      await typeInSmartbar(browser, "test query");

      await openActionMenu(browser);

      const events = Glean.smartWindow.intentChangePreview.testGetValue();
      Assert.equal(events.length, 1, "intent_change_preview event recorded");
      const extra = events[0].extra;
      Assert.ok(extra.chat_id, "intent_change_preview has chat_id");
      Assert.equal(
        extra.current_intent,
        "chat",
        "intent_change_preview has correct current_intent"
      );
      Assert.equal(
        extra.location,
        "fullpage",
        "intent_change_preview has correct location"
      );
      Assert.equal(
        extra.message_seq,
        "0",
        "intent_change_preview has correct message_seq"
      );
    });
  });
});
