/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_REGION = "US";

useFilePrefs([
  ["browser.smartwindow.agent.enabled", true],
  [
    "browser.smartwindow.agent.supportedRegions",
    JSON.stringify([[TEST_REGION, ["en-*"]]]),
  ],
]);

add_setup(async function () {
  await setupSmartbarTelemetry();
  const originalRegion = Region.home;
  Region._setHomeRegion(TEST_REGION, false);
  registerCleanupFunction(() => {
    Region._setHomeRegion(originalRegion, false);
  });
});

describe("Smartbar agent command telemetry", () => {
  const page = useSharedAIWindow();
  useTelemetry();
  let browser;

  beforeEach(() => {
    browser = page.browser;
  });

  // Typing past the "/" covers that agent_command_start fires only once.
  it("records agent_command_start once when / opens the palette", async () => {
    await typeInSmartbar(browser, "/watc");

    await waitForPanelItem(browser);

    const events = Glean.smartWindow.agentCommandStart.testGetValue();
    Assert.equal(
      events.length,
      1,
      "agent_command_start fires once when '/' opens the palette"
    );
    const extra = events[0].extra;
    Assert.ok(extra.chat_id, "agent_command_start has chat_id");
    Assert.equal(
      extra.location,
      "fullpage",
      "agent_command_start has correct location"
    );
    Assert.greater(
      Number(extra.commands_available),
      0,
      "agent_command_start has commands_available"
    );
    Assert.equal(
      extra.message_seq,
      "0",
      "agent_command_start has correct message_seq"
    );
    Assert.equal(
      extra.source,
      "manual",
      "agent_command_start has manual source"
    );
  });

  it("records agent_command_select when a command is picked", async () => {
    await typeInSmartbar(browser, "/");
    await waitForPanelItem(browser);

    await clickFirstPanelItem(browser);

    const events = Glean.smartWindow.agentCommandSelect.testGetValue();
    Assert.equal(events.length, 1, "Should have agent_command_select events");
    const extra = events[0].extra;
    Assert.ok(extra.chat_id, "agent_command_select has chat_id");
    Assert.equal(
      extra.agent,
      "watch",
      "agent_command_select records the agent"
    );
    Assert.equal(
      extra.source,
      "manual",
      "agent_command_select has manual source"
    );
    Assert.equal(
      extra.location,
      "fullpage",
      "agent_command_select has correct location"
    );
    Assert.greater(
      Number(extra.commands_available),
      0,
      "agent_command_select has commands_available"
    );
    Assert.equal(
      extra.message_seq,
      "0",
      "agent_command_select has correct message_seq"
    );
  });

  it("records agent_command_select when a command is typed and submitted", async () => {
    await typeInSmartbar(browser, "/watch check this page");

    await submitSmartbar(browser);

    const events = Glean.smartWindow.agentCommandSelect.testGetValue();
    Assert.equal(
      events.length,
      1,
      "Should have one agent_command_select event"
    );
    const extra = events[0].extra;
    Assert.ok(extra.chat_id, "agent_command_select has chat_id");
    Assert.equal(
      extra.agent,
      "watch",
      "agent_command_select records the typed agent"
    );
    Assert.equal(
      extra.source,
      "manual",
      "agent_command_select has manual source"
    );
    Assert.equal(
      extra.location,
      "fullpage",
      "agent_command_select has correct location"
    );
    Assert.equal(
      extra.message_seq,
      "0",
      "agent_command_select has correct message_seq"
    );
  });

  describe("with research enabled", () => {
    usePrefs([["browser.smartwindow.research.enabled", true]]);

    it("records agent_command_select once when /research is picked and then submitted", async () => {
      await typeInSmartbar(browser, "/res");
      await waitForPanelItem(browser);
      await clickFirstPanelItem(browser);
      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        await ContentTaskUtils.waitForCondition(
          () => smartbar.value === "/research ",
          "Picking /research completes the input"
        );
      });
      await typeInSmartbar(browser, "solar panels");

      await submitSmartbar(browser);

      const events = Glean.smartWindow.agentCommandSelect.testGetValue();
      Assert.equal(
        events.length,
        1,
        "Picking and submitting /research records one agent_command_select"
      );
      Assert.equal(
        events[0].extra.agent,
        "research",
        "agent_command_select records the research agent"
      );
      Assert.greater(
        Number(events[0].extra.commands_available),
        0,
        "The recorded event is the palette pick"
      );
    });
  });

  it("records agent_command_remove when the command is backspaced away", async () => {
    await typeInSmartbar(browser, "/watch");
    await waitForPanelItem(browser);

    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
    const { inputField } = smartbar;
    inputField.focus();
    const cleared = BrowserTestUtils.waitForEvent(
      inputField,
      "input",
      false,
      () => !smartbar.untrimmedValue
    );
    for (let i = 0; i < "/watch".length; i++) {
      EventUtils.synthesizeKey("KEY_Backspace", {}, browser.contentWindow);
    }
    await cleared;

    const events = Glean.smartWindow.agentCommandRemove.testGetValue();
    Assert.equal(
      events.length,
      1,
      "Should have one agent_command_remove event"
    );
    const extra = events[0].extra;
    Assert.ok(extra.chat_id, "agent_command_remove has chat_id");
    Assert.equal(
      extra.agent,
      "watch",
      "agent_command_remove records the removed agent"
    );
    Assert.equal(
      extra.location,
      "fullpage",
      "agent_command_remove has correct location"
    );
    Assert.equal(
      extra.message_seq,
      "0",
      "agent_command_remove has correct message_seq"
    );
    Assert.equal(
      extra.source,
      "manual",
      "agent_command_remove has manual source"
    );
  });
});

