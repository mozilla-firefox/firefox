/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AITab ToolUI navigation", () => {
  const context = useAITabToolUIWindow();
  let chatTab;
  let viewerURL;
  let initialTabCount;

  beforeEach(async () => {
    const { win, engine } = context;
    const generationRequest = await startAITabGeneration(win, engine);
    generationRequest.respond(JSON.stringify(SURFACE));
    chatTab = win.gBrowser.selectedTab;
    await waitForAITabCardState(chatTab.linkedBrowser, STATE_CHOOSE);
    const conversation = getChatConversation(chatTab.linkedBrowser);
    const [page] = await AITabStore.getAITabPagesByConvId(conversation.id);
    viewerURL = `about:smartpage?page=${page.slug}`;
    initialTabCount = win.gBrowser.tabs.length;
  });

  it("opens the stored page in the current tab from Open here", async () => {
    const { win } = context;
    const loaded = BrowserTestUtils.browserLoaded(
      chatTab.linkedBrowser,
      false,
      viewerURL
    );

    await clickReadyAITabAction(chatTab.linkedBrowser, OPEN_HERE_BUTTON_INDEX);
    await loaded;
    await waitForAITabHeading(chatTab, "Lisbon hotels");

    Assert.equal(win.gBrowser.tabs.length, initialTabCount);
    Assert.equal(win.gBrowser.selectedTab, chatTab);
    Assert.equal(chatTab.linkedBrowser.currentURI.spec, viewerURL);
  });

  it("opens the stored page in a new tab from Open in new tab", async () => {
    const { win } = context;
    const unrelatedTab = BrowserTestUtils.addTab(win.gBrowser, "about:blank", {
      index: Array.from(win.gBrowser.tabs).indexOf(chatTab) + 1,
    });
    const newTab = await openInNewTab(chatTab, viewerURL);

    Assert.equal(win.gBrowser.tabs.length, initialTabCount + 2);
    Assert.notEqual(newTab, chatTab);
    Assert.equal(win.gBrowser.selectedTab, newTab);
    Assert.equal(newTab.linkedBrowser.currentURI.spec, viewerURL);
    const tabs = Array.from(win.gBrowser.tabs);
    Assert.equal(
      tabs.indexOf(newTab),
      tabs.indexOf(chatTab) + 1,
      "The generated page opens immediately after the chat tab"
    );
    Assert.equal(
      tabs.indexOf(unrelatedTab),
      tabs.indexOf(newTab) + 1,
      "The unrelated tab remains after the generated page"
    );
  });

  it("opens a new tab from the completed title when the page is closed", async () => {
    const { win } = context;
    const pageTab = await openInNewTab(chatTab, viewerURL);

    await BrowserTestUtils.switchTab(win.gBrowser, chatTab);
    await waitForAITabCardState(chatTab.linkedBrowser, STATE_COMPLETE);
    BrowserTestUtils.removeTab(pageTab, { skipSessionStore: true });

    const reopened = BrowserTestUtils.waitForNewTab(
      win.gBrowser,
      viewerURL,
      true
    );
    await clickCompletedAITabTitle(chatTab.linkedBrowser);
    const newTab = await reopened;
    await waitForAITabHeading(newTab, "Lisbon hotels");

    Assert.equal(win.gBrowser.tabs.length, initialTabCount + 1);
    Assert.equal(win.gBrowser.selectedTab, newTab);
  });

  it("focuses the matching tab from the completed title when the page is open", async () => {
    const { win } = context;
    const pageTab = await openInNewTab(chatTab, viewerURL);

    await BrowserTestUtils.switchTab(win.gBrowser, chatTab);
    await waitForAITabCardState(chatTab.linkedBrowser, STATE_COMPLETE);
    const selected = BrowserTestUtils.waitForEvent(
      win.gBrowser.tabContainer,
      "TabSelect",
      false,
      event => event.target === pageTab
    );

    await clickCompletedAITabTitle(chatTab.linkedBrowser);
    await selected;

    Assert.equal(
      win.gBrowser.tabs.length,
      initialTabCount + 1,
      "No duplicate page tab is opened"
    );
    Assert.equal(
      win.gBrowser.selectedTab,
      pageTab,
      "The existing tab is focused"
    );
  });
});

const OPEN_HERE_BUTTON_INDEX = 0;
const OPEN_NEW_TAB_BUTTON_INDEX = 1;

/**
 * Opens the generated page and waits for its stored content to render.
 *
 * @param {MozTabbrowserTab} chatTab - The tab containing the card.
 * @param {string} viewerURL - The generated page URL.
 * @returns {Promise<MozTabbrowserTab>} The new page tab.
 */
async function openInNewTab(chatTab, viewerURL) {
  const opened = BrowserTestUtils.waitForNewTab(
    chatTab.documentGlobal.gBrowser,
    viewerURL,
    true
  );
  await clickReadyAITabAction(chatTab.linkedBrowser, OPEN_NEW_TAB_BUTTON_INDEX);
  const tab = await opened;
  await waitForAITabHeading(tab, "Lisbon hotels");
  return tab;
}

/**
 * Clicks one of the ready AITab card's buttons, letting the chat handle the
 * open request.
 *
 * @param {MozBrowser} browser - The browser hosting the ai-window.
 * @param {number} buttonIndex - The index of the card button to click.
 */
async function clickReadyAITabAction(browser, buttonIndex) {
  const chatBrowser = await getAichatBrowser(browser);
  await SpecialPowers.spawn(chatBrowser, [buttonIndex], index => {
    const chatContent = content.document.querySelector("ai-chat-content");
    const card = chatContent.shadowRoot.querySelector("aitab-tool-ui");
    const button = card.shadowRoot.querySelectorAll("moz-button")[index];
    button.click();
  });
}
