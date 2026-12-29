/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PREF_NAME = "browser.smartwindow.chat.interactionCount";
const MAX_INTERACTION_COUNT = 1000;

describe("Smartbar chat interaction count", () => {
  let browser;
  const page = useSharedAIWindow({ engine: true });

  beforeEach(() => {
    browser = page.browser;
  });

  describe("from zero", () => {
    usePrefs([[PREF_NAME, 0]]);

    it("increments on each chat commit", async () => {
      assertInteractionCount(0, "Initial count should be 0");

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "test message",
        "chat"
      );

      await waitForInteractionCount(1);
      assertInteractionCount(1, "Count should increment to 1");
      await page.engine.respondTo({ purpose: "chat", response: "Reply" });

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
    usePrefs([[PREF_NAME, MAX_INTERACTION_COUNT]]);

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
      await page.engine.captureRequest({ purpose: "chat" });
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
  if (Services.prefs.getIntPref(PREF_NAME, 0) !== expectedCount) {
    await TestUtils.waitForPrefChange(
      PREF_NAME,
      value => value === expectedCount
    );
  }
}
