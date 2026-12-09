/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the input-cta component in the Smartbar.
 */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  UrlbarShared: "chrome://browser/content/urlbar/UrlbarShared.mjs",
});

let win;

add_setup(async function () {
  useKeywordIntentEngine();
  win = await openSharedAIWindow();
});

describe("Smartbar input CTA", () => {
  let browser;
  let smartbar;
  let inputCta;

  beforeEach(async () => {
    ({ browser, smartbar, inputCta } = await openInputCtaTab(win));
  });

  it("labels Search with the default engine", async () => {
    await TestUtils.waitForCondition(
      () => inputCta.searchEngineInfo.name,
      "Wait for the default search engine info to populate"
    );
    const searchEngineName = inputCta.searchEngineInfo.name;

    inputCta.action = "search";
    await inputCta.updateComplete;

    const searchLabel = await browser.contentDocument.l10n.formatValue(
      "aiwindow-input-cta-menu-label-search",
      { searchEngineName }
    );
    Assert.ok(searchEngineName, "Search engine name should be set");
    Assert.ok(
      inputCta.searchEngineInfo.icon,
      "Search engine icon should be set"
    );
    Assert.equal(
      searchLabel,
      `Search with ${searchEngineName}`,
      `Search label should include engine name: [${searchLabel}]`
    );
  });

  it("lists the search engines", async () => {
    await TestUtils.waitForCondition(
      () => !!inputCta.searchEngines.length,
      "Wait for the search engines list to populate"
    );

    Assert.greater(
      inputCta.searchEngines.length,
      0,
      "searchEngines should have at least one engine"
    );
    for (const engine of inputCta.searchEngines) {
      Assert.ok(engine.name, "Each search engine should have a name");
    }
  });

  it("locks search without submitting when an engine is picked", async () => {
    // Trigger 'chat' intent
    const query = "tell me a joke";
    await stubOpenSERP(browser);
    await typeInSmartbar(browser, query);
    await waitForSmartbarAction(browser, "chat");

    await selectSmartbarSearchEngine(browser);

    // Choosing a specific engine locks the action to 'search' without
    // submitting.
    await waitForSmartbarAction(browser, "search");
    const beforeSubmit = await getStubOpenSERPResult(browser);
    Assert.ok(
      !beforeSubmit.called,
      "Selecting a search engine should not submit on its own"
    );

    await submitSmartbar(browser, { action: null });

    const searchResult = await getStubOpenSERPResult(browser);
    Assert.ok(
      searchResult.called,
      "Submitting after picking an engine should run a search even when the guess was 'chat'"
    );
    Assert.equal(
      searchResult.terms,
      query,
      "Search terms should match the query"
    );
  });

  // The action button defaults to "Ask" before any typing, so the action and
  // its dropdown are always available.
  it("offers the Ask action with its dropdown before typing", async () => {
    await BrowserTestUtils.waitForMutationCondition(
      inputCta,
      { attributes: true },
      () => inputCta.action == "chat"
    );
    await inputCta.updateComplete;

    const mozButton = inputCta.shadowRoot.querySelector("moz-button");
    Assert.equal(
      mozButton.type,
      "split",
      "Default action should render the split button with a dropdown"
    );
    Assert.ok(
      !mozButton.disabled,
      "Default action button should be enabled before typing"
    );
  });

  it("keeps a manual pick while typing", async () => {
    await typeInSmartbar(browser, "tell me a joke");
    await waitForSmartbarAction(browser, "chat");
    await selectExplicitSmartbarAction(browser, "search");
    await waitForSmartbarAction(browser, "search");

    // Continued typing must not override the locked choice with the live
    // guess.
    await typeInSmartbar(browser, " please");

    Assert.equal(
      smartbar.smartbarAction,
      "search",
      "A manual pick should stay locked while typing"
    );
  });

  // Submitting clears the manual lock and restores the default action, so the
  // bar guesses again from scratch.
  it("resets to the default action after a submit", async () => {
    await stubOpenSERP(browser);
    await typeInSmartbar(browser, "tell me about cats");
    await selectExplicitSmartbarAction(browser, "search");
    await waitForSmartbarAction(browser, "search");

    await submitSmartbar(browser, { action: null });

    await waitForSmartbarAction(browser, "chat");
  });

  // "Go" is blocked while the text isn't URL-shaped: the primary button is
  // inert and submitting does nothing.
  it("blocks Go until the text is a URL", async () => {
    await stubLoadURL(browser, { captureURL: true });
    await typeInSmartbar(browser, "this is not a url");
    await selectExplicitSmartbarAction(browser, "navigate");
    await waitForSmartbarAction(browser, "navigate");
    await BrowserTestUtils.waitForMutationCondition(
      inputCta,
      { attributes: true },
      () => inputCta.hasAttribute("submit-disabled")
    );

    await submitSmartbar(browser, { action: null });

    const blocked = await getStubLoadURLResult(browser);
    Assert.ok(!blocked.called, "Blocked Go submission should do nothing");

    // Replacing the text with a URL clears the guardrail while still locked
    // to Go.
    smartbar.inputField.focus();
    smartbar.setSelectionRange(0, smartbar.value.length);
    EventUtils.sendString("example.com", browser.contentWindow);
    await smartbar.lastQueryContextPromise;

    await BrowserTestUtils.waitForMutationCondition(
      inputCta,
      { attributes: true },
      () =>
        smartbar.smartbarAction == "navigate" &&
        !inputCta.hasAttribute("submit-disabled")
    );
  });

  it("shows search for a search query until it is cleared", async () => {
    const query = "Search for weather";

    await typeInSmartbar(browser, query);

    await TestUtils.waitForCondition(
      () => inputCta.action == "search",
      `The CTA shows search for "${query}"`
    );
    await clearSmartbarByBackspace(browser, smartbar, query.length);
    await TestUtils.waitForCondition(
      () => inputCta.action == "chat",
      `The CTA falls back to chat after clearing "${query}"`
    );
  });

  it("shows chat for a question until it is cleared", async () => {
    const query = "Hello, how are you?";

    await typeInSmartbar(browser, query);

    await TestUtils.waitForCondition(
      () => inputCta.action == "chat",
      `The CTA shows chat for "${query}"`
    );
    await clearSmartbarByBackspace(browser, smartbar, query.length);
    await TestUtils.waitForCondition(
      () => inputCta.action == "chat",
      `The CTA falls back to chat after clearing "${query}"`
    );
  });

  it("shows navigate for a domain until it is cleared", async () => {
    const query = "mozilla.com";

    await typeInSmartbar(browser, query);

    await TestUtils.waitForCondition(
      () => inputCta.action == "navigate",
      `The CTA shows navigate for "${query}"`
    );
    await clearSmartbarByBackspace(browser, smartbar, query.length);
    await TestUtils.waitForCondition(
      () => inputCta.action == "chat",
      `The CTA falls back to chat after clearing "${query}"`
    );
  });

  // The AI chat provider adds no result for a URL, even when it finishes last.
  describe("with a slow AI chat provider", () => {
    let releaseChat;
    let startQuery;

    beforeEach(() => {
      const { UrlbarProviderAiChat } = ChromeUtils.importESModule(
        "moz-src:///browser/components/urlbar/UrlbarProviderAiChat.sys.mjs"
      );
      const { promise: chatReleased, resolve } = Promise.withResolvers();
      releaseChat = resolve;
      const stub = sinon
        .stub(UrlbarProviderAiChat.prototype, "startQuery")
        .callsFake(async function (...args) {
          await chatReleased;
          return stub.wrappedMethod.apply(this, args);
        });
      startQuery = stub;
    });

    afterEach(() => {
      releaseChat?.();
      startQuery?.restore();
      releaseChat = null;
      startQuery = null;
    });

    it("navigates once the chat provider finishes without a result", async () => {
      smartbar.focus();
      EventUtils.sendString("mozilla.com", browser.contentWindow);
      await TestUtils.waitForCondition(() => {
        const row = smartbar.querySelector(".urlbarView-row");
        const result = row && smartbar.view.getResultFromElement(row);
        return result?.heuristic && result.type == UrlbarShared.RESULT_TYPE.URL;
      }, "Wait for the URL heuristic while the chat provider is held");
      Assert.notEqual(
        inputCta.action,
        "navigate",
        "The button waits for the pending chat provider"
      );

      releaseChat();

      await TestUtils.waitForCondition(
        () => inputCta.action == "navigate",
        "The button navigates once the chat provider finishes without a result"
      );
    });
  });

  describe("with a picked engine that is then removed", () => {
    const engineName = "AIWindowFallbackTest";
    let searchExtension;
    let engineId;

    beforeEach(async () => {
      searchExtension = await SearchTestUtils.installSearchExtension(
        {
          name: engineName,
          search_url: "https://example.org/aiwindow-test-serp/",
          search_url_get_params: "?q={searchTerms}",
        },
        { skipUnload: true }
      );
      engineId = SearchService.getEngineByName(engineName).id;
      // A new page lists the engine installed after the outer setup's page.
      ({ browser, smartbar, inputCta } = await openInputCtaTab(win));
    });

    afterEach(async () => {
      await searchExtension?.unload();
      searchExtension = null;
    });

    it("searches with the default engine", async () => {
      await stubOpenSERP(browser);
      await typeInSmartbar(browser, "kittens playing");
      await TestUtils.waitForCondition(
        () => inputCta.searchEngines.some(e => e.name === engineName),
        "Wait for the installed engine in the CTA submenu"
      );
      // Picking the installed engine from "Search with…" locks "search" and
      // remembers this engine by name.
      await selectSmartbarSearchEngine(browser, engineName);
      await waitForSmartbarAction(browser, "search");
      // The CTA icon reflects the picked engine, confirming the selection.
      await TestUtils.waitForCondition(
        () => inputCta.searchEngineInfo?.name === engineName,
        "Wait for the CTA to show the picked engine"
      );
      // Remove the remembered engine before submitting: #submitSearch must
      // fall back to the default engine rather than failing.
      await searchExtension.unload();
      searchExtension = null;

      await submitSmartbar(browser, { useButton: true, action: null });

      const searchResult = await getStubOpenSERPResult(browser);
      Assert.ok(
        searchResult.called,
        "Submitting after the engine vanished should still search"
      );
      Assert.notEqual(
        searchResult.engineId,
        engineId,
        `Should not use the removed engine`
      );
      Assert.equal(
        searchResult.terms,
        "kittens playing",
        `Search terms are correct`
      );
    });
  });

  describe("with a history suggestion", () => {
    const testUrl = "https://example.com/aiwindow-locked-row/";

    beforeEach(async () => {
      await PlacesTestUtils.addVisits([
        { uri: testUrl, title: "AI Window Locked Row Suggestion" },
      ]);
    });

    afterEach(async () => {
      await PlacesUtils.history.clear();
    });

    it("opens a keyboard-selected row over a locked action", async () => {
      // The query stays in "chat" mode (no "search" keyword), with the
      // seeded history visit appearing as a URL row below the heuristic.
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "aiwindow-locked-row")
      );
      await waitForSmartbarAction(browser, "chat");
      // Lock an action that differs from the row: if the lock won, Enter
      // would run a search instead of navigating to the row's URL.
      await selectExplicitSmartbarAction(browser, "search");
      await waitForSmartbarAction(browser, "search");
      await stubLoadURL(browser, { captureURL: true });
      const rowIndex = await TestUtils.waitForCondition(() => {
        const rows = [...smartbar.querySelectorAll(".urlbarView-row")];
        const index = rows.findIndex(row => {
          const res = smartbar.view.getResultFromElement(row);
          return (
            res?.type === UrlbarShared.RESULT_TYPE.URL &&
            res.payload.url === testUrl
          );
        });
        return index === -1 ? false : index;
      }, "Wait for the seeded URL suggestion row");
      // Keyboard-selecting the row sets the value from the result, so it is
      // safe to pick on Enter.
      smartbar.view.selectedRowIndex = rowIndex;
      await TestUtils.waitForCondition(
        () => smartbar.value === testUrl && !smartbar.valueIsTyped,
        "Selecting the row should reflect its value into the input"
      );

      smartbar.inputField.focus();
      EventUtils.synthesizeKey("KEY_Enter", {}, browser.contentWindow);

      const { called, url: loadedUrl } = await getStubLoadURLResult(browser);
      Assert.ok(
        called,
        "A keyboard-selected suggestion row should still navigate over a locked action"
      );
      Assert.equal(
        loadedUrl,
        testUrl,
        "Enter should open the selected row, not run the locked search"
      );
    });
  });

  describe("in the sidebar with a dark theme", () => {
    let pushedPrefs = false;
    let sidebarBrowser;
    let mainButton;

    beforeEach(async () => {
      // A dark palette, so a black icon fill differs from the button text
      // color.
      await SpecialPowers.pushPrefEnv({ set: [["ui.systemUsesDarkTheme", 1]] });
      pushedPrefs = true;
      ({ sidebarBrowser } = await openAIWindowSidebar(win));
    });

    afterEach(async () => {
      if (mainButton) {
        InspectorUtils.removePseudoClassLock(mainButton, ":hover");
        mainButton = null;
      }
      if (sidebarBrowser) {
        sidebarBrowser.browsingContext.forcedColorsOverride = "none";
        sidebarBrowser = null;
      }
      AIWindowUI.closeSidebar(win);
      if (pushedPrefs) {
        await SpecialPowers.popPrefEnv();
        pushedPrefs = false;
      }
    });

    it("fills the compact Ask icon with the text color in forced colors", async () => {
      await typeInSmartbar(sidebarBrowser, "tell me a joke");
      await waitForSmartbarAction(sidebarBrowser, "chat");
      const sidebarCta = BrowserTestUtils.querySelectorDeep(
        sidebarBrowser.contentDocument,
        "input-cta"
      );
      const mozButton = sidebarCta.shadowRoot.querySelector("moz-button");
      await mozButton.updateComplete;
      mainButton = mozButton.shadowRoot.querySelector("#main-button");
      const buttonStyle = sidebarBrowser.contentWindow.getComputedStyle(
        mainButton.querySelector(".button-background")
      );
      Assert.stringContains(
        buttonStyle.backgroundImage,
        "ask-icon.svg",
        "Sanity check: the sidebar shows the compact Ask icon"
      );

      sidebarBrowser.browsingContext.forcedColorsOverride = "active";

      Assert.ok(
        sidebarBrowser.contentWindow.matchMedia("(forced-colors)").matches,
        "Sanity check: forced colors are active"
      );
      Assert.equal(
        buttonStyle.fill,
        buttonStyle.color,
        "The Ask icon uses the button text color"
      );

      InspectorUtils.addPseudoClassLock(mainButton, ":hover");

      Assert.equal(
        buttonStyle.fill,
        buttonStyle.color,
        "The Ask icon uses the button text color on hover"
      );
    });
  });
});

