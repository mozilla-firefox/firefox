/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for Smartbar context chip header functionality.
 *
 * These tests verify the context chip header: the implicit current-tab chip,
 * adding/removing chips via the "+" button, and clearing chips on chat submit.
 */

"use strict";

const DEFAULT_PROVIDER_STUB_RETURN = [
  {
    url: "https://example.com/1",
    title: "Page 1",
    icon: "",
    type: MENTION_TYPE.TAB_OPEN,
    timestamp: Date.now(),
  },
  {
    url: "https://example.com/2",
    title: "Page 2",
    icon: "",
    type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
    timestamp: Date.now(),
  },
  {
    url: "https://example.com/3",
    title: "Page 3",
    icon: "",
    type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
    timestamp: Date.now() - 1000,
  },
  {
    url: "https://example.com/4",
    title: "Page 4",
    icon: "",
    type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
    timestamp: Date.now() - 2000,
  },
];

let win;
let mockEngine;

add_setup(async function () {
  const providerStub = sinon.stub(
    SmartbarMentionsPanelSearch.prototype,
    "startQuery"
  );
  providerStub.returns(DEFAULT_PROVIDER_STUB_RETURN);
  registerCleanupFunction(() => {
    providerStub.restore();
  });

  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar context chips in the full page", () => {
  let smartbar;
  let chipContainer;

  beforeEach(async () => {
    mockEngine = new MockEngineManager();
    smartbar = await openOnlyAIWindowSmartbar(win);
    chipContainer = smartbar.querySelector(".smartbar-context-chips-header");
  });

  afterEach(async () => {
    await mockEngine.cleanupMocks();
  });

  it("shows no default chip", () => {
    Assert.equal(
      chipContainer.websites.length,
      0,
      "No default context mention should be in smartbar header in fullpage mode"
    );
  });

  it("adds a tab picked from the + button", async () => {
    await addFirstPanelTab(smartbar);

    Assert.equal(
      chipContainer.websites.length,
      1,
      "Context mention should be added to smartbar header in fullpage mode"
    );
  });

  describe("with a tab group", () => {
    let groupedTab;
    let group;

    beforeEach(async () => {
      groupedTab = BrowserTestUtils.addTab(
        win.gBrowser,
        "https://example.com/grouped"
      );
      await BrowserTestUtils.browserLoaded(groupedTab.linkedBrowser);
      group = win.gBrowser.addTabGroup([groupedTab], {
        label: "Trip planning",
        color: "blue",
      });
    });

    afterEach(() => {
      BrowserTestUtils.removeTab(groupedTab, { skipSessionStore: true });
    });

    it("adds the tab group picked from the + button", async () => {
      clickContextButton(smartbar);

      await clickPanelItem(smartbar, ".panel-tab-group-item panel-item");

      Assert.equal(
        chipContainer.websites.length,
        1,
        "Selecting a tab group from the + menu adds one context chip"
      );
      const [{ type, groupId, label, color, url }] = chipContainer.websites;
      Assert.deepEqual(
        { type, groupId, label, color, url },
        {
          type: "tabGroup",
          groupId: group.id,
          label: "Trip planning",
          color: "blue",
          url: undefined,
        },
        "The chip is a tab group chip identified by its group ID, with no URL"
      );
    });
  });

  it("does not add the same tab twice", () => {
    const mention = {
      type: "tab",
      url: "https://example.com/1",
      label: "Page 1",
    };
    smartbar.addContextMention(mention);

    smartbar.addContextMention(mention);

    Assert.equal(
      chipContainer.websites.length,
      1,
      "Duplicate context mention should not be added to smartbar header"
    );
  });

  it("removes a chip with its remove button", async () => {
    smartbar.addContextMention({
      type: "tab",
      url: "https://example.com/",
      label: "Removable Page",
    });
    Assert.equal(
      chipContainer.websites.length,
      1,
      "Should have context mention in smartbar header"
    );
    await BrowserTestUtils.waitForMutationCondition(
      chipContainer.shadowRoot,
      { childList: true, subtree: true },
      () => chipContainer.shadowRoot.querySelector("smartwindow-chip")
    );
    const websiteChip =
      chipContainer.shadowRoot.querySelector("smartwindow-chip");

    websiteChip.shadowRoot.querySelector(".chip-remove").click();

    Assert.equal(
      chipContainer.websites.length,
      0,
      "Context mention should be removed from smartbar header"
    );
  });

  it("adds no chip for an inline @mention", async () => {
    const browser = win.gBrowser.selectedBrowser;

    await insertInlineMention(browser);

    const chips = await getSmartbarContextChips(browser);
    Assert.equal(
      chips.length,
      0,
      "Inline @mention should not create a context chip in the smartbar header"
    );
  });

  it("clears the chips after a chat submit", async () => {
    const browser = win.gBrowser.selectedBrowser;
    smartbar.addContextMention({
      type: "tab",
      url: "https://example.com/1",
      label: "Page 1",
    });
    Assert.equal(
      chipContainer.websites.length,
      1,
      "Should have one context mention before submit"
    );
    await typeInSmartbar(browser, "tell me a joke");

    await submitSmartbar(browser);

    const chipsAfterSubmit = await waitForSmartbarCleared(browser);
    Assert.equal(
      chipsAfterSubmit.websites.length,
      0,
      "Context mentions should be cleared after chat submit"
    );
  });

  it("shows the current tab in sidebar mode", async () => {
    // TODO (Bug 2017728): Update this test to open the sidebar via AIWindowUI.openSidebar()
    smartbar.isSidebarMode = true;

    Assert.ok(chipContainer, "Website chip container exists");
    await TestUtils.waitForCondition(
      () => chipContainer.websites?.length === 1,
      "Wait for the default chip"
    );
    Assert.equal(
      chipContainer.websites[0].url,
      "chrome://browser/content/aiwindow/aiWindow.html",
      "Default chip url matches current tab URL"
    );
  });
});

