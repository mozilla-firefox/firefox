/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useRoutedAutoModel();

describe("Action log model step", () => {
  let browser;

  describe("when a preset is the default model", () => {
    const page = useAIWindowPerTest({
      engine: true,
      prefs: [["browser.smartwindow.firstrun.modelChoice", "3"]],
    });

    beforeEach(() => {
      browser = page.browser;
    });

    it("names the model Auto picked when Auto is picked in the smartbar", async () => {
      const steps = await getToolTurnSteps(
        browser,
        page.engine,
        AUTO_MODEL_CHOICE_ID
      );

      Assert.deepEqual(
        steps.map(({ id }) => id),
        ["action-log-picked-model", "action-log-searched-open-tabs"],
        "Auto in the smartbar: the model is the first step"
      );
      Assert.deepEqual(
        steps[0].args,
        { model: "Routed Model" },
        "Auto in the smartbar: the step names the model Auto picked"
      );
    });

    it("hides the model step of a tool turn", async () => {
      const steps = await getToolTurnSteps(browser, page.engine);

      Assert.deepEqual(
        steps.map(({ id }) => id),
        ["action-log-searched-open-tabs"],
        "Preset by default: the model is not a step"
      );
    });

    it("lists the model of a reply retried with Auto", async () => {
      await typeInSmartbar(browser, "fail this request");
      await submitSmartbar(browser);
      await page.engine.captureRequest({ purpose: "chat" });
      const aiWindow = AIWindowUI.findAiWindow(browser);
      const failed = promiseChatTurnFinished(aiWindow);
      page.engine.engines.get("chat").rejectAllRequests();
      Assert.equal((await failed).detail.outcome, "error", "The request fails");

      await switchSmartbarModel(browser, AUTO_MODEL_CHOICE_ID);
      aiWindow.handleFooterAction({ action: "retry-after-error" });
      await page.engine.respondTo({
        purpose: "chat",
        response: "Recovered.",
      });

      Assert.deepEqual(
        await getActionLogs(browser, "Recovered."),
        MODEL_ONLY_ACTION_LOG,
        "The retried reply lists the model Auto picked"
      );

      const convId = await getConversationId(browser);
      onTestFinished(() => ChatStore.deleteConversationById(convId));
      await waitForSmartbarIdle(browser);
      const saved = await ChatStore.findConversationById(convId);
      const reply = saved?.messages.find(
        message => message.content.body === "Recovered."
      );
      Assert.equal(
        reply?.params?.modelChoiceId,
        AUTO_MODEL_CHOICE_ID,
        "The retried reply is saved with the model choice that answered"
      );
    });

    it("shows no action log for a reply without tools", async () => {
      await typeInSmartbar(browser, "hello");
      await submitSmartbar(browser);
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      await assertLoaderShows(browser);
      respond("Hello.");

      Assert.deepEqual(
        await getActionLogs(browser, "Hello."),
        [],

        "A preset reply has no action log"
      );
    });
  });
});
