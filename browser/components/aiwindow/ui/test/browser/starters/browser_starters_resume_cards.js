/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

useFilePrefs(MEMORIES_OFF_PREFS);

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Full page starter prompts", () => {
  usePrefs(MEMORIES_ON_PREFS);
  const sandbox = useSandbox();

  it("render while the resume cards are pending", async () => {
    // The resume gate refreshes memories first. Leave that pending so the
    // cards can't load; the starters must not wait on it.
    const entered = Promise.withResolvers();
    const memories = Promise.withResolvers();
    sandbox.stub(MemoriesManager, "getAllMemories").callsFake(() => {
      entered.resolve();
      return memories.promise;
    });
    try {
      const { aiWindow, buttons } = await openStartersPage(win);
      await entered.promise;
      Assert.equal(
        buttons.length,
        3,
        "Starters should render while the resume cards are pending"
      );
      Assert.deepEqual(aiWindow.resumeCards, [], "No resume cards have loaded");
    } finally {
      memories.resolve([]);
    }
  });
});
