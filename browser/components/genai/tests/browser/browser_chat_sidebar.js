/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

ChromeUtils.defineESModuleGetters(this, {
  PlacesTestUtils: "resource://testing-common/PlacesTestUtils.sys.mjs",
});

// Used in multiple tests for loading a page in the sidebar
const TEST_CHAT_PROVIDER_URL = "http://mochi.test:8888/";

registerCleanupFunction(async () => {
  Services.prefs.clearUserPref("sidebar.old-sidebar.has-used");
});

/**
 * Check that chat sidebar renders
 */
add_task(async function test_sidebar_render() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.ml.chat.provider", TEST_CHAT_PROVIDER_URL],
      ["browser.ml.chat.page", false],
    ],
  });

  await SidebarController.show("viewGenaiChatSidebar");

  const { document, getComputedStyle } =
    SidebarController.browser.contentWindow;

  const provider = document.getElementById("provider");

  Assert.ok(provider, "Rendered provider select");

  const summarizeBtnContainer = document.getElementById(
    "summarize-btn-container"
  );
  Assert.equal(
    getComputedStyle(summarizeBtnContainer).display,
    "none",
    "Button container set hidden"
  );

  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.chat.page", true]],
  });

  await TestUtils.waitForCondition(
    () => getComputedStyle(summarizeBtnContainer).display != "none",
    "Button container changed by css"
  );

  Assert.notEqual(
    getComputedStyle(summarizeBtnContainer).display,
    "none",
    "Button container set not hidden"
  );

  await SidebarController.hide();
});

/**
 * Check that chat sidebar renders providers
 */
add_task(async function test_sidebar_providers() {
  const countVisible = () =>
    [
      ...SidebarController.browser.contentWindow.document.getElementById(
        "provider"
      ).options,
    ].filter(option => !option.hidden && option.value).length;

  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.chat.provider", ""]],
  });
  await SidebarController.show("viewGenaiChatSidebar");

  const origCount = countVisible();
  Assert.equal(origCount, 5, "Rendered expected number of provider options");

  await SidebarController.hide();
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.chat.hideLocalhost", false]],
  });
  await SidebarController.show("viewGenaiChatSidebar");

  Assert.equal(countVisible(), origCount + 1, "Added localhost option");

  await SidebarController.hide();
});

/**
 * Check that onboarding renders
 */
