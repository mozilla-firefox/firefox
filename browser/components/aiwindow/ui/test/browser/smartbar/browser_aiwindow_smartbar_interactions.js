/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PREF_NAME = "browser.smartwindow.chat.interactionCount";
const MAX_INTERACTION_COUNT = 1000;

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smartbar chat interaction count", () => {
  let browser;
  let sb;
  let fetchWithHistoryStub;

  beforeEach(async () => {
    sb = sinon.createSandbox();
    fetchWithHistoryStub = sb.stub(Chat, "fetchWithHistory");
    sb.stub(openAIEngine, "build").resolves({});
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  afterEach(() => {
    sb?.restore();
    sb = null;
  });

  describe("from zero", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({ set: [[PREF_NAME, 0]] });
    });

    afterEach(async () => {
      await SpecialPowers.popPrefEnv();
    });

    it("increments on each chat commit", async () => {
      assertInteractionCount(0, "Initial count should be 0");

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "test message",
        "chat"
      );

      await waitForInteractionCount(1);
      assertInteractionCount(1, "Count should increment to 1");

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "another message",
        "chat"
      );

      await waitForInteractionCount(2);
      assertInteractionCount(2, "Count should increment to 2");
    });
  });

  describe("at the maximum", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [[PREF_NAME, MAX_INTERACTION_COUNT]],
      });
    });

    afterEach(async () => {
      await SpecialPowers.popPrefEnv();
    });

    it("stays at the maximum after a chat commit", async () => {
      assertInteractionCount(
        MAX_INTERACTION_COUNT,
        `Initial count should be ${MAX_INTERACTION_COUNT}`
      );

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "test message",
        "chat"
      );

      // The count is recorded before the chat request starts.
      await TestUtils.waitForCondition(
        () => fetchWithHistoryStub.called,
        "Wait for the commit to start a chat request"
      );
      assertInteractionCount(
        MAX_INTERACTION_COUNT,
        `Count should not exceed max of ${MAX_INTERACTION_COUNT}`
      );
    });
  });
});

/**
 * Assert the interaction count pref value.
 *
 * @param {number} expectedCount - The expected count value
 * @param {string} message - The assertion message
 */
function assertInteractionCount(expectedCount, message) {
  const count = Services.prefs.getIntPref(PREF_NAME, 0);
  Assert.equal(count, expectedCount, message);
}

/**
 * @param {number} expectedCount - The count to wait for.
 */
async function waitForInteractionCount(expectedCount) {
  await TestUtils.waitForCondition(
    () => Services.prefs.getIntPref(PREF_NAME, 0) == expectedCount,
    `Wait for the interaction count to reach ${expectedCount}`
  );
}