// The sidebar's one smartbar follows whichever tab is selected, so each test
// gets a window of its own.
describe("Smartbar agent command telemetry across sidebar tabs", () => {
  const page = useAIWindowPerTest({ engine: true });
  useTelemetry();
  usePrefs([["browser.smartwindow.research.enabled", true]]);
  let win;
  let tabA;
  let tabB;

  beforeEach(async () => {
    win = page.win;
    tabA = await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      "https://example.com/"
    );
    tabB = await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      "https://example.org/"
    );
  });

  it("doesn't record a picked /research again after switching tabs", async () => {
    let sidebarBrowser = await switchToTabWithInput(win, tabA, "");
    await pickResearchFromPalette(sidebarBrowser);

    sidebarBrowser = await switchToTabWithInput(win, tabB, "");
    await typeInSmartbar(sidebarBrowser, "abc");

    sidebarBrowser = await switchToTabWithInput(win, tabA, "/research");
    await typeInSmartbar(sidebarBrowser, "abc");
    await submitSmartbar(sidebarBrowser);

    const events = Glean.smartWindow.agentCommandSelect.testGetValue();
    Assert.equal(
      events.length,
      1,
      "Only the palette pick records agent_command_select"
    );
  });

  it("records a typed /research in one tab after a pick in another", async () => {
    let sidebarBrowser = await switchToTabWithInput(win, tabB, "");
    await typeInSmartbar(sidebarBrowser, "/research foo");

    sidebarBrowser = await switchToTabWithInput(win, tabA, "");
    await pickResearchFromPalette(sidebarBrowser);

    sidebarBrowser = await switchToTabWithInput(win, tabB, "/research foo");
    await submitSmartbar(sidebarBrowser);

    const events = Glean.smartWindow.agentCommandSelect.testGetValue();
    Assert.equal(
      events.length,
      2,
      "The pick in tab A and the typed submit in tab B are both recorded"
    );
    Assert.equal(
      events[1].extra.agent,
      "research",
      "Tab B's typed command is recorded"
    );
  });
});

/**
 * Selects a tab and waits for the sidebar to restore that tab's input.
 *
 * @param {ChromeWindow} win
 * @param {MozTabbrowserTab} tab
 * @param {string} expectedValue - The tab's saved input, ignoring surrounding
 *   whitespace
 * @returns {Promise<MozBrowser>} The sidebar browser
 */
async function switchToTabWithInput(win, tab, expectedValue) {
  if (win.gBrowser.selectedTab != tab) {
    await BrowserTestUtils.switchTab(win.gBrowser, tab);
  }
  const sidebarBrowser = await waitForSidebarReady(win);
  await SpecialPowers.spawn(sidebarBrowser, [expectedValue], async value => {
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => content.document.querySelector("ai-window")?.smartbar,
      "Wait for the sidebar smartbar"
    );
    await ContentTaskUtils.waitForCondition(
      () => smartbar.value.trim() === value,
      `The sidebar restores the tab's input "${value}"`
    );
  });
  return sidebarBrowser;
}

/**
 * Types "/res" and picks /research from the command palette.
 *
 * @param {MozBrowser} browser
 */
async function pickResearchFromPalette(browser) {
  await typeInSmartbar(browser, "/res");
  await waitForPanelItem(browser);
  await clickFirstPanelItem(browser);
  await SpecialPowers.spawn(browser, [], async () => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    await ContentTaskUtils.waitForCondition(
      () => smartbar.value === "/research ",
      "Picking /research completes the input"
    );
  });
}