add_task(async function test_sidebar_onboarding() {
  Services.fog.testResetFOG();
  await SidebarController.show("viewGenaiChatSidebar");

  const win = SidebarController.browser.contentWindow;
  const { document, browserPromise } = win;
  const label = await TestUtils.waitForCondition(() =>
    document.querySelector("label:has(.localhost)")
  );
  Assert.ok(label, "Got a provider");
  Assert.equal(
    document.querySelectorAll(
      '[data-l10n-id="genai-onboarding-choose-header"]:not(legend)'
    ).length,
    1,
    "Choose header is shown visibly only once"
  );
  const legend = document.querySelector("fieldset legend");
  Assert.ok(legend, "Provider choices have a legend");
  const chooseHeader = await document.l10n.formatValue(
    "genai-onboarding-choose-header"
  );
  await BrowserTestUtils.waitForMutationCondition(
    legend,
    { childList: true, characterData: true, subtree: true },
    () => legend.textContent == chooseHeader
  );
  Assert.equal(
    legend.textContent,
    chooseHeader,
    "Provider choices are labelled by the sr-only legend"
  );
  const header = document.getElementById("header");
  const browserContainer = document.getElementById("browser-container");
  Assert.ok(header.inert, "Header is inert during onboarding");
  Assert.ok(
    browserContainer.inert,
    "Provider frame is inert during onboarding"
  );
  let events =
    Glean.genaiChatbot.onboardingProviderChoiceDisplayed.testGetValue();
  Assert.equal(events.length, 1, "Displayed onboarding once");
  Assert.equal(events[0].extra.provider, "none", "Opened with no provider");
  Assert.equal(events[0].extra.step, "1", "First step");
  const browser = await browserPromise;
  Assert.ok(browser.hasAttribute("maychangeremoteness"), "Supports fission");
  Assert.equal(browser.currentURI.spec, "about:blank", "Nothing loaded yet");

  label.click();

  await TestUtils.waitForCondition(
    () => browser.currentURI.spec != "about:blank",
    "Should have previewed provider"
  );

  const link = await TestUtils.waitForCondition(() =>
    document.querySelector(".link-paragraph a")
  );
  const expectedURL = link.href;

  const sandbox = sinon.createSandbox();
  const stub = sandbox.stub(win, "openLink");

  link.click();

  Assert.ok(stub.calledOnce, "openLink should call once");
  Assert.equal(stub.firstCall.args[0], expectedURL);

  sandbox.restore();

  const pickButton = await TestUtils.waitForCondition(() =>
    document.querySelector(".chat_pick .primary:not([disabled])")
  );
  Assert.ok(pickButton, "Got button to activate provider");
  events = Glean.genaiChatbot.onboardingProviderSelection.testGetValue();
  Assert.equal(events.length, 1, "Selected one provider");
  Assert.equal(events[0].extra.provider, "localhost", "Picked localhost");
  Assert.equal(events[0].extra.step, "1", "First step");

  pickButton.click();

  Assert.equal(
    Services.prefs.getStringPref("browser.ml.chat.provider"),
    "http://localhost:8080",
    "Provider pref changed during onboarding"
  );

  const noOnboarding = await TestUtils.waitForCondition(
    () => !document.getElementById("multi-stage-message-root")
  );
  Assert.ok(noOnboarding, "Onboarding container went away");
  Assert.ok(!header.inert, "Header is not inert after onboarding");
  Assert.ok(
    !browserContainer.inert,
    "Provider frame is not inert after onboarding"
  );

  events = Glean.genaiChatbot.onboardingFinish.testGetValue();
  Assert.equal(events.length, 1, "Finished once");
  Assert.equal(
    events[0].extra.provider,
    "localhost",
    "Finished with localhost"
  );
  Assert.equal(events[0].extra.step, "1", "First step");

  Services.prefs.clearUserPref("browser.ml.chat.provider");
  await SidebarController.hide();
});

add_task(async function test_switch_from_chat_onboarding() {
  // Bug 2076296 - Ensure that the revamped sidebar switcher works during onboarding.
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.revamp", true],
      ["sidebar.verticalTabs", false],
      ["sidebar.visibility", "hide-launcher"],
      ["sidebar.main.tools", "aichat,history"],
      ["browser.ml.chat.provider", ""],
    ],
  });

  await SidebarTestUtils.showPanel(window, "viewGenaiChatSidebar");
  const { contentDocument, contentWindow } = SidebarController.browser;
  const isFocused = () =>
    contentDocument
      .getElementById("multi-stage-message-root")
      ?.contains(contentDocument.activeElement);
  if (!isFocused()) {
    await BrowserTestUtils.waitForEvent(
      contentWindow,
      "focusin",
      false,
      isFocused
    );
  }
  const { switcher } = SidebarController.panelHeader;
  Assert.ok(BrowserTestUtils.isVisible(switcher), "Panel switcher is visible");

  const listShown = BrowserTestUtils.waitForEvent(switcher.panelList, "shown");
  EventUtils.synthesizeMouseAtCenter(switcher.button, {}, window);
  await listShown;

  const { label } = (await SidebarController.getRevampSwitcherItems()).find(
    ({ view }) => view === "viewHistorySidebar"
  );
  const historyItem = [...switcher.panelItems].find(({ textContent }) =>
    textContent.includes(label)
  );
  Assert.ok(historyItem, "History is available in the switcher");
  const sidebarShown = BrowserTestUtils.waitForEvent(window, "SidebarShown");
  EventUtils.synthesizeMouseAtCenter(historyItem, {}, window);
  await sidebarShown;
  Assert.equal(
    SidebarController.currentID,
    "viewHistorySidebar",
    "History panel opened from chatbot onboarding"
  );

  SidebarTestUtils.closePanel(window);
  await SpecialPowers.popPrefEnv();
});

