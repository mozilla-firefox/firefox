/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PREF_MEMORIES_CONVERSATION =
  "browser.smartwindow.memories.generateFromConversation";
const PREF_MEMORIES_HISTORY =
  "browser.smartwindow.memories.generateFromHistory";

describe("Memories button with stored memories", () => {
  const sandbox = useSandbox();
  let lookup;

  beforeEach(() => {
    sandbox.stub(MemoriesManager, "getAllMemories").callsFake(async () => {
      lookup?.resolve();
      return [{ memory_summary: "test memory" }];
    });
  });

  const page = useSharedAIWindow({ engine: true });

  describe("in the sidebar", () => {
    let button;

    beforeEach(async () => {
      const { sidebarBrowser } = await page.openSidebar();
      button = await getMemoriesButton(sidebarBrowser);
    });

    describe("with the memories prefs turned off", () => {
      let pushed = false;

      beforeEach(async () => {
        lookup = Promise.withResolvers();
        await turnMemoriesPrefsOff();
        pushed = true;
        await lookup.promise;
      });

      afterEach(async () => {
        lookup = null;
        if (pushed) {
          await SpecialPowers.popPrefEnv();
          pushed = false;
        }
      });

      it("is shown", async () => {
        await assertMemoriesButtonShown(button, "Shown with stored memories");
      });

      it("stays shown once the prefs are turned back on", async () => {
        Services.prefs.setBoolPref(PREF_MEMORIES_CONVERSATION, true);
        Services.prefs.setBoolPref(PREF_MEMORIES_HISTORY, true);

        await assertMemoriesButtonShown(button, "Shown when prefs are on");
      });
    });
  });

  describe("on the full page", () => {
    let button;

    beforeEach(async () => {
      button = await getMemoriesButton(page.browser);
    });

    describe("with the memories prefs turned off", () => {
      let pushed = false;

      beforeEach(async () => {
        lookup = Promise.withResolvers();
        await turnMemoriesPrefsOff();
        pushed = true;
        await lookup.promise;
      });

      afterEach(async () => {
        lookup = null;
        if (pushed) {
          await SpecialPowers.popPrefEnv();
          pushed = false;
        }
      });

      it("is shown", async () => {
        await assertMemoriesButtonShown(button, "Shown with stored memories");
      });

      it("stays shown once the prefs are turned back on", async () => {
        Services.prefs.setBoolPref(PREF_MEMORIES_CONVERSATION, true);
        Services.prefs.setBoolPref(PREF_MEMORIES_HISTORY, true);

        await assertMemoriesButtonShown(button, "Shown when prefs are on");
      });
    });
  });
});

/**
 * @param {MozBrowser} browser - A Smart Window full page or sidebar browser
 * @returns {Promise<Element>} Its memories-icon-button
 */
async function getMemoriesButton(browser) {
  const aiWindow = await AIWindowUI.waitForAiWindowReady(browser);
  const button = aiWindow.smartbar.querySelector("memories-icon-button");
  await button.updateComplete;
  return button;
}

/**
 * Checks that the rendered memories control is visible.
 *
 * @param {Element} button
 * @param {string} message
 */
async function assertMemoriesButtonShown(button, message) {
  await waitForAttribute(
    button,
    "show",
    () => button.hasAttribute("show"),
    message
  );
  Assert.ok(!button.hidden, message);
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
