/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AutoTabGroupingSuggestions } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AutoTabGroupingSuggestions.sys.mjs"
);

const { MonitorAgent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/MonitorAgent.sys.mjs"
);

const { SearchSERPTelemetry, SearchSERPTelemetryUtils } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/search/SearchSERPTelemetry.sys.mjs"
  );

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
);

// The extra key with the id of what each type of action leads to, as in that
// thing's own events, on actions_toolbar_click or actions_toolbar_created. A new
// type needs one, or null and why there's nothing to follow.
const OUTCOME_IDS = {
  // Only goes back.
  back_to_results: null,
  chat: "chat_id",
  group: "group_id",
  // scroll_px says how it went.
  jump: null,
  resume: "chat_id",
  search: "impression_id",
  smart_page: "origin_id",
  watch: "action_id",
};

describe("Smart actions toolbar telemetry", () => {
  const page = useFeaturesWindow();
  usePrefs({ clear: [[PROMPT_PREF]] });
  useTelemetry();

  it("records asking for suggestions and clicking one", async () => {
    // A tab of its own, so the chat goes away with it.
    await page.openTab(newPageUrl());
    await waitForSuggestButton(page.win);
    await waitForShown("suggest");
    const { button } = await respondWithSuggestion(page);

    await waitForShown("chat");
    const shown = recorded("actionsToolbarShown");
    const suggest = shown.find(({ sources }) => sources == "suggest");
    Assert.deepEqual(
      suggest,
      {
        cached: "false",
        count: "1",
        cut_off: "0",
        same_page: "false",
        sources: "suggest",
        surface: "bar",
        types: "suggest",
      },
      "The button asking for suggestions is recorded"
    );
    const suggestion = shown.find(({ sources }) => sources == "model");
    Assert.equal(suggestion.types, "chat", "The suggestion's type");
    Assert.equal(suggestion.cut_off, "0", "Its label fits");
    Assert.equal(
      suggestion.lengths,
      String(SUGGESTION.length),
      "How long its label is"
    );
    Assert.equal(suggestion.cached, "false", "A new request's suggestion");
    Assert.equal(suggestion.same_page, "true", "It replaces the button");
    const [request] = recorded("actionsToolbarRequest");
    Assert.stringMatches(
      request.flow_id,
      /^[0-9a-f-]{36}$/,
      "The request has a flow id joining its engine_run"
    );
    const { flowId, modelId: model } =
      page.engine.createEngine.lastCall.args[0];
    Assert.ok(model, "The engine has a model");
    Assert.deepEqual(
      request,
      {
        answered: "1",
        automatic: "false",
        duration_ms: request.duration_ms,
        flow_id: request.flow_id,
        model,
        prompt_version: promptRecordVersion("smart-actions"),
        result: "suggested",
        suggestions: "1",
      },
      "The request is recorded"
    );
    Assert.equal(
      flowId,
      request.flow_id,
      "The engine runs with the same flow id"
    );
    Assert.equal(
      suggestion.flow_id,
      request.flow_id,
      "The suggestion shown has its request's flow id"
    );
    Assert.equal(suggestion.model, model, "And the model that gave it");

    EventUtils.synthesizeMouseAtCenter(button, {}, page.win);
    await page.engine.captureRequest({ purpose: "chat" });
    const recordedClicks = await TestUtils.waitForCondition(
      () =>
        recorded("actionsToolbarClick").length == 2 &&
        recorded("actionsToolbarClick"),
      "Waiting for the chat's click to be recorded"
    );
    const clicks = recordedClicks.map(({ shown_ms, ...click }) => {
      Assert.greaterOrEqual(Number(shown_ms), 0, "How long it showed");
      return click;
    });
    const chatId = Glean.smartWindow.chatSubmit.testGetValue().at(-1)
      .extra.chat_id;
    Assert.ok(chatId, "The chat has an id");
    Assert.deepEqual(
      clicks,
      [
        {
          count: "1",
          // Clicked from script, like a keyboard does.
          input: "keyboard",
          position: "1",
          source: "suggest",
          surface: "bar",
          type: "suggest",
        },
        {
          chat_id: chatId,
          count: "1",
          flow_id: request.flow_id,
          input: "pointer",
          length: String(SUGGESTION.length),
          model,
          position: "1",
          repeated: "false",
          source: "model",
          surface: "bar",
          type: "chat",
        },
      ],
      "Both clicks are recorded, the chat's with the chat it started"
    );
  });

  it("records the tokens a request took", async () => {
    await loadInTab(page.tab, newPageUrl());
    const { respond } = await askForSuggestions(page);

    respond({
      finalOutput: chatActions(SUGGESTION),
      usage: {
        completion_tokens: 60,
        prompt_tokens: 900,
        prompt_tokens_details: { cached_tokens: 700 },
      },
    });

    await waitForShown("chat");
    const request = recorded("actionsToolbarRequest").at(-1);
    Assert.equal(request.input_tokens, "900", "What the model was sent");
    Assert.equal(request.cached_input_tokens, "700", "What it had cached");
    Assert.equal(request.output_tokens, "60", "What it answered with");
  });

  it("records suggestions kept from an earlier view as cached", async () => {
    await loadInTab(page.tab, newPageUrl());
    await respondWithSuggestion(page);
    await page.openTab(newPageUrl());
    await waitForSuggestButton(page.win);
    await waitForShown("suggest");

    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);

    const shown = await waitForShown("chat");
    Assert.deepEqual(
      shown,
      {
        cached: "true",
        count: "1",
        cut_off: "0",
        flow_id: recorded("actionsToolbarRequest")[0].flow_id,
        lengths: String(SUGGESTION.length),
        model: recorded("actionsToolbarRequest")[0].model,
        same_page: "false",
        sources: "model",
        surface: "bar",
        types: "chat",
      },
      "The suggestion shown again is recorded as cached"
    );
  });

  it("records coming back from a tab without buttons as another view", async () => {
    await loadInTab(page.tab, newPageUrl());
    await waitForSuggestButton(page.win);
    await waitForShown("suggest");
    await page.openTab("about:blank");
    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);

    await respondWithSuggestion(page);
    await waitForShown("chat");

    Assert.deepEqual(
      // The pref change before the test can record the last test's page.
      recorded("actionsToolbarShown")
        .slice(-3)
        .map(shown => [shown.types, shown.same_page]),
      [
        ["suggest", "false"],
        ["suggest", "false"],
        ["chat", "true"],
      ],
      "Each view starts over, and the suggestion replaces the second's button"
    );
  });

  it("records the toolbar's settings when they change", async () => {
    const { smartWindow } = Glean;
    const { experimental, visible } = smartWindow.actionsToolbarSettings;
    await SpecialPowers.pushPrefEnv({
      set: [
        ["browser.smartwindow.actionsToolbar.blockedActions", "watch"],
        ["browser.smartwindow.actionsToolbar.blockedKinds", "live"],
        ["browser.smartwindow.actionsToolbar.experimental", true],
        ["browser.smartwindow.actionsToolbar.modelTypes", "chat,search"],
        ["browser.smartwindow.actionsToolbar.visible", false],
      ],
    });
    Assert.equal(experimental.testGetValue(), true, "Experimental");
    Assert.equal(visible.testGetValue(), false, "Set to never show");
    Assert.deepEqual(
      [
        smartWindow.actionsToolbarBlockedActions.testGetValue(),
        smartWindow.actionsToolbarBlockedKinds.testGetValue(),
        smartWindow.actionsToolbarModelTypes.testGetValue(),
      ],
      [["watch"], ["live"], ["chat", "search"]],
      "What a rollout turned off and lets the model suggest"
    );

    await SpecialPowers.popPrefEnv();
    Assert.equal(visible.testGetValue(), true, "Set to always show again");
    Assert.deepEqual(
      recorded("actionsToolbarVisibility"),
      [
        { source: "other", visible: "false" },
        { source: "other", visible: "true" },
      ],
      "Changes outside the toolbar menu are recorded as other"
    );
  });

  it("has an outcome's id for every type of action", async () => {
    await loadInTab(page.tab, newPageUrl());
    const menu = await openMenu(page.win, await waitForSuggestButton(page.win));

    const customize = await openCustomizeMenu(menu);

    Assert.deepEqual(
      [...customize.querySelectorAll("[data-action]")]
        .map(item => item.dataset.action)
        .toSorted(),
      Object.keys(OUTCOME_IDS),
      "OUTCOME_IDS has each type people can turn off"
    );
  });

  it("records an action found on the device", async () => {
    // An address not read before.
    await loadInTab(page.tab, `${kindUrl("event")}&${crypto.randomUUID()}`);
    await waitForLocalActions(page.win, ["smart-actions-watch-event"]);

    Assert.deepEqual(
      await waitForShown("watch,suggest"),
      {
        cached: "false",
        count: "2",
        cut_off: "0",
        same_page: "false",
        sources: "local,suggest",
        surface: "bar",
        types: "watch,suggest",
      },
      "The watch is recorded as found on the device"
    );
  });

  it("records how many labels don't fit, and how long they are", async () => {
    await loadInTab(page.tab, newPageUrl());
    const label = "lasagna ".repeat(12).trim();
    await suggestActions(
      page,
      Array.from({ length: 3 }, (_, i) => ({
        type: "search",
        label: `${label} ${i}`,
      }))
    );

    const shown = await waitForShown("search,search,search");
    Assert.equal(shown.cut_off, "3", "None shows its whole label");
    Assert.equal(
      shown.lengths,
      Array(3)
        .fill(label.length + 2)
        .join(),
      "Every label's length"
    );
  });

  it("counts labels without any room as not fitting", async () => {
    const toolbar = page.win.document.getElementById(TOOLBAR_ID);
    toolbar.style.maxWidth = "60px";
    onTestFinished(() => toolbar.style.removeProperty("max-width"));
    await loadInTab(page.tab, newPageUrl());
    const { respond } = await askForSuggestions(page);

    respond(chatActions("One", "Two", "Three"));

    const shown = await waitForShown("chat,chat,chat");
    Assert.equal(shown.cut_off, "3", "None shows its label");
  });

  describe("while the bar waits to be laid out", () => {
    const sandbox = useSandbox();

    it("records a click after its button, without measuring what replaced it", async () => {
      await loadInTab(page.tab, newPageUrl());
      await respondWithSuggestion(page);
      await waitForShown("chat");
      const other = await page.openTab(newPageUrl());
      await waitForSuggestButton(page.win);
      await waitForShown("suggest");
      Services.fog.testResetFOG();
      const flushed = Promise.withResolvers();
      sandbox
        .stub(page.win, "promiseDocumentFlushed")
        .callsFake(async callback => {
          await flushed.promise;
          return callback();
        });

      await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);
      const button = await waitForToolbar(
        page.win,
        () =>
          suggestionButtons(page.win).find(({ label }) => label == SUGGESTION),
        "Waiting for the suggestion"
      );
      button.click();
      page.win.gBrowser.selectedTab = other;
      await waitForToolbar(
        page.win,
        () => !suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the other tab's button to replace it"
      );
      Assert.deepEqual(recorded("actionsToolbarClick"), [], "Not before it");
      flushed.resolve();

      await waitForClick("chat");
      const [shown] = recorded("actionsToolbarShown");
      Assert.equal(shown.types, "chat", "The button is recorded first");
      Assert.ok(!("cut_off" in shown), "Another button isn't measured for it");
    });
  });

  it("records why a request failed", async () => {
    await loadInTab(page.tab, newPageUrl());
    (await waitForSuggestButton(page.win)).click();
    const { reject } = await page.engine.captureRequest({ purpose: "chat" });
    reject(
      Object.assign(new Error("400 status code"), {
        fileName: "file:///home/user/script.js",
        status: 400,
      })
    );
    await waitForSuggestButton(page.win, "smart-actions-suggest-error");

    const request = recorded("actionsToolbarRequest").at(-1);
    Assert.equal(request.result, "error", "The request failed");
    Assert.equal(
      request.error_type,
      "server_rejected",
      "An HTTP error not worth retrying is recorded as rejected"
    );
    Assert.equal(request.error, "Error", "The error's name is recorded");
    Assert.equal(request.failed_step, "model", "It got to asking the model");
    Assert.equal(request.http_status, "400", "The status it failed with");
    Assert.ok(!("filename" in request), "Only Firefox's files are recorded");
    Assert.ok(!("lineno" in request), "Nor a line without its file");
  });

  it("records a request whose tab closed as aborted", async () => {
    const tab = await page.openTab(newPageUrl());
    (await waitForSuggestButton(page.win)).click();
    const { reject } = await page.engine.captureRequest({ purpose: "chat" });

    BrowserTestUtils.removeTab(tab);
    reject(new Error("The page is gone"));

    const request = await TestUtils.waitForCondition(
      () => recorded("actionsToolbarRequest").at(-1),
      "Waiting for the request to be recorded"
    );
    Assert.equal(request.result, "aborted", "Closing the tab isn't an error");
    Assert.ok(!("error_type" in request), "Nor does it have an error's type");
  });

  it("records the step a request failed at before asking the model", async () => {
    await loadInTab(page.tab, newPageUrl());
    const askButton = await waitForSuggestButton(page.win);
    const error = new TypeError("Can't read the token");
    page.engine.getToken.rejects(error);

    askButton.click();

    await waitForSuggestButton(page.win, "smart-actions-suggest-error");
    const request = recorded("actionsToolbarRequest").at(-1);
    Assert.equal(request.error, "TypeError", "The error's name is recorded");
    Assert.equal(
      request.error_type,
      "firefox_internal",
      "The model didn't cause it"
    );
    Assert.equal(request.failed_step, "token", "It never asked the model");
    Assert.equal(request.filename, error.fileName, "The file it came from");
    Assert.equal(request.lineno, String(error.lineNumber), "The line in it");
  });

  it("records where an error of the platform's came from", async () => {
    await loadInTab(page.tab, newPageUrl());
    const askButton = await waitForSuggestButton(page.win);
    const error = new DOMException("The page closed", "AbortError");
    page.engine.getToken.rejects(error);

    askButton.click();

    await waitForSuggestButton(page.win, "smart-actions-suggest-error");
    const request = recorded("actionsToolbarRequest").at(-1);
    Assert.equal(request.error, "AbortError", "The error's name is recorded");
    Assert.equal(request.filename, error.filename, "The file it came from");
    Assert.equal(request.lineno, String(error.lineNumber), "The line in it");
  });

  it("records how many suggestions the model gave, with the ones left out", async () => {
    await loadInTab(page.tab, newPageUrl());
    const { respond } = await askForSuggestions(page);

    respond(
      JSON.stringify({
        actions: [
          { label: SUGGESTION, type: "chat" },
          { label: " ", type: "chat" },
          { label: "Dance to the page", type: "dance" },
        ],
      })
    );

    const { answered, suggestions } = await TestUtils.waitForCondition(
      () => recorded("actionsToolbarRequest").at(-1),
      "Waiting for the request to be recorded"
    );
    Assert.deepEqual(
      { answered, suggestions },
      { answered: "3", suggestions: "1" },
      "Two of the three couldn't be used"
    );
  });

  it("tells an answer it couldn't read from one without suggestions", async () => {
    const answers = [];
    for (const answer of ["I can't help with that.", chatActions()]) {
      await loadInTab(page.tab, newPageUrl());
      const { respond } = await askForSuggestions(page);
      const count = recorded("actionsToolbarRequest").length;

      respond(answer);

      await TestUtils.waitForCondition(
        () => recorded("actionsToolbarRequest").length > count,
        "Waiting for the request to be recorded"
      );
      const { answered, result } = recorded("actionsToolbarRequest").at(-1);
      answers.push({ answered, result });
    }
    Assert.deepEqual(
      answers,
      [
        { answered: undefined, result: "empty" },
        { answered: "0", result: "empty" },
      ],
      "Only the one that was read says how many it had"
    );
  });

  it("records that Remote Settings had no prompt or model config", async () => {
    _setRemoteClientForTesting({ get: async () => [] });
    onTestFinished(() =>
      _setRemoteClientForTesting({ get: async () => MOCK_RS_RECORDS })
    );
    await loadInTab(page.tab, newPageUrl());

    (await waitForSuggestButton(page.win)).click();

    await waitForSuggestButton(page.win, "smart-actions-suggest-error");
    const request = recorded("actionsToolbarRequest").at(-1);
    Assert.equal(request.result, "error", "The request failed");
    Assert.equal(
      request.error_type,
      "prompt_unavailable",
      "It's told apart from an error in Firefox"
    );
  });

  it("records how far a jump scrolled", async () => {
    await page.openTab(kindUrl("recipe"));
    await waitForLocalActions(page.win, ["smart-actions-jump-recipe"]);

    clickAction(page.win, "smart-actions-jump-recipe");

    const click = await waitForClick("jump");
    Assert.greater(
      Number(click.scroll_px),
      1000,
      "Scrolled past the page's spacer to its steps"
    );
    Assert.equal(click.scroll_percent, "100", "Ends at the bottom");
  });

  it("doesn't record a scroll for a page that scrolls inside an element", async () => {
    await page.openTab(kindUrl("recipe"));
    await SpecialPowers.spawn(page.win.gBrowser.selectedBrowser, [], () => {
      content.document.documentElement.style.overflow = "hidden";
      content.document.body.style.cssText =
        "height: 100vh; margin: 0; overflow: auto";
    });
    await waitForLocalActions(page.win, ["smart-actions-jump-recipe"]);

    clickAction(page.win, "smart-actions-jump-recipe");

    const click = await waitForClick("jump");
    Assert.ok(!("scroll_px" in click), "It isn't recorded as not found");
    Assert.ok(!("scroll_percent" in click), "Nor where it ended");
  });

  it("doesn't record a scroll for a page left right after a jump", async () => {
    const { linkedBrowser } = await page.openTab(kindUrl("recipe"));
    const scroll = linkedBrowser.browsingContext.currentWindowGlobal
      .getActor("SmartActionsPage")
      .scroll();

    await SpecialPowers.spawn(linkedBrowser, [], () =>
      content.dispatchEvent(new content.Event("pagehide"))
    );

    Assert.equal(await scroll, null, "Not measured as staying where it was");
  });

  it("jumps again while the last jump is still measured", async () => {
    await page.openTab(kindUrl("recipe"));
    await waitForLocalActions(page.win, ["smart-actions-jump-recipe"]);

    clickAction(page.win, "smart-actions-jump-recipe");
    await TestUtils.waitForTick();
    clickAction(page.win, "smart-actions-jump-recipe");

    await TestUtils.waitForCondition(
      () =>
        recorded("actionsToolbarClick").filter(({ type }) => type == "jump")
          .length == 2,
      "Waiting for both jumps to be recorded"
    );
  });

  it("records how many pages back the search results were", async () => {
    // A tab of its own, since the others' history has other pages.
    const tab = await page.openTab(
      "https://example.org/aiwindow-test-serp/?q=chili"
    );
    await loadInTab(tab, kindUrl("recipe"));
    await loadInTab(tab, kindUrl("event"));
    await waitForLocalActions(page.win, ["smart-actions-back-to-results"]);

    clickAction(page.win, "smart-actions-back-to-results");

    const click = await waitForClick("back_to_results");
    Assert.equal(click.pages_back, "2", "Went back two pages");
  });

  describe("comparing tabs", () => {
    const sandbox = useSandbox();

    it("records how many tabs it compares", async () => {
      sandbox.stub(AIWindow, "createAITab").resolves();
      await page.openTab(kindUrl("recipe"));
      await page.openTab(kindUrl("recipe-without-anchors"));
      await waitForLocalActions(page.win, [
        ["smart-actions-compare", { count: 2 }],
      ]);

      clickAction(page.win, "smart-actions-compare");

      const click = await waitForClick("smart_page");
      Assert.equal(click.tab_count, "2", "Compares both recipes");
      Assert.deepEqual(recorded("actionsToolbarClickFailed"), [], "It worked");
    });
  });

  describe("grouping tabs", () => {
    usePrefs([
      ["browser.smartwindow.autoTabGrouping.enabled", true],
      ["browser.smartwindow.autoTabGrouping.minTabsPerGroup", 2],
    ]);
    const sandbox = useSandbox();

    it("records the group it makes, without waiting for its name", async () => {
      const named = Promise.withResolvers();
      sandbox
        .stub(AutoTabGroupingSuggestions, "nameGroup")
        .returns(named.promise);
      await loadInTab(page.tab, kindUrl("recipe"));
      const tab = await page.openTab(kindUrl("recipe-without-anchors"));
      await waitForLocalActions(page.win, ["smart-actions-group-recipes"]);
      // As if a third tab closed since the button was drawn.
      actionButton(
        page.win,
        "smart-actions-group-recipes"
      ).smartAction.telemetry.tab_count = 3;

      clickAction(page.win, "smart-actions-group-recipes");

      const group = await TestUtils.waitForCondition(
        () => tab.group,
        "Waiting for the tabs to be grouped"
      );
      onTestFinished(() => group.isConnected && group.ungroupTabs());
      const click = await waitForClick("group");
      Assert.equal(
        click.tab_count,
        "2",
        "Not how many there were when it drew"
      );
      Assert.equal(click.group_id, group.id, "As in the group's own events");
      named.resolve("Recipes");
      await TestUtils.waitForCondition(
        () => group.label == "Recipes",
        "Waiting for the model's name"
      );
    });

    it("records that grouping them failed, apart from the click", async () => {
      const error = new TypeError("Can't group");
      sandbox.stub(page.win.gBrowser, "addTabGroup").throws(error);
      await loadInTab(page.tab, kindUrl("recipe"));
      await page.openTab(kindUrl("recipe-without-anchors"));
      await waitForLocalActions(page.win, ["smart-actions-group-recipes"]);

      clickAction(page.win, "smart-actions-group-recipes");

      const click = await waitForClick("group");
      Assert.ok(!("group_id" in click), "It made none");
      const [failure] = await TestUtils.waitForCondition(() => {
        const failures = recorded("actionsToolbarClickFailed");
        return failures.length && failures;
      }, "Waiting for the failure to be recorded");
      Assert.deepEqual(
        failure,
        {
          error: "TypeError",
          filename: error.fileName,
          lineno: String(error.lineNumber),
          source: "local",
          surface: "bar",
          type: "group",
        },
        "What failed, and where it came from"
      );
    });
  });

  describe("what a click makes later", () => {
    const sandbox = useSandbox();

    it("records the watch made from a suggestion's form", async () => {
      sandbox.stub(MonitorAgent, "listMonitors").resolves([]);
      sandbox.stub(MonitorAgent, "createMonitor").resolves("watch-1");
      await page.openTab(newPageUrl());
      const button = await suggestActions(page, [
        { detail: "It drops", label: "Watch the price", type: "watch" },
      ]);
      const shown = BrowserTestUtils.waitForEvent(
        page.win.document.getElementById("mainPopupSet"),
        "popupshown"
      );

      button.click();

      const contents = (await shown).target.querySelector(
        "agent-monitor-panel"
      );
      const create = await TestUtils.waitForCondition(
        () =>
          contents.shadowRoot
            .querySelector("agent-monitor-item")
            ?.shadowRoot.querySelector(
              '[data-l10n-id="smartwindow-tasks-form-create-button"]'
            ),
        "Waiting for the create button"
      );
      await waitForClick("watch");
      Assert.deepEqual(recorded("actionsToolbarCreated"), [], "None made yet");
      create.click();
      const created = await TestUtils.waitForCondition(
        () => recorded("actionsToolbarCreated").at(-1),
        "Waiting for the watch to be recorded"
      );
      Assert.deepEqual(
        created,
        {
          action_id: "watch-1",
          flow_id: recorded("actionsToolbarRequest").at(-1).flow_id,
          source: "model",
          surface: "bar",
          type: "watch",
        },
        "The watch has the id of its own events and its request's flow id"
      );
    });

    it("records the Smart Page a suggestion made", async () => {
      sandbox.stub(AIWindow, "createAITab").resolves("origin-1");
      await loadInTab(page.tab, kindUrl("recipe"));
      await waitForLocalActions(page.win, ["smart-actions-smart-page-recipe"]);

      clickAction(page.win, "smart-actions-smart-page-recipe");

      const created = await TestUtils.waitForCondition(
        () => recorded("actionsToolbarCreated").at(-1),
        "Waiting for the Smart Page to be recorded"
      );
      Assert.deepEqual(
        created,
        {
          origin_id: "origin-1",
          source: "local",
          surface: "bar",
          type: "smart_page",
        },
        "It has the origin id of the page's own events"
      );
    });
  });

  it("records where a search opened", async () => {
    await openSuggestedSearch(page);

    const click = await waitForClick("search");

    Assert.equal(click.where, "tab", "Opens in a new tab");
    Assert.ok(
      !("impression_id" in click),
      "Search telemetry doesn't know the search engine"
    );
  });

  it("doesn't wait for the results page of a closed tab", async () => {
    const requests = Promise.withResolvers();
    const url = "https://example.org/aiwindow-test-serp/";
    const observer = channel => {
      if (
        channel instanceof Ci.nsIHttpChannel &&
        channel.URI.spec.startsWith(url)
      ) {
        channel.suspend();
        requests.resolve(channel);
      }
    };
    Services.obs.addObserver(observer, "http-on-modify-request");
    onTestFinished(() =>
      Services.obs.removeObserver(observer, "http-on-modify-request")
    );
    await page.openTab(newPageUrl());
    const button = await suggestActions(page, [
      { label: "chili", type: "search" },
    ]);
    const opened = BrowserTestUtils.waitForEvent(
      page.win.gBrowser.tabContainer,
      "TabOpen"
    );
    button.click();
    const { target } = await opened;
    const channel = await requests.promise;

    BrowserTestUtils.removeTab(target);

    const click = await waitForClick("search");
    channel.cancel(Cr.NS_BINDING_ABORTED);
    channel.resume();
    Assert.ok(!("impression_id" in click), "It never showed any results");
  });

  it("records the id of a search's results page", async () => {
    SearchSERPTelemetry.overrideSearchTelemetryForTests([
      {
        components: [
          {
            default: true,
            type: SearchSERPTelemetryUtils.COMPONENTS.AD_LINK,
          },
        ],
        extraAdServersRegexps: [/^https:\/\/example\.com\/ad/],
        queryParamNames: ["q"],
        searchPageRegexp: /^https:\/\/example\.org\/aiwindow-test-serp\//,
        telemetryId: "example",
      },
    ]);
    onTestFinished(() => SearchSERPTelemetry.overrideSearchTelemetryForTests());

    const { linkedBrowser } = await openSuggestedSearch(page);

    const click = await waitForClick("search");
    Assert.equal(
      click.impression_id,
      SearchSERPTelemetry.findItemForBrowser(
        linkedBrowser
      ).browserTelemetryStateMap.get(linkedBrowser).impressionId,
      "The click has the id the page's own events have"
    );
  });

  describe("with chats kept in the bar", () => {
    usePrefs([
      ["browser.smartwindow.actionsToolbar.moveChatsToSidebar", false],
    ]);

    it("records asking the same chat again as repeated", async () => {
      await page.openTab(newPageUrl());
      const { button } = await respondWithSuggestion(page);
      button.click();
      await page.engine.captureRequest({ purpose: "chat" });
      await waitForClick("chat");

      button.click();

      const chats = await TestUtils.waitForCondition(() => {
        const found = recorded("actionsToolbarClick").filter(
          ({ type }) => type == "chat"
        );
        return found.length == 2 && found;
      }, "Waiting for the second chat's click");
      Assert.deepEqual(
        chats.map(({ repeated }) => repeated),
        ["false", "true"],
        "The second click scrolls back to the question"
      );
    });
  });

  describe("with its menu", () => {
    usePrefs({
      clear: [["browser.smartwindow.actionsToolbar.disabledActions"]],
      set: [["browser.smartwindow.actionsToolbar.experimental", true]],
    });

    it("records opening it and choosing its items", async () => {
      await loadInTab(page.tab, newPageUrl());
      const suggest = await waitForSuggestButton(page.win);
      let menu = await openOptions(
        page.win,
        page.win.document.getElementById("smart-actions-toolbar-options")
      );
      await chooseSubmenuItem(
        menu,
        await openCustomizeMenu(menu),
        '[data-l10n-id="smart-actions-customize-watch"]'
      );
      menu = await openMenu(page.win, suggest);
      await chooseItem(menu, "smart-actions-experimental");

      Assert.deepEqual(
        recorded("actionsToolbarMenuShown"),
        [
          { button: "none", experimental: "true", menu: "options_button" },
          { button: "suggest", experimental: "true", menu: "context" },
        ],
        "Each opening is recorded with the button it was opened on"
      );
      Assert.deepEqual(
        recorded("actionsToolbarMenuCommand"),
        [
          {
            checked: "false",
            id: "smart-actions-customize-watch",
            menu: "options_button",
          },
          {
            checked: "false",
            id: "smart-actions-experimental",
            menu: "context",
          },
        ],
        "Each item is recorded with its new state"
      );
      Assert.deepEqual(
        Glean.smartWindow.actionsToolbarDisabledActions.testGetValue(),
        ["watch"],
        "The turned-off action type is recorded"
      );
    });
  });

  describe("while suggestions are paused", () => {
    usePrefs([
      [
        "browser.smartwindow.conversationStarters.blockedUntil",
        Math.ceil(Date.now() / 1000) + 3600,
      ],
    ]);

    it("doesn't record clicking the paused button", async () => {
      await loadInTab(page.tab, newPageUrl());
      const paused = await waitForSuggestButton(
        page.win,
        "smart-actions-suggest-paused"
      );

      paused.click();

      Assert.deepEqual(
        recorded("actionsToolbarClick"),
        [],
        "A click that does nothing isn't recorded"
      );
    });
  });

  describe("when set to ask on its own", () => {
    usePrefs([
      [AUTO_SUGGEST_PREF, true],
      ["browser.smartwindow.actionsToolbar.refreshDelayMs", 0],
    ]);

    it("records the page's own buttons before the model answers", async () => {
      await loadInTab(page.tab, `${kindUrl("recipe")}&${uniqueName()}`);
      const { respond } = await page.engine.captureRequest({ purpose: "chat" });

      const own = await waitForShown("smart_page,jump");
      Assert.equal(own.count, "2", "Leaves out the button waiting for it");
      Assert.equal(own.same_page, "false", "They're the page's first");
      clickAction(page.win, "smart-actions-jump-recipe");
      const click = await waitForClick("jump");
      Assert.equal(click.count, "2", "The click leaves it out too");
      Assert.equal(click.position, "2", "The jump is the second button");

      respond(chatActions(SUGGESTION));
      const all = await waitForShown("smart_page,jump,chat");
      Assert.equal(all.same_page, "true", "The suggestion joins them");
    });

    it("doesn't record the page's own buttons again when asked again", async () => {
      await loadInTab(page.tab, `${kindUrl("recipe")}&${uniqueName()}`);
      const first = await page.engine.captureRequest({ purpose: "chat" });
      first.respond(chatActions(SUGGESTION));
      await waitForShown("smart_page,jump,chat");
      const count = recorded("actionsToolbarShown").length;

      SmartActionsToolbar.suggestAgain(page.win);
      const second = await page.engine.captureRequest({ purpose: "chat" });
      second.respond(chatActions("What to serve with it"));

      await TestUtils.waitForCondition(
        () => recorded("actionsToolbarShown").length > count,
        "Waiting for the new suggestion to be recorded"
      );
      Assert.equal(
        recorded("actionsToolbarShown")[count].types,
        "smart_page,jump,chat",
        "Only the new answer is recorded"
      );
    });

    it("records not asking about a page that looks sensitive", async () => {
      await loadInTab(page.tab, `${PAGE_URL}?diagnosis-${++pageCount}`);

      const [request] = await TestUtils.waitForCondition(
        () =>
          recorded("actionsToolbarRequest").length &&
          recorded("actionsToolbarRequest"),
        "Waiting for the request to be recorded"
      );
      Assert.deepEqual(
        request,
        {
          automatic: "true",
          duration_ms: "0",
          prompt_version: "",
          result: "skipped",
          skip_reason: "sensitive",
          suggestions: "0",
        },
        "The skipped request is recorded"
      );
    });

    it("records not asking about an error page", async () => {
      await loadInTab(page.tab, `${kindUrl("live")}&check=${uniqueName()}`);

      const [request] = await TestUtils.waitForCondition(
        () =>
          recorded("actionsToolbarRequest").length &&
          recorded("actionsToolbarRequest"),
        "Waiting for the request to be recorded"
      );
      Assert.equal(request.result, "skipped", "It doesn't ask");
      Assert.equal(request.skip_reason, "error_page", "Why it doesn't");
    });
  });
});

/**
 * Clicks a suggested search.
 *
 * @param {AIWindowTestPage} page
 * @returns {Promise<MozTabbrowserTab>} The tab it opens, removed after the test.
 */
async function openSuggestedSearch(page) {
  await page.openTab(newPageUrl());
  const button = await suggestActions(page, [
    { label: "chili", type: "search" },
  ]);
  const opened = BrowserTestUtils.waitForNewTab(page.win.gBrowser);
  button.click();
  return useTabs().track(await opened);
}