describe("Smartbar context chips in the sidebar", () => {
  let sidebarBrowser;
  let smartbar;
  let chipContainer;

  beforeEach(async () => {
    mockEngine = new MockEngineManager();
    await openOnlyAIWindowTab(win);
    ({ sidebarBrowser } = await openAIWindowSidebar(win, "about:blank"));
    smartbar = await TestUtils.waitForCondition(
      () => sidebarBrowser.contentDocument.querySelector("ai-window")?.smartbar,
      "Sidebar smartbar should be loaded"
    );
    chipContainer = smartbar.querySelector(".smartbar-context-chips-header");
    await TestUtils.waitForCondition(
      () => chipContainer.websites?.length === 1,
      "Wait for the implicit current-tab chip"
    );
  });

  afterEach(async () => {
    await mockEngine.cleanupMocks();
  });

  it("adds a tab picked from the + button next to the current tab", async () => {
    Assert.equal(
      chipContainer.websites.length,
      1,
      "Should have default tab mention in smartbar header in sidebar mode"
    );

    await addFirstPanelTab(smartbar);

    Assert.equal(
      chipContainer.websites.length,
      2,
      "Context mention should be added to smartbar header in sidebar mode"
    );
  });

  it("keeps only the implicit chip after a chat submit", async () => {
    const implicitUrl = chipContainer.websites[0].url;
    smartbar.addContextMention({
      type: "tab",
      url: "https://example.com/1",
      label: "Page 1",
    });
    Assert.equal(
      chipContainer.websites.length,
      2,
      "Should have implicit chip plus one explicit chip"
    );
    await typeInSmartbar(sidebarBrowser, "tell me a joke");

    await submitSmartbar(sidebarBrowser);

    const chipsAfterSubmit = await waitForSmartbarCleared(sidebarBrowser);
    Assert.equal(
      chipsAfterSubmit.websites.length,
      1,
      "Only the implicit chip should remain after chat submit"
    );
    Assert.equal(
      chipsAfterSubmit.websites[0].url,
      implicitUrl,
      "Remaining chip should be the implicit current-tab chip"
    );
  });

  it("keeps a removed implicit chip removed after a chat submit", async () => {
    smartbar.removeContextMention(chipContainer.websites[0].url);
    Assert.equal(
      chipContainer.websites.length,
      0,
      "Implicit chip should be removed"
    );
    await typeInSmartbar(sidebarBrowser, "tell me a joke");

    await submitSmartbar(sidebarBrowser);

    const chipsAfterSubmit = await waitForSmartbarCleared(sidebarBrowser);
    Assert.equal(
      chipsAfterSubmit.websites.length,
      0,
      "Implicit chip should stay removed after chat submit"
    );
  });
});

/**
 * Clicks the Smartbar's "+" context button, which opens the mentions panel.
 *
 * @param {Element} smartbar
 */
function clickContextButton(smartbar) {
  smartbar
    .querySelector("context-icon-button")
    .shadowRoot.querySelector("moz-button")
    .click();
}

/**
 * Waits for the Smartbar's mentions panel to show an item and clicks it.
 *
 * @param {Element} smartbar
 * @param {string} selector - Item selector within the panel list's shadow root
 */
async function clickPanelItem(smartbar, selector) {
  const shadow = smartbar.querySelector("smartwindow-panel-list").shadowRoot;
  await BrowserTestUtils.waitForMutationCondition(
    shadow,
    { childList: true, subtree: true },
    () => shadow.querySelector(selector)
  );
  shadow.querySelector(selector).click();
}

/**
 * Adds the first tab the "+" context button offers.
 *
 * @param {Element} smartbar
 */
async function addFirstPanelTab(smartbar) {
  clickContextButton(smartbar);
  await clickPanelItem(
    smartbar,
    "panel-list panel-item:not(.panel-section-header)"
  );
}

/**
 * Waits for a submit to commit, which empties the Smartbar.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window
 * @returns {Promise<Element>} The Smartbar's context chips header.
 */
async function waitForSmartbarCleared(browser) {
  const aiWindow = browser.contentDocument.querySelector("ai-window");
  await TestUtils.waitForCondition(
    () => aiWindow.smartbar?.value === "",
    "Wait for the Smartbar to clear after submit"
  );
  return aiWindow.smartbar.querySelector(".smartbar-context-chips-header");
}
