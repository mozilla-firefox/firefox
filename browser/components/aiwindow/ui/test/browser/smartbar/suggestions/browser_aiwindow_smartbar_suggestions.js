/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Smartbar's suggestions view in the Smart Window: when it
 * opens, when it stays closed, and click-through behavior. Split out from
 * browser_aiwindow_smartbar.js to keep each file's runtime under the per-file
 * mochitest timeout (bug 2026508).
 */

"use strict";

let win;

add_setup(async function () {
  gIntentEngineStub.resolves({
    run({ args: [[query]] }) {
      const searchKeywords = ["search", "find", "look up"];
      const navigateKeywords = ["https://", "www.", ".com"];
      const formattedPrompt = query.toLowerCase();

      const isSearch = searchKeywords.some(keyword =>
        formattedPrompt.includes(keyword)
      );
      const isNavigate = navigateKeywords.some(keyword =>
        formattedPrompt.includes(keyword)
      );

      if (isNavigate) {
        return [
          { label: "navigate", score: 0.95 },
          { label: "chat", score: 0.05 },
        ];
      }
      if (isSearch) {
        return [
          { label: "search", score: 0.95 },
          { label: "chat", score: 0.05 },
        ];
      }
      return [
        { label: "chat", score: 0.95 },
        { label: "search", score: 0.05 },
      ];
    },
  });

  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar suggestions view", () => {
  let browser;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  it("opens below the input on the full page", async () => {
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, "test")
    );

    await assertSmartbarSuggestionsVisible(browser, true, "bottom");
  });

  describe("in the sidebar", () => {
    let sidebarBrowser;

    beforeEach(async () => {
      ({ sidebarBrowser } = await openAIWindowSidebar(win));
    });

    afterEach(() => {
      AIWindowUI.closeSidebar(win);
      sidebarBrowser = null;
    });

    it("stays hidden but still classifies the intent", async () => {
      await typeInSmartbar(sidebarBrowser, "test");

      await assertSmartbarSuggestionsVisible(sidebarBrowser, false, "top");
      const detectedAction = await SpecialPowers.spawn(
        sidebarBrowser,
        [],
        async () => {
          const aiWindowElement = content.document.querySelector("ai-window");
          const smartbar = aiWindowElement.smartbar;
          return smartbar.smartbarAction;
        }
      );
      Assert.ok(
        detectedAction,
        `Intent classifier should still run in sidebar (got "${detectedAction}")`
      );
    });
  });

  describe("clicking a suggestion", () => {
    let sb;

    beforeEach(() => {
      sb = sinon.createSandbox();
    });

    afterEach(() => {
      sb.restore();
      sb = null;
    });

    it("picks the clicked suggestion", async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "test")
      );
      // TODO (Bug 2016696): `SpecialPowers.spawn` would be more reliable and is
      // preferred over accessing content via cross-process wrappers like
      // `browser.contentWindow`.
      const aiWindowElement =
        browser.contentWindow.document.querySelector("ai-window");
      const smartbar = aiWindowElement.smartbar;
      const pickElementStub = sb.stub(smartbar, "pickElement");
      const firstSuggestion = smartbar.querySelector(".urlbarView-row");

      EventUtils.synthesizeMouseAtCenter(
        firstSuggestion,
        {},
        browser.contentWindow
      );

      Assert.ok(
        pickElementStub.calledOnce,
        "pickElement should be called when clicking a suggestion"
      );
    });

    it("loads the suggestion's URL", async () => {
      const testUrl = "https://example.com/";
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, testUrl)
      );
      const aiWindowElement =
        browser.contentWindow.document.querySelector("ai-window");
      const smartbar = aiWindowElement.smartbar;
      const loadURLStub = sb
        .stub(smartbar.parentController, "loadURL")
        .returns({});
      const firstSuggestion = smartbar.querySelector(".urlbarView-row");

      EventUtils.synthesizeMouseAtCenter(
        firstSuggestion,
        {},
        browser.contentWindow
      );

      Assert.ok(
        loadURLStub.calledOnce,
        "controller.loadURL should be called when clicking a suggestion"
      );
      Assert.equal(
        loadURLStub.firstCall.args[0].loadRequest.urlLoad.url,
        testUrl,
        "Should navigate to the test URL"
      );
    });
  });

  describe("with a visited page matching the input", () => {
    const testUrl = "https://example.com/aiwindow-nav-suggestion/";

    beforeEach(async () => {
      await PlacesTestUtils.addVisits([
        { uri: testUrl, title: "AI Window Nav Suggestion" },
      ]);
    });

    afterEach(async () => {
      await PlacesUtils.history.clear();
    });

    it("commits a picked URL suggestion as a navigation, not chat", async () => {
      // Typing a plain question makes the smartbar default to "chat" mode, with
      // an "Ask" suggestion on top. The history visit added above puts a
      // clickable URL suggestion below it, which is the one we click.
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "aiwindow-nav-suggestion")
      );
      await waitForSmartbarAction(browser, "chat");
      await stubLoadURL(browser, { captureURL: true });

      const committedAction = await SpecialPowers.spawn(
        browser,
        [testUrl],
        async url => {
          const { UrlbarShared } = ChromeUtils.importESModule(
            "chrome://browser/content/urlbar/UrlbarShared.mjs"
          );
          const aiWindowElement = content.document.querySelector("ai-window");
          const smartbar = aiWindowElement.smartbar;

          const urlRow = await ContentTaskUtils.waitForCondition(() => {
            for (const row of smartbar.querySelectorAll(".urlbarView-row")) {
              const res = smartbar.view.getResultFromElement(row);
              if (
                res?.type === UrlbarShared.RESULT_TYPE.URL &&
                res.payload.url === url
              ) {
                return row;
              }
            }
            return null;
          }, "Wait for the navigation URL suggestion row");

          let action = null;
          smartbar.addEventListener(
            "smartbar-commit",
            e => {
              action = e.detail.action;
            },
            { once: true }
          );

          EventUtils.synthesizeMouseAtCenter(urlRow, {}, content);

          await ContentTaskUtils.waitForCondition(
            () => action !== null,
            "Wait for the smartbar-commit event"
          );

          return action;
        }
      );

      Assert.equal(
        committedAction,
        "navigate",
        "Picking a URL suggestion should commit as a navigation, not chat"
      );
      const { called, url: loadedUrl } = await getStubLoadURLResult(browser);
      Assert.ok(called, "Clicking the URL suggestion should navigate");
      Assert.equal(loadedUrl, testUrl, "Should navigate to the suggestion URL");
    });
  });

  describe("with history and input history results", () => {
    const FIREFOX_SUGGEST_LABEL = "Firefox Suggest";
    const searchQuery = "test";

    beforeEach(async () => {
      // Add two Places visits. The first stays in the GENERAL result group and
      // the second is promoted to an INPUT_HISTORY result. Both render with a
      // “Firefox Suggest” label and a duplicate label was created when the
      // AiChat search fallback result lands between the groups.
      await PlacesTestUtils.addVisits([
        { uri: "https://example.com/one", title: "Test Page One" },
        { uri: "https://example.com/two", title: "Test Page Two" },
      ]);
      await UrlbarUtils.addToInputHistory(
        "https://example.com/two",
        searchQuery
      );
    });

    afterEach(async () => {
      await PlacesUtils.history.clear();
    });

    it("shows the Firefox Suggest group label once", async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, searchQuery)
      );

      const labelCount = await SpecialPowers.spawn(
        browser,
        [FIREFOX_SUGGEST_LABEL],
        async groupLabel => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          // Wait for the history results
          await ContentTaskUtils.waitForCondition(
            () =>
              smartbar.querySelector(
                '.urlbarView-row[type="history"], .urlbarView-row[type="adaptive-history"]'
              ),
            "Wait for rows to render"
          );
          return [...smartbar.querySelectorAll(".urlbarView-row")].filter(
            row => row.getAttribute("label") === groupLabel
          ).length;
        }
      );
      Assert.equal(
        labelCount,
        1,
        `"${FIREFOX_SUGGEST_LABEL}" should appear exactly once`
      );
    });
  });
});
