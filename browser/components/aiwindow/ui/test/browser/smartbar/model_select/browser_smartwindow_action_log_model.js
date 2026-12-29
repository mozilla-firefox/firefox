/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useRoutedAutoModel();

describe("Action log model step", () => {
  let browser;

  describe("when Auto is the default model", () => {
    // Each test closes its window before popping its model choice: popping it
    // with a shared window still open leaked that window until shutdown on
    // debug.
    const page = useAIWindowPerTest({
      engine: true,
      prefs: [
        ["browser.smartwindow.firstrun.modelChoice", AUTO_MODEL_CHOICE_ID],
      ],
    });

    beforeEach(() => {
      browser = page.browser;
    });

    it("names the model Auto picked as the first step of a tool turn", async () => {
      const steps = await getToolTurnSteps(browser, page.engine);

      Assert.deepEqual(
        steps.map(({ id }) => id),
        ["action-log-picked-model", "action-log-searched-open-tabs"],
        "Auto by default: the model is the first step"
      );
      Assert.deepEqual(
        steps[0].args,
        { model: "Routed Model" },
        "Auto by default: the step names the model Auto picked"
      );
    });

    it("hides the model step when a preset is picked in the smartbar", async () => {
      const steps = await getToolTurnSteps(browser, page.engine, "3");

      Assert.deepEqual(
        steps.map(({ id }) => id),
        ["action-log-searched-open-tabs"],
        "Preset in the smartbar: the model is not a step"
      );
    });

    it("lists the model Auto picked for a reply without tools, also once reopened", async () => {
      Services.fog.testResetFOG();
      await typeInSmartbar(browser, "hello");
      await submitSmartbar(browser);
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      await assertLoaderShows(browser);
      respond("Hello.");

      Assert.deepEqual(
        await getActionLogs(browser, "Hello."),
        MODEL_ONLY_ACTION_LOG,
        "The action log lists the model Auto picked"
      );
      Assert.equal(
        Glean.smartWindow.timeToFirstActionLog.testGetValue(),
        undefined,
        "The model step alone does not record action-log latency"
      );

      const convId = await getConversationId(browser);
      onTestFinished(() => ChatStore.deleteConversationById(convId));
      await waitForSmartbarIdle(browser);
      const saved = await ChatStore.findConversationById(convId);
      Assert.ok(
        saved?.messages.some(message => message.content.body === "Hello."),
        "The reply is saved"
      );

      // The stored reply, not the current choice, decides the action log.
      Services.prefs.setStringPref(
        "browser.smartwindow.firstrun.modelChoice",
        "3"
      );
      const tab = await BrowserTestUtils.openNewForegroundTab(
        page.win.gBrowser,
        AIWINDOW_URL
      );
      await getAichatBrowser(tab.linkedBrowser);
      tab.linkedBrowser.contentDocument
        .querySelector("ai-window")
        .openConversation(saved);

      Assert.deepEqual(
        await getActionLogs(tab.linkedBrowser, "Hello."),
        MODEL_ONLY_ACTION_LOG,
        "A reopened chat still lists the model Auto picked"
      );
    });

    it("lists the model Auto picked after a hidden tool call", async () => {
      await typeInSmartbar(browser, "hello");
      await submitSmartbar(browser);
      await page.engine.respondToWithToolCall({
        toolName: "get_skill",
        toolParams: { name: "missing" },
      });
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      await assertLoaderShows(browser);
      respond("Hello.");

      Assert.deepEqual(
        await getActionLogs(browser, "Hello."),
        MODEL_ONLY_ACTION_LOG,
        "The reply still lists the model Auto picked"
      );
    });
  });
});
