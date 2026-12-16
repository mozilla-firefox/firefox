/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * The tool broker decides which tools a chat turn can offer and run, with only
 * the model mocked.
 */

const { GeneratePageTool } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/GeneratePageTool.sys.mjs"
);

const AITAB_ENABLED_PREF = "browser.smartwindow.aitab.enabled";
const AITAB_REGIONS_PREF = "browser.smartwindow.aitab.supportedRegions";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["dom.security.https_first", false],
      ["places.semanticHistory.smartwindow.featureGate", false],
    ],
  });
});

describe("chat tool broker", () => {
  let context;

  beforeEach(async () => {
    context = await setupToolBrokerTest();
  });

  afterEach(async () => {
    await cleanupToolBrokerTest(context);
    context = null;
    Services.prefs.clearUserPref(AITAB_ENABLED_PREF);
    Services.prefs.clearUserPref(AITAB_REGIONS_PREF);
  });

  it("offers generate_page while AI tabs are available", async () => {
    setAITabAvailable(true);

    await sendChatMessage(context, "Make me a page");

    const { request } = await context.mockEngineManager.captureRequest({
      purpose: "chat",
    });
    Assert.ok(
      offeredToolNames(request).includes(GeneratePageTool.name),
      "generate_page is offered to the model"
    );
  });

  it("does not offer generate_page while AI tabs are unavailable", async () => {
    setAITabAvailable(false);

    await sendChatMessage(context, "Make me a page");

    const { request } = await context.mockEngineManager.captureRequest({
      purpose: "chat",
    });
    const offered = offeredToolNames(request);
    Assert.ok(
      !offered.includes(GeneratePageTool.name),
      "generate_page is not offered to the model"
    );
    Assert.ok(
      offered.includes(GetOpenTabsTool.name),
      "Available tools are still offered"
    );
  });

  it("refuses a call to a tool it did not offer", async () => {
    setAITabAvailable(false);
    const { mockEngineManager, win } = context;
    const tabCount = win.gBrowser.tabs.length;
    const conversation = await sendChatMessage(context, "Make me a page");

    const callId = await mockEngineManager.respondToWithToolCall({
      toolName: GeneratePageTool.name,
      toolParams: { prompt: "A page about cats" },
    });

    const toolMessage = await TestUtils.waitForCondition(
      () =>
        conversation.messages.find(
          message =>
            message.role === MESSAGE_ROLE.TOOL &&
            message.content.tool_call_id === callId &&
            !message.content.body?.pending
        ),
      "The generate_page call gets a result"
    );
    Assert.stringContains(
      toolMessage.content.body.error,
      `No such tool: ${GeneratePageTool.name}`,
      "The call is refused"
    );
    const { request, respond } = await mockEngineManager.captureRequest({
      purpose: "chat",
    });
    Assert.stringContains(
      JSON.stringify(request.args),
      `No such tool: ${GeneratePageTool.name}`,
      "The model is told the call was refused"
    );

    const answer = "I can't make pages right now.";
    respond(answer);

    await TestUtils.waitForCondition(
      () =>
        conversation.messages.some(
          message =>
            message.role === MESSAGE_ROLE.ASSISTANT &&
            message.content?.type === "text" &&
            message.content.body === answer
        ),
      "The turn completes with the model's answer"
    );
    Assert.equal(win.gBrowser.tabs.length, tabCount, "No AI tab is opened");
  });

  it("runs a call to an offered tool and returns its result", async () => {
    const { mockEngineManager, openTab } = context;
    const conversation = await sendChatMessage(context, "What tabs are open?");

    await mockEngineManager.respondToWithToolCall({
      toolName: GetOpenTabsTool.name,
      toolParams: {},
    });

    const { request } = await mockEngineManager.captureRequest({
      purpose: "chat",
    });
    const token = conversation.urlToToken.get(openTab.url);
    Assert.ok(
      token && JSON.stringify(request.args).includes(token),
      "The open tab from get_open_tabs reaches the model"
    );
  });
});

/**
 * Opens a Smart Window with the model mocked, and a served tab besides the
 * chat tab, which stays selected.
 */
async function setupToolBrokerTest() {
  const mockEngineManager = new MockEngineManager();
  const win = await openAIWindow();
  const chatTab = win.gBrowser.selectedTab;
  const server = await MLTestUtils.serveSharedHTMLInTab({
    browser: win.gBrowser,
  });
  const openTab = await server.openTab({ title: "Brokered tab" });
  win.gBrowser.selectedTab = chatTab;
  return { mockEngineManager, win, chatTab, server, openTab };
}

/**
 * Tears down whatever `setupToolBrokerTest` got to set up.
 *
 * @param {?object} context
 */
async function cleanupToolBrokerTest(context) {
  if (!context) {
    return;
  }
  await context.mockEngineManager.cleanupMocks();
  await context.server.cleanup();
  await BrowserTestUtils.closeWindow(context.win);
}

/**
 * @param {boolean} available
 */
function setAITabAvailable(available) {
  Services.prefs.setBoolPref(AITAB_ENABLED_PREF, available);
  Services.prefs.setStringPref(AITAB_REGIONS_PREF, '[["*",["*"]]]');
}

/**
 * Sends a chat message from the Smartbar of the chat tab.
 *
 * @param {object} context
 * @param {string} text
 * @returns {Promise<ChatConversation>}
 */
async function sendChatMessage(context, text) {
  const browser = context.chatTab.linkedBrowser;
  await typeInSmartbar(browser, text);
  await submitSmartbar(browser);
  return TestUtils.waitForCondition(
    () => AIWindow.getActiveConversation(context.win),
    "The conversation is created"
  );
}

/**
 * @param {object} request - A chat request captured from the mocked model.
 * @returns {Array<string>}
 */
function offeredToolNames(request) {
  return request.tools.map(tool => tool.function.name);
}
