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

add_setup(async function () {
  stubKeywordIntentEngine();
});

describe("Smartbar input CTA", () => {
  const page = useSharedAIWindow();
  let browser;
  let smartbar;
  let inputCta;

  beforeEach(async () => {
    ({ browser, smartbar, inputCta } = await getInputCta(page.browser));
  });

  it("labels Search with the default engine", async () => {
    const searchEngineName = await waitForDisplayedSearchEngine(inputCta);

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
    await waitForChange(
      inputCta.shadowRoot,
      () => inputCta.shadowRoot.querySelector('panel-item[icon="engine"]'),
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
    const query = "Search for the museum opening hours this Saturday";

    // UrlbarProviderAiChat reuses the last intent for a related string within
    // its debounce window, so typing can keep a prefix's intent; search() runs
    // a single query.
    smartbar.search(query);
    await smartbar.lastQueryContextPromise;

    await waitForAttribute(
      inputCta,
      "action",
      () => inputCta.action == "search",
      `The CTA shows search for "${query}"`
    );
    await clearSmartbarByBackspace(browser, smartbar, query.length);
    await waitForAttribute(
      inputCta,
      "action",
      () => inputCta.action == "chat",
      `The CTA falls back to chat after clearing "${query}"`
    );
  });

  it("shows chat for a question until it is cleared", async () => {
    const query = "Can you help me plan a weekend trip?";

    smartbar.search(query);
    const context = await smartbar.lastQueryContextPromise;
    Assert.equal(
      context.searchString,
      query,
      "The query covers the full question"
    );
    Assert.equal(
      context.results[0]?.type,
      UrlbarShared.RESULT_TYPE.AI_CHAT,
      "The question produced a Chat result"
    );
    await inputCta.updateComplete;

    Assert.equal(inputCta.action, "chat", `The CTA shows chat for "${query}"`);
    await clearSmartbarByBackspace(browser, smartbar, query.length);
    await waitForAttribute(
      inputCta,
      "action",
      () => inputCta.action == "chat",
      `The CTA falls back to chat after clearing "${query}"`
    );
  });

  it("shows navigate for a domain until it is cleared", async () => {
    const query = "mozilla.com";

    await typeInSmartbar(browser, query);

    await waitForAttribute(
      inputCta,
      "action",
      () => inputCta.action == "navigate",
      `The CTA shows navigate for "${query}"`
    );
    await clearSmartbarByBackspace(browser, smartbar, query.length);
    await waitForAttribute(
      inputCta,
      "action",
      () => inputCta.action == "chat",
      `The CTA falls back to chat after clearing "${query}"`
    );
  });

  // The AI chat provider adds no result for a URL, even when it finishes last.
  describe("with a slow AI chat provider", () => {
    const sandbox = useSandbox();
    let releaseChat;

    beforeEach(() => {
      const { UrlbarProviderAiChat } = ChromeUtils.importESModule(
        "moz-src:///browser/components/urlbar/UrlbarProviderAiChat.sys.mjs"
      );
      const { promise: chatReleased, resolve } = Promise.withResolvers();
      releaseChat = resolve;
      const startQuery = sandbox
        .stub(UrlbarProviderAiChat.prototype, "startQuery")
        .callsFake(async function (...args) {
          await chatReleased;
          return startQuery.wrappedMethod.apply(this, args);
        });
    });

    afterEach(() => {
      releaseChat?.();
      releaseChat = null;
    });

    it("navigates once the chat provider finishes without a result", async () => {
      smartbar.focus();
      EventUtils.sendString("mozilla.com", browser.contentWindow);
      await waitForChange(
        smartbar.querySelector(".urlbarView-results"),
        () => {
          const row = smartbar.querySelector(".urlbarView-row");
          const result = row && smartbar.view.getResultFromElement(row);
          return (
            result?.heuristic && result.type == UrlbarShared.RESULT_TYPE.URL
          );
        },
        "Wait for the URL heuristic while the chat provider is held"
      );
      Assert.notEqual(
        inputCta.action,
        "navigate",
        "The button waits for the pending chat provider"
      );

      releaseChat();

      await waitForAttribute(
        inputCta,
        "action",
        () => inputCta.action === "navigate",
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
      await openOnlyAIWindowTab(page.win);
      ({ browser, smartbar, inputCta } = await getInputCta(
        page.win.gBrowser.selectedBrowser
      ));
    });

    afterEach(async () => {
      await searchExtension?.unload();
      searchExtension = null;
    });

    it("searches with the default engine", async () => {
      await stubOpenSERP(browser);
      await typeInSmartbar(browser, "kittens playing");
      await waitForChange(
        inputCta.shadowRoot,
        () =>
          [
            ...inputCta.shadowRoot.querySelectorAll(
              'panel-item[icon="engine"]'
            ),
          ].some(item => item.textContent.includes(engineName)),
        "Wait for the installed engine in the CTA submenu"
      );
      // Picking the installed engine from "Search with…" locks "search" and
      // remembers this engine by name.
      await selectSmartbarSearchEngine(browser, engineName);
      await waitForSmartbarAction(browser, "search");
      // The CTA icon reflects the picked engine, confirming the selection.
      await waitForDisplayedSearchEngine(inputCta, engineName);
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
      const row = await waitForChange(
        smartbar.querySelector(".urlbarView-results"),
        () =>
          [...smartbar.querySelectorAll(".urlbarView-row")].find(resultRow => {
            const result = smartbar.view.getResultFromElement(resultRow);
            return (
              result?.type === UrlbarShared.RESULT_TYPE.URL &&
              result.payload.url === testUrl
            );
          }),
        "Wait for the seeded URL suggestion row"
      );
      const rowIndex = [
        ...smartbar.querySelectorAll(".urlbarView-row"),
      ].indexOf(row);
      // Keyboard-selecting the row sets the value from the result, so it is
      // safe to pick on Enter.
      smartbar.view.selectedRowIndex = rowIndex;
      Assert.equal(
        smartbar.value,
        testUrl,
        "The input reflects the selected URL"
      );
      Assert.ok(
        !smartbar.valueIsTyped,
        "The selected value is not typed input"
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
    // A dark palette, so a black icon fill differs from the button text
    // color.
    usePrefs([["ui.systemUsesDarkTheme", 1]]);
    let sidebarBrowser;
    let mainButton;

    beforeEach(async () => {
      ({ sidebarBrowser } = await openAIWindowSidebar(page.win));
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
      AIWindowUI.closeSidebar(page.win);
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
 * Waits for a Smart Window page's Smartbar.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<{browser: MozBrowser, smartbar: Element, inputCta: Element}>}
 */
async function getInputCta(browser) {
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const inputCta = smartbar.querySelector("input-cta");
  await inputCta.updateComplete;
  return { browser, smartbar, inputCta };
}

/**
 * @param {Element} inputCta - The Smartbar CTA showing the search engine.
 * @param {string} [expectedName] - The selected engine's name, if specified.
 * @returns {Promise<string>} The displayed search engine name.
 */
function waitForDisplayedSearchEngine(inputCta, expectedName) {
  const { shadowRoot } = inputCta;
  return waitForChange(
    shadowRoot,
    () => {
      const label = shadowRoot.querySelector('panel-item[icon="search"]');
      const { searchEngineName } = JSON.parse(
        label?.getAttribute("data-l10n-args") ?? "{}"
      );
      return (
        searchEngineName &&
        (!expectedName || searchEngineName === expectedName) &&
        searchEngineName
      );
    },
    "The CTA reflects its search engine in the menu"
  );
}

/**
 * Selects all of the Smartbar text and deletes it with Backspace.
 *
 * @param {MozBrowser} browser
 * @param {Element} smartbar
 * @param {number} length - The length of the text to delete.
 */
async function clearSmartbarByBackspace(browser, smartbar, length) {
  if (!browser.contentDocument.hasFocus()) {
    await SimpleTest.promiseFocus(browser);
  }
  smartbar.inputField.focus();
  const emptied = BrowserTestUtils.waitForEvent(smartbar.inputField, "input");
  smartbar.setSelectionRange(0, length);
  EventUtils.sendKey("BACK_SPACE", browser.contentWindow);
  await emptied;
  Assert.equal(smartbar.value, "", "Backspace cleared the Smartbar");
  await smartbar.lastQueryContextPromise;
}

/**
 * Select a search engine from the smartbar CTA "Search with…" submenu.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {string} [engineName] - The engine to pick. Defaults to the first.
 */
async function selectSmartbarSearchEngine(browser, engineName) {
  const { inputCta } = await getInputCta(browser);
  const mozButton = inputCta.shadowRoot.querySelector("moz-button");
  await mozButton.updateComplete;
  const chevronButton = mozButton.shadowRoot.querySelector("#chevron-button");
  const [mainPanel, searchSubpanel] =
    inputCta.shadowRoot.querySelectorAll("panel-list");

  const mainShown = BrowserTestUtils.waitForEvent(mainPanel, "shown");
  chevronButton.click();
  await mainShown;
  const subpanelShown = BrowserTestUtils.waitForEvent(searchSubpanel, "shown");
  mainPanel.querySelector('panel-item[icon="search-with"]').click();
  await subpanelShown;

  const find = () =>
    [...searchSubpanel.querySelectorAll('panel-item[icon="engine"]')].find(
      item => !engineName || item.textContent.includes(engineName)
    );
  await BrowserTestUtils.waitForMutationCondition(
    searchSubpanel,
    { childList: true, subtree: true, characterData: true },
    find
  );
  const engineItem = find();
  engineItem.click();
}
