/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PREF_MEMORIES_CONVERSATION =
  "browser.smartwindow.memories.generateFromConversation";
const PREF_MEMORIES_HISTORY =
  "browser.smartwindow.memories.generateFromHistory";

describe("Memories button with stored memories", () => {
  const sandbox = useSandbox();
  let getAllMemories;

  beforeEach(() => {
    getAllMemories = sandbox
      .stub(MemoriesManager, "getAllMemories")
      .resolves([{ memory_summary: "test memory" }]);
  });

  const page = useSharedAIWindow({ engine: true });

  describe("in the sidebar", () => {
    let sidebarBrowser;

    beforeEach(async () => {
      ({ sidebarBrowser } = await page.openSidebar());
      await TestUtils.waitForCondition(
        () => getMemoriesButton(sidebarBrowser),
        "Wait for the sidebar's memories button"
      );
    });

    describe("with the memories prefs turned off", () => {
      let pushed = false;

      beforeEach(async () => {
        getAllMemories.resetHistory();
        // Turning the prefs off once the page is open runs the button's
        // pref observer against the stub.
        await turnMemoriesPrefsOff();
        pushed = true;
        await TestUtils.waitForCondition(
          () => getAllMemories.called,
          "Wait for the pref change to look up stored memories"
        );
      });

      afterEach(async () => {
        if (pushed) {
          await SpecialPowers.popPrefEnv();
          pushed = false;
        }
      });

      it("is shown", async () => {
        await TestUtils.waitForCondition(
          () => getMemoriesButton(sidebarBrowser)?.show === true,
          "Sidebar: shown when prefs off but memories exist"
        );

        Assert.ok(true, "Shown when prefs off but memories exist");
      });

      it("stays shown once the prefs are turned back on", async () => {
        Services.prefs.setBoolPref(PREF_MEMORIES_CONVERSATION, true);
        Services.prefs.setBoolPref(PREF_MEMORIES_HISTORY, true);

        await TestUtils.waitForCondition(
          () => getMemoriesButton(sidebarBrowser)?.show === true,
          "Sidebar: shown when prefs on"
        );
        Assert.ok(true, "Shown when prefs on");
      });
    });
  });

  describe("on the full page", () => {
    let browser;

    beforeEach(async () => {
      browser = page.browser;
      await TestUtils.waitForCondition(
        () => getMemoriesButton(browser),
        "Wait for the full page's memories button"
      );
    });

    describe("with the memories prefs turned off", () => {
      let pushed = false;

      beforeEach(async () => {
        getAllMemories.resetHistory();
        await turnMemoriesPrefsOff();
        pushed = true;
        await TestUtils.waitForCondition(
          () => getAllMemories.called,
          "Wait for the pref change to look up stored memories"
        );
      });

      afterEach(async () => {
        if (pushed) {
          await SpecialPowers.popPrefEnv();
          pushed = false;
        }
      });

      it("is shown", async () => {
        await TestUtils.waitForCondition(
          () => getMemoriesButton(browser)?.show === true,
          "Fullpage: shown when prefs off but memories exist"
        );

        Assert.ok(true, "Shown when prefs off but memories exist");
      });

      it("stays shown once the prefs are turned back on", async () => {
        Services.prefs.setBoolPref(PREF_MEMORIES_CONVERSATION, true);
        Services.prefs.setBoolPref(PREF_MEMORIES_HISTORY, true);

        await TestUtils.waitForCondition(
          () => getMemoriesButton(browser)?.show === true,
          "Fullpage: shown when prefs on"
        );
        Assert.ok(true, "Shown when prefs on");
      });
    });
  });
});

/**
 * @param {MozBrowser} browser - A Smart Window full page or sidebar browser
 * @returns {?Element} Its memories-icon-button
 */
function getMemoriesButton(browser) {
  const aiWindow = browser.contentDocument?.querySelector("ai-window");
  return aiWindow?.shadowRoot?.querySelector("memories-icon-button");
}

/**
 * Pushes both memories generation prefs off. The caller pops them.
 */
async function turnMemoriesPrefsOff() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [PREF_MEMORIES_CONVERSATION, false],
      [PREF_MEMORIES_HISTORY, false],
    ],
  });
}