/**
 * Check that custom onboarding can be configured
 */
add_task(async function test_custom_onboarding() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "browser.ml.chat.onboarding.config",
        JSON.stringify({
          screens: [
            {
              content: {
                secondary_button: {
                  label: "custom",
                  action: { type: "chatbot:support" },
                },
              },
            },
          ],
        }),
      ],
    ],
  });
  await SidebarController.show("viewGenaiChatSidebar");
  const { document } = SidebarController.browser.contentWindow;
  const button = await TestUtils.waitForCondition(() =>
    document.querySelector(".secondary")
  );

  Assert.equal(button.textContent, "custom", "Custom button label");

  const loaded = BrowserTestUtils.firstBrowserLoaded(window, false);
  button.click();
  await loaded;
  const tab = gBrowser.selectedTab;

  Assert.equal(
    tab.linkedBrowser.currentURI.spec,
    "http://127.0.0.1:8888/support-dummy/ai-chatbot",
    "Custom support action opened tab"
  );

  BrowserTestUtils.removeTab(tab);
  await SidebarController.hide();
});

/**
 * Check that more options menu renders
 */
add_task(async function test_sidebar_menu() {
  Services.fog.testResetFOG();
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.chat.provider", "http://mochi.test:8888"]],
  });

  await SidebarController.show("viewGenaiChatSidebar");

  const button =
    SidebarController.browser.contentWindow.document.getElementById(
      "header-more"
    );
  Assert.ok(button, "Rendered more menu button");

  button.click();
  const popup = await TestUtils.waitForCondition(() =>
    document.getElementById("chatbot-menupopup")
  );
  await BrowserTestUtils.waitForPopupEvent(popup, "shown");

  Assert.ok(popup, "Menu popup created");
  let items = popup.querySelectorAll("menuitem");
  Assert.equal(items.length, 4, "Items added to menu");
  Assert.ok(items[1].hasAttribute("checked"), "Shortcuts shown");
  Assert.ok(!items[2].hasAttribute("checked"), "Shortcuts not hidden");
  let events = Glean.genaiChatbot.sidebarMoreMenuDisplay.testGetValue();
  Assert.equal(events.length, 1, "Displayed menu once");
  Assert.equal(
    events[0].extra.provider,
    "custom",
    "Opened with custom provider"
  );

  // Disable shortcuts via menu
  await BrowserTestUtils.activateMenuItem(items[2]);

  Services.prefs.clearUserPref("browser.ml.chat.provider");
  button.click();
  await BrowserTestUtils.waitForPopupEvent(popup, "shown");

  items = popup.querySelectorAll("menuitem");
  Assert.ok(!items[1].hasAttribute("checked"), "Shortcuts not shown");
  Assert.ok(items[2].hasAttribute("checked"), "Shortcuts hidden");
  events = Glean.genaiChatbot.sidebarMoreMenuClick.testGetValue();
  Assert.equal(events.length, 1, "Clicked menu once");
  Assert.equal(
    events[0].extra.action,
    "hide_shortcuts",
    "Hide shortcuts clicked"
  );
  Assert.equal(events[0].extra.provider, "custom", "Still custom provider");
  Assert.equal(
    Glean.genaiChatbot.sidebarMoreMenuDisplay.testGetValue().length,
    2,
    "Opened second time"
  );

  Services.prefs.clearUserPref("browser.ml.chat.shortcuts");
  const hidden = BrowserTestUtils.waitForEvent(popup, "popuphidden");
  popup.hidePopup();
  await hidden;
  await SidebarController.hide();
});

/**
 * Check that places doesn't get history entries from embedded provider browser
 */