/**
 * Makes a fresh Smart Window page the window's only tab.
 *
 * @param {ChromeWindow} chromeWin
 * @returns {Promise<{browser: MozBrowser, smartbar: Element, inputCta: Element}>}
 */
async function openInputCtaTab(chromeWin) {
  const aiWindow = await openOnlyAIWindowTab(chromeWin);
  const smartbar = await TestUtils.waitForCondition(
    () => aiWindow.smartbar,
    "Wait for the Smartbar"
  );
  return {
    browser: chromeWin.gBrowser.selectedBrowser,
    smartbar,
    inputCta: smartbar.querySelector("input-cta"),
  };
}

/**
 * Selects all of the Smartbar text and deletes it with Backspace.
 *
 * @param {MozBrowser} browser
 * @param {Element} smartbar
 * @param {number} length - The length of the text to delete.
 */
async function clearSmartbarByBackspace(browser, smartbar, length) {
  const emptied = BrowserTestUtils.waitForEvent(smartbar.inputField, "input");
  smartbar.setSelectionRange(0, length);
  EventUtils.sendKey("BACK_SPACE", browser.contentWindow);
  await emptied;
  await smartbar.lastQueryContextPromise;
}

/**
 * Select a search engine from the smartbar CTA "Search with…" submenu.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} [engineName] - The engine to pick. Defaults to the first.
 */
async function selectSmartbarSearchEngine(browser, engineName) {
  const inputCta = BrowserTestUtils.querySelectorDeep(
    browser.contentDocument,
    "input-cta"
  );
  const mozButton = BrowserTestUtils.querySelectorDeep(inputCta, "moz-button");
  const chevronButton = await TestUtils.waitForCondition(
    () => mozButton.shadowRoot.querySelector("#chevron-button"),
    "Wait for the chevron button"
  );
  const [mainPanel, searchSubpanel] =
    inputCta.shadowRoot.querySelectorAll("panel-list");

  const mainShown = BrowserTestUtils.waitForEvent(mainPanel, "shown");
  chevronButton.click();
  await mainShown;
  const subpanelShown = BrowserTestUtils.waitForEvent(searchSubpanel, "shown");
  mainPanel.querySelector('panel-item[icon="search-with"]').click();
  await subpanelShown;

  const engineItem = await TestUtils.waitForCondition(
    () =>
      [...searchSubpanel.querySelectorAll('panel-item[icon="engine"]')].find(
        item => !engineName || item.textContent.includes(engineName)
      ),
    "Wait for the engine in the Search with submenu"
  );
  engineItem.click();
}
