/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { nextDailyBudgetReset } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/MLPAErrors.sys.mjs"
);
const { FxAccounts } = ChromeUtils.importESModule(
  "resource://gre/modules/FxAccounts.sys.mjs"
);

/**
 * Sends a message and makes the chat request fail with an MLPA error code.
 *
 * @param {MozBrowser} sidebarBrowser
 * @param {object} engine - The mock engine manager
 * @param {number} code - The MLPA error code
 */
async function sendMessageFailingWith(sidebarBrowser, engine, code) {
  await typeInSmartbar(sidebarBrowser, "Hello");
  await submitSmartbar(sidebarBrowser);
  const { reject } = await engine.captureRequest({ purpose: "chat" });
  reject(Object.assign(new Error("MLPA limit"), { error: code }));
}

/**
 * Waits for the chat error and reads what it shows.
 *
 * @param {MozBrowser} aichatBrowser
 * @returns {Promise<object>} The Fluent IDs and arguments of the error
 */
function readAssistantError(aichatBrowser) {
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () => chatContent.shadowRoot.querySelector("chat-assistant-error")
    );
    const errorEl = chatContent.shadowRoot.querySelector(
      "chat-assistant-error"
    );
    await errorEl.wrappedJSObject.updateComplete;
    const body = errorEl.shadowRoot.querySelector(
      ".chat-assistant-error__body"
    );
    const countdown = errorEl.shadowRoot.querySelector(
      ".chat-assistant-error__countdown"
    );
    const button = errorEl.shadowRoot.querySelector(
      ".chat-assistant-error__button"
    );
    return {
      header: errorEl.shadowRoot
        .querySelector(".chat-assistant-error__header")
        .getAttribute("data-l10n-id"),
      body: body?.getAttribute("data-l10n-id") ?? null,
      bodyArgs: JSON.parse(body?.getAttribute("data-l10n-args") ?? "null"),
      ...(countdown && {
        countdownArgs: JSON.parse(countdown.getAttribute("data-l10n-args")),
      }),
      button: button?.getAttribute("data-l10n-id") ?? null,
    };
  });
}

describe("chat errors for guests", () => {
  const page = useAIWindowPerTest({ engine: true });
  let sidebarBrowser;
  let aichatBrowser;
  let sb;

  beforeEach(async () => {
    sb = sinon.createSandbox();
    sb.stub(AuthProvider, "currentProviderName").get(() => "guest");
    ({ sidebarBrowser } = await page.openSidebar());
    aichatBrowser = await getAichatBrowser(sidebarBrowser);
  });

  afterEach(() => {
    sb.restore();
  });

  it("shows when the daily limit resets", async () => {
    await sendMessageFailingWith(sidebarBrowser, page.engine, 1);
    const shown = await readAssistantError(aichatBrowser);

    Assert.deepEqual(shown, {
      header: "smartwindow-assistant-error-guest-budget-header",
      body: "smartwindow-assistant-error-guest-budget-body",
      bodyArgs: { resetTime: nextDailyBudgetReset() },
      button: "smartwindow-signin-btn",
    });
  });

  it("offers to sign in when access without an account is turned off", async () => {
    await sendMessageFailingWith(sidebarBrowser, page.engine, 15);

    Assert.deepEqual(await readAssistantError(aichatBrowser), {
      header: "smartwindow-assistant-error-guests-disabled-header",
      body: "smartwindow-assistant-error-guests-disabled-body",
      bodyArgs: null,
      button: "smartwindow-signin-btn",
    });
  });

  it("offers to sign in when guests are using up the shared budget", async () => {
    await sendMessageFailingWith(sidebarBrowser, page.engine, 11);

    Assert.deepEqual(await readAssistantError(aichatBrowser), {
      header: "smartwindow-assistant-error-guest-pool-header",
      body: "smartwindow-assistant-error-guest-pool-body",
      bodyArgs: null,
      button: "smartwindow-signin-btn",
    });
  });

  it("counts down before retrying a rate limited request", async () => {
    await sendMessageFailingWith(sidebarBrowser, page.engine, 2);

    const shown = await readAssistantError(aichatBrowser);
    Assert.equal(shown.header, "smartwindow-assistant-error-rate-limit-header");
    Assert.equal(shown.button, null, "Signing in is not offered");
    Assert.lessOrEqual(
      shown.countdownArgs.seconds,
      60,
      "The countdown is shown"
    );
  });
});

describe("signing in from a guest chat error", () => {
  let sb;

  beforeEach(() => {
    sb = sinon.createSandbox();
  });

  afterEach(() => {
    sb.restore();
  });

  it("starts the Mozilla account sign-in for guests at a limit", async () => {
    Services.fog.testResetFOG();
    sb.stub(AuthProvider, "currentProviderName").get(() => "guest");
    sb.stub(FxAccounts, "canConnectAccount").resolves(true);
    const fxaSignInFlow = sb
      .stub(SpecialMessageActions, "fxaSignInFlow")
      .resolves(true);
    const promptSignIn = sb.stub(AuthProvider, "promptSignIn").resolves(true);

    Assert.ok(
      await AIWindow.launchSignInFlow(gBrowser, { mozillaAccount: true }),
      "Signed in"
    );
    Assert.ok(fxaSignInFlow.calledOnce, "The account sign-in starts");
    Assert.equal(
      fxaSignInFlow.firstCall.args[0].extraParams.service,
      "smartwindow"
    );
    Assert.ok(promptSignIn.notCalled, "Guest sign-in is not run again");
    Assert.equal(
      Glean.smartWindow.signinFlowStarted.testGetValue()?.[0].extra.reason,
      "signed_out",
      "signin_flow_started is recorded"
    );
    Assert.equal(
      Glean.smartWindow.signinFlowCompleted.testGetValue()?.[0].extra.outcome,
      "completed",
      "signin_flow_completed is recorded"
    );
  });

  it("gets a new guest token when a guest has none", async () => {
    sb.stub(AuthProvider, "currentProviderName").get(() => "guest");
    const fxaSignInFlow = sb.stub(SpecialMessageActions, "fxaSignInFlow");
    const promptSignIn = sb.stub(AuthProvider, "promptSignIn").resolves(true);

    Assert.ok(await AIWindow.launchSignInFlow(gBrowser), "Signed in");
    Assert.ok(promptSignIn.calledOnce, "Guest sign-in runs");
    Assert.ok(fxaSignInFlow.notCalled, "The account sign-in doesn't start");
  });

  it("uses the usual sign-in for account users", async () => {
    sb.stub(AuthProvider, "currentProviderName").get(() => "fxa");
    const fxaSignInFlow = sb.stub(SpecialMessageActions, "fxaSignInFlow");
    const promptSignIn = sb.stub(AuthProvider, "promptSignIn").resolves(true);

    Assert.ok(
      await AIWindow.launchSignInFlow(gBrowser, { mozillaAccount: true }),
      "Signed in"
    );
    Assert.ok(promptSignIn.calledOnce, "The usual sign-in runs");
    Assert.ok(fxaSignInFlow.notCalled);
  });
});