add_task(async function test_sidebar_no_history() {
  // Earlier test opened sidebar with this test provider
  Assert.ok(
    !(await PlacesTestUtils.isPageInDB(TEST_CHAT_PROVIDER_URL)),
    "Earlier test with provider from test_sidebar_render is not in history"
  );
});

/**
 * Check that keyboard shortcut toggles and enables chatbot
 */
add_task(async function test_keyboard_shortcut() {
  const key = document.getElementById("viewGenaiChatSidebarKb");
  const enabled = "browser.ml.chat.enabled";
  await SpecialPowers.pushPrefEnv({ set: [[enabled, false]] });

  key.doCommand();

  Assert.ok(
    !Services.prefs.getBoolPref(enabled),
    "Keyboard shortcut doesn't flip the pref"
  );
  Assert.ok(
    !SidebarController.isOpen,
    "Keyboard shortcut doesn't Open chatbot if disabled"
  );

  await SpecialPowers.pushPrefEnv({ set: [[enabled, true]] });
  key.doCommand();
  await SidebarController.waitUntilStable();
  Assert.ok(Services.prefs.getBoolPref(enabled), "Enabled with keyboard");
  Assert.ok(SidebarController.isOpen, "Opened chatbot with keyboard");

  key.doCommand();
  await SidebarController.waitUntilStable();
  Assert.ok(!SidebarController.isOpen, "Closed chatbot with keyboard");

  Assert.ok(
    Services.prefs.getBoolPref(enabled),
    "Keyboard shortcut doesn't flip the pref"
  );

  const events = Glean.genaiChatbot.keyboardShortcut.testGetValue();
  Assert.equal(events.length, 3, "Got 3 keyboard events");
  Assert.equal(events[0].extra.enabled, "false", "Initially disabled");
  Assert.equal(events[0].extra.sidebar, "", "Initially closed");
  Assert.equal(events[1].extra.enabled, "true", "Already enabled");
  Assert.equal(events[1].extra.sidebar, "", "Still closed");
  Assert.equal(events[2].extra.enabled, "true", "Still enabled");
  Assert.equal(
    events[2].extra.sidebar,
    "viewGenaiChatSidebar",
    "Already opened"
  );
});

/**
 * Check Picture in Picture actors are not attached in sidebar chatbot
 */
add_task(async function test_pip_actor_not_chat_sidebar() {
  await BrowserTestUtils.withNewTab("about:blank", async browser => {
    const wgp = browser.browsingContext.currentWindowGlobal;
    const actor = wgp.getActor("PictureInPicture");
    Assert.ok(actor, "PiP actor is attached in the tab content");

    await SidebarController.show("viewGenaiChatSidebar");

    const chatbotBrowser = await TestUtils.waitForCondition(() => {
      const { document } = SidebarController.browser.contentWindow;
      const chatbotBrowserContainer =
        document.getElementById("browser-container");
      return chatbotBrowserContainer.querySelector("browser");
    }, "Chatbot <browser> is loaded in the sidebar");

    Assert.throws(
      () =>
        chatbotBrowser.browsingContext.currentWindowGlobal.getActor(
          "PictureInPicture"
        ),
      /doesn't match message manager group/i,
      "Getting PiP actor in sidebar chatbot should throw"
    );

    await SidebarController.hide();
  });
});

/**
 * Check that the sidebar is focused when opened
 */
add_task(async function test_sidebar_browser_focus() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.chat.provider", TEST_CHAT_PROVIDER_URL]],
  });
  const sidebar = document.getElementById("sidebar");
  await SidebarController.show("viewGenaiChatSidebar");
  Assert.equal(document.activeElement, sidebar, "Sidebar is focused");
  await SidebarController.hide();
});

/**
 * Check that WebExtension content scripts can be injected into the chatbot browser
 */
add_task(async function test_webext_content_script_in_chat_sidebar() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.chat.provider", TEST_CHAT_PROVIDER_URL]],
  });

  const extension = ExtensionTestUtils.loadExtension({
    manifest: {
      content_scripts: [
        {
          matches: ["<all_urls>"],
          js: ["content.js"],
        },
      ],
    },
    files: {
      "content.js": `browser.test.sendMessage("injected", document.URL);`,
    },
  });

  await extension.startup();
  await SidebarController.show("viewGenaiChatSidebar");

  const url = await extension.awaitMessage("injected");
  Assert.equal(
    url,
    TEST_CHAT_PROVIDER_URL,
    "WebExtension content script injected into chatbot browser"
  );

  await SidebarController.hide();
  await extension.unload();
});

/**
 * Check that tab-modal prompts requested for the chatbot browser are shown as
 * tab dialogs owned by the sidebar browser (so that they can be closed
 * programmatically) instead of falling back to window-modal prompts.
 */
add_task(async function test_tab_modal_prompt_in_chat_sidebar() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.chat.provider", TEST_CHAT_PROVIDER_URL]],
  });

  // Opening a tab dialog on the sidebar browser creates dialog frames that
  // live as long as the sidebar does, so use a separate window that can be
  // closed to tear them down instead of leaking them (bug 1513656).
  const win = await BrowserTestUtils.openNewBrowserWindow();
  const { SidebarController } = win;
  await SidebarController.show("viewGenaiChatSidebar");

  const chatbotBrowser = await TestUtils.waitForCondition(() => {
    const sidebarDocument = SidebarController.browser.contentWindow.document;
    return sidebarDocument
      .getElementById("browser-container")
      .querySelector("browser");
  }, "Chatbot <browser> is loaded in the sidebar");
  // The prompt has to be requested for a browser that is done loading,
  // otherwise the navigation closes the tab dialog again right away.
  await TestUtils.waitForCondition(
    () =>
      chatbotBrowser.browsingContext?.currentWindowGlobal &&
      chatbotBrowser.currentURI?.spec == TEST_CHAT_PROVIDER_URL &&
      !chatbotBrowser.webProgress?.isLoadingDocument,
    "Chatbot <browser> loaded the provider page"
  );

  const promptActor =
    chatbotBrowser.browsingContext.currentWindowGlobal.getActor("Prompt");
  const showOnSidebarBrowser =
    promptActor.shouldShowPromptOnSidebarBrowser(chatbotBrowser);
  Assert.ok(
    showOnSidebarBrowser,
    "Prompts for the chatbot <browser> are shown on the sidebar browser"
  );
  if (!showOnSidebarBrowser) {
    // Continuing would open a blocking window-modal dialog that nothing can
    // dismiss, hanging the harness rather than failing this test.
    await BrowserTestUtils.closeWindow(win);
    return;
  }

  const dialogManager = win.gBrowser
    .getTabDialogBox(win.document.getElementById("sidebar"))
    .getTabDialogManager();

  const promptID = "test-chat-sidebar-tab-prompt";
  let promptRejected = false;
  const promptPromise = Services.prompt
    .asyncConfirmEx(
      chatbotBrowser.browsingContext,
      Ci.nsIPromptService.MODAL_TYPE_TAB,
      "Scan in progress",
      "Reviewing what you pasted",
      Ci.nsIPromptService.BUTTON_POS_0 *
        Ci.nsIPromptService.BUTTON_TITLE_CANCEL,
      null,
      null,
      null,
      null,
      false,
      { promptID }
    )
    .catch(() => {
      promptRejected = true;
    });

  const dialog = await TestUtils.waitForCondition(
    () => dialogManager.dialogs.find(d => d.promptID == promptID),
    "Prompt is shown as a tab dialog managed by the sidebar browser"
  );
  // Aborting before the dialog document has loaded would close the dialog
  // without it marking the prompt as aborted.
  await dialog._dialogReady;

  dialogManager.abortDialogs(d => d.promptID == promptID);
  await promptPromise;
  Assert.ok(promptRejected, "Dialog was closed programmatically");

  await BrowserTestUtils.closeWindow(win);
});
