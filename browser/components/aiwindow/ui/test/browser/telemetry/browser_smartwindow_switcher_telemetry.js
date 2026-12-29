/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartWindowTelemetry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowTelemetry.sys.mjs"
);
const { FxaSignedInWatcher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/FxaSignedInWatcher.sys.mjs"
);

describe("SmartWindowSwitcherTelemetry", () => {
  let win;
  let newWin;
  let fxaSignedIn;

  const sb = useSandbox();

  beforeEach(async () => {
    sb.stub(AuthProvider, "isSignedIn").resolves(true);
    fxaSignedIn = true;
    sb.stub(FxaSignedInWatcher, "signedIn").get(() => fxaSignedIn);
  });

  useTelemetry();

  afterEach(async () => {
    if (newWin) {
      await BrowserTestUtils.closeWindow(newWin);
      newWin = null;
    }
    if (win) {
      await BrowserTestUtils.closeWindow(win);
      win = null;
    }
  });

  describe("launch_command_invoked event", () => {
    it("records launch_command_invoked when switching the current window", async () => {
      sb.stub(AuthProvider, "maybeSignIn").resolves(true);
      win = await BrowserTestUtils.openNewBrowserWindow();

      const launchRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordLaunchCommandTelemetry"
      );
      const launched = await AIWindow.launchWindow(
        win.gBrowser.selectedBrowser,
        false,
        "menu"
      );
      Assert.ok(launched, "Smart Window was launched");

      await launchRecorded;

      const events = Glean.smartWindow.launchCommandInvoked.testGetValue();
      Assert.equal(events.length, 1, "One launch_command_invoked was recorded");
      Assert.equal(events[0].extra.trigger, "menu", "trigger is correct");
      Assert.equal(events[0].extra.fxa, "true", "fxa is correct");
      Assert.equal(
        events[0].extra.new_window,
        "false",
        "new_window is false when switching the current window"
      );
      Assert.equal(
        events[0].extra.auth_provider,
        "fxa",
        "auth_provider is correct"
      );
    });

    it("records launch_command_invoked when opening a new window", async () => {
      sb.stub(AuthProvider, "hasToUConsent").get(() => true);
      win = await BrowserTestUtils.openNewBrowserWindow();

      const newWinPromise = BrowserTestUtils.waitForNewWindow();
      const launchRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordLaunchCommandTelemetry"
      );
      const launched = await AIWindow.launchWindow(
        win.gBrowser.selectedBrowser,
        true,
        "keyboard_shortcut"
      );
      newWin = await newWinPromise;

      Assert.ok(launched, "Smart Window was launched");

      await launchRecorded;

      const events = Glean.smartWindow.launchCommandInvoked.testGetValue();
      Assert.equal(
        events[0].extra.trigger,
        "keyboard_shortcut",
        "trigger is correct"
      );
      Assert.equal(
        events[0].extra.new_window,
        "true",
        "new_window is true when opening a new window"
      );
    });

    it("records fxa=false when the user is not signed in", async () => {
      AuthProvider.isSignedIn.resolves(false);
      fxaSignedIn = false;
      sb.stub(AuthProvider, "maybeSignIn").resolves(false);
      win = await BrowserTestUtils.openNewBrowserWindow();

      const launchRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordLaunchCommandTelemetry"
      );
      const launched = await AIWindow.launchWindow(
        win.gBrowser.selectedBrowser,
        false,
        "menu"
      );
      Assert.ok(!launched, "Smart Window was not launched");

      await launchRecorded;

      const events = Glean.smartWindow.launchCommandInvoked.testGetValue();
      Assert.equal(events.length, 1, "One launch_command_invoked was recorded");
      Assert.equal(events[0].extra.fxa, "false", "fxa is false");
      Assert.equal(
        Glean.smartWindow.openWindow.testGetValue() ?? null,
        null,
        "No open_window event was recorded"
      );
    });

    describe("as the default window", () => {
      usePrefs([["browser.smartwindow.isDefaultWindow", true]]);

      it("records launch_command_invoked when the first window is promoted at startup", async () => {
        sb.stub(AuthProvider, "maybeSignIn").resolves(true);
        win = await BrowserTestUtils.openNewBrowserWindow();

        const launchRecorded = promiseTelemetryRecording(
          sb,
          AIWindow,
          "recordLaunchCommandTelemetry"
        );
        await AIWindow.onFirstWindowReady(win);

        await launchRecorded;

        const events = Glean.smartWindow.launchCommandInvoked.testGetValue();
        Assert.equal(
          events.length,
          1,
          "One launch_command_invoked was recorded"
        );
        Assert.equal(events[0].extra.trigger, "startup", "trigger is startup");
        Assert.equal(
          events[0].extra.new_window,
          "false",
          "new_window is false when promoting the first window"
        );
      });
    });

    describe("with Smart Window blocked by AI controls", () => {
      usePrefs([["browser.ai.control.smartWindow", "blocked"]]);

      it("does not record when Smart Window is blocked by AI controls", async () => {
        win = await BrowserTestUtils.openNewBrowserWindow();

        const launched = await AIWindow.launchWindow(
          win.gBrowser.selectedBrowser,
          false,
          "menu"
        );
        Assert.ok(!launched, "Smart Window was not launched");

        // Yield to give any async telemetry recording a chance to occur.
        await new Promise(resolve => Services.tm.dispatchToMainThread(resolve));

        Assert.equal(
          Glean.smartWindow.launchCommandInvoked.testGetValue() ?? null,
          null,
          "No launch_command_invoked event was recorded"
        );
      });
    });
  });

  describe("open_window event", () => {
    it("records open_window from trigger menu", async () => {
      win = await BrowserTestUtils.openNewBrowserWindow();
      const openRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordOpenWindowTelemetry",
        (trigger, openedWindow) => trigger === "menu" && openedWindow === win
      );
      AIWindow.toggleAIWindow(win, true, "menu");
      await openRecorded;

      const events = Glean.smartWindow.openWindow.testGetValue();
      Assert.equal(events?.length, 1, "One open_window event was recorded");
      Assert.equal(events[0].extra.trigger, "menu", "trigger is correct");
      Assert.equal(events[0].extra.fxa, "true", "fxa is correct");
      Assert.equal(
        events[0].extra.auth_provider,
        "fxa",
        "auth_provider is correct"
      );
      Assert.equal(
        events[0].extra.opened_tabs,
        String(win.gBrowser.tabs.length),
        "opened_tabs reflects tab count at open"
      );
    });

    it("records fxa=false and provider=guest for a guest user", async () => {
      fxaSignedIn = false;
      sb.stub(AuthProvider, "getProviderName").resolves("guest");
      win = await BrowserTestUtils.openNewBrowserWindow();
      const openRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordOpenWindowTelemetry",
        (trigger, openedWindow) => trigger === "menu" && openedWindow === win
      );
      AIWindow.toggleAIWindow(win, true, "menu");
      await openRecorded;

      const events = Glean.smartWindow.openWindow.testGetValue();
      Assert.equal(events?.length, 1, "One open_window event was recorded");
      Assert.equal(events[0].extra.fxa, "false", "fxa is false for guest user");
      Assert.equal(
        events[0].extra.auth_provider,
        "guest",
        "auth_provider is guest"
      );
    });

    it("records opened_tabs reflecting current tab count", async () => {
      win = await BrowserTestUtils.openNewBrowserWindow();
      BrowserTestUtils.addTab(win.gBrowser, "about:blank");
      BrowserTestUtils.addTab(win.gBrowser, "about:blank");

      const openRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordOpenWindowTelemetry",
        (trigger, openedWindow) => trigger === "menu" && openedWindow === win
      );
      AIWindow.toggleAIWindow(win, true, "menu");
      await openRecorded;

      const events = Glean.smartWindow.openWindow.testGetValue();
      Assert.equal(
        events[0].extra.opened_tabs,
        String(win.gBrowser.tabs.length),
        "opened_tabs reflects current tab count"
      );
    });

    it("records open_window from trigger new_window", async () => {
      win = await openAIWindow();

      const openRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordOpenWindowTelemetry",
        (trigger, openedWindow) =>
          trigger === "new_window" && openedWindow === newWin
      );
      newWin = OpenBrowserWindow({ openerWindow: win });
      await TestUtils.topicObserved(
        "browser-delayed-startup-finished",
        subject => subject == newWin
      );

      await openRecorded;

      const newWindowEvent = Glean.smartWindow.openWindow
        .testGetValue()
        .find(e => e.extra.trigger === "new_window");
      Assert.ok(
        newWindowEvent,
        "open_window event with new_window trigger was recorded"
      );
    });

    it("records open_window from trigger undo_close", async () => {
      win = await openAIWindow();

      const previousClosedId = SessionStore.getClosedWindowData()[0]?.closedId;
      await BrowserTestUtils.closeWindow(win);
      win = null; // prevent afterEach from double-closing
      const closedId = SessionStore.getClosedWindowData()[0]?.closedId;
      Assert.ok(
        closedId !== undefined && closedId !== previousClosedId,
        "SessionStore added the closed Smart Window"
      );

      Services.fog.testResetFOG();

      const openRecorded = promiseTelemetryRecording(
        sb,
        AIWindow,
        "recordOpenWindowTelemetry",
        (trigger, openedWindow) =>
          trigger === "undo_close" && (!openedWindow || openedWindow === newWin)
      );
      newWin = SessionStore.undoCloseWindow(0);
      await BrowserTestUtils.waitForEvent(newWin, "load");
      await openRecorded;

      const events = Glean.smartWindow.openWindow.testGetValue();
      Assert.equal(events?.length, 1, "One open_window event was recorded");
      Assert.equal(
        events[0].extra.trigger,
        "undo_close",
        "trigger is undo_close"
      );
      Assert.equal(events[0].extra.fxa, "true", "fxa is correct");
    });

    describe("onboarding", () => {
      let prefsPushed = false;

      afterEach(async () => {
        if (win) {
          await BrowserTestUtils.closeWindow(win);
          win = null;
        }
        if (prefsPushed) {
          prefsPushed = false;
          await SpecialPowers.popPrefEnv();
        }
      });

      it("records onboarding=true when firstrun has not been completed", async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["browser.smartwindow.firstrun.hasCompleted", false]],
        });
        prefsPushed = true;

        win = await BrowserTestUtils.openNewBrowserWindow();
        const openRecorded = promiseTelemetryRecording(
          sb,
          AIWindow,
          "recordOpenWindowTelemetry",
          (trigger, openedWindow) => trigger === "menu" && openedWindow === win
        );
        AIWindow.toggleAIWindow(win, true, "menu");
        await openRecorded;

        const events = Glean.smartWindow.openWindow.testGetValue();
        Assert.equal(
          events[0].extra.onboarding,
          "true",
          "onboarding is true when firstrun has not been completed"
        );
      });

      it("records onboarding=false when firstrun has been completed", async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["browser.smartwindow.firstrun.hasCompleted", true]],
        });
        prefsPushed = true;

        win = await BrowserTestUtils.openNewBrowserWindow();
        const openRecorded = promiseTelemetryRecording(
          sb,
          AIWindow,
          "recordOpenWindowTelemetry",
          (trigger, openedWindow) => trigger === "menu" && openedWindow === win
        );
        AIWindow.toggleAIWindow(win, true, "menu");
        await openRecorded;

        const events = Glean.smartWindow.openWindow.testGetValue();
        Assert.equal(
          events[0].extra.onboarding,
          "false",
          "onboarding is false when firstrun has been completed"
        );
      });
    });
  });

  describe("classic_switch event", () => {
    it("records classic_switch when switching back to classic window", async () => {
      win = await openAIWindow();

      AIWindow.toggleAIWindow(win, false);

      const events = Glean.smartWindow.classicSwitch.testGetValue();
      Assert.equal(events?.length, 1, "One classic_switch event was recorded");
      Assert.equal(
        events[0].extra.opened_tabs,
        String(win.gBrowser.tabs.length),
        "opened_tabs is recorded on classic_switch"
      );
      Assert.greaterOrEqual(
        Number(events[0].extra.duration_ms),
        0,
        "duration_ms is recorded on classic_switch"
      );
    });

    it("records non-zero duration_ms after the window is active", async () => {
      win = await openAIWindow();
      const openedAt = Date.now();

      await TestUtils.waitForCondition(
        () => Date.now() > openedAt,
        "Wait for the clock to pass the window's activation time"
      );

      AIWindow.toggleAIWindow(win, false);

      const events = Glean.smartWindow.classicSwitch.testGetValue();
      Assert.greater(
        Number(events[0].extra.duration_ms),
        0,
        "duration_ms is greater than 0"
      );
    });
  });

  describe("close_window event", () => {
    it("records close_window when an active Smart Window is closed", async () => {
      win = await openAIWindow();
      const tabsAtClose = win.gBrowser.tabs.length;

      await BrowserTestUtils.closeWindow(win);
      win = null; // prevent afterEach from double-closing

      const events = Glean.smartWindow.closeWindow.testGetValue();
      Assert.equal(events?.length, 1, "One close_window event was recorded");
      Assert.equal(
        events[0].extra.opened_tabs,
        String(tabsAtClose),
        "opened_tabs reflects tab count at close"
      );
      Assert.greaterOrEqual(
        Number(events[0].extra.duration_ms),
        0,
        "duration_ms is recorded on close_window"
      );
    });

    it("does not record close_window when a classic window is closed", async () => {
      win = await BrowserTestUtils.openNewBrowserWindow();

      await BrowserTestUtils.closeWindow(win);
      win = null;

      // Yield to give any async telemetry recording a chance to occur.
      await new Promise(resolve => Services.tm.dispatchToMainThread(resolve));

      Assert.equal(
        Glean.smartWindow.closeWindow.testGetValue() ?? null,
        null,
        "No close_window event was recorded for a classic window"
      );
    });

    it("does not record close_window after switching back to classic", async () => {
      win = await openAIWindow();

      AIWindow.toggleAIWindow(win, false);

      await BrowserTestUtils.closeWindow(win);
      win = null;

      Assert.equal(
        Glean.smartWindow.closeWindow.testGetValue() ?? null,
        null,
        "No close_window event was recorded after switching to classic"
      );
    });
  });

  describe("uri_load event", () => {
    beforeEach(() => {
      SmartWindowTelemetry.lastUriLoadTimestamp = 0;
    });

    const smartWindow = useAIWindowPerTest({
      prefs: [["browser.smartwindow.firstrun.modelChoice", "1"]],
    });

    it("records uri_load from location change", async () => {
      const expectedModel = await modelFor("1");
      const { browser } = smartWindow;

      smartWindow.win.dispatchEvent(
        new smartWindow.win.CustomEvent(AIWINDOW_EVENT.OPENED_CONVERSATION, {
          detail: {
            mode: "fullpage",
            conversationId: "test-conv-id",
            tab: smartWindow.win.gBrowser.selectedTab,
          },
        })
      );

      const uriRecorded = promiseTelemetryRecording(
        sb,
        SmartWindowTelemetry,
        "recordUriLoad"
      );
      const loadPromise = BrowserTestUtils.browserLoaded(
        browser,
        false,
        "https://example.com/"
      );
      BrowserTestUtils.startLoadingURIString(browser, "https://example.com/");
      await loadPromise;

      await uriRecorded;

      const events = Glean.smartWindow.uriLoad.testGetValue();
      Assert.equal(events?.length, 1, "One uri_load event was recorded");
      Assert.equal(events[0].extra.model, expectedModel, "model is correct");
    });

    it("records uri_load from open link", async () => {
      const expectedModel = await modelFor("1");
      const { browser } = smartWindow;

      sb.stub(smartWindow.win, "switchToTabHavingURI").returns(true);

      const aichatBrowser = await getAichatBrowser(browser);

      const uriRecorded = promiseTelemetryRecording(
        sb,
        SmartWindowTelemetry,
        "recordUriLoad"
      );
      await SpecialPowers.spawn(aichatBrowser, [], async () => {
        content.windowGlobalChild
          .getActor("AIChatContent")
          .sendAsyncMessage("AIChatContent:OpenLink", {
            url: "https://example.com/",
          });
      });

      await uriRecorded;

      const events = Glean.smartWindow.uriLoad.testGetValue();
      Assert.equal(events?.length, 1, "One uri_load event was recorded");
      Assert.equal(events[0].extra.model, expectedModel, "model is correct");
    });
  });

  describe("sidebar_open/sidebar_close event", () => {
    it("records sidebar_open and sidebar_close with chat_id and message_seq", async () => {
      win = await openAIWindow();

      const mockConversation = {
        id: "test-conv-id",
        messages: [
          { role: 0 }, // USER
          { role: 1 }, // ASSISTANT
          { role: 2 }, // SYSTEM - should not be counted
        ],
        messageCount: 2,
      };

      AIWindowUI.openSidebar(win, mockConversation);

      const openEvents = Glean.smartWindow.sidebarOpen.testGetValue();
      Assert.equal(
        openEvents?.length,
        1,
        "One sidebar_open event was recorded"
      );
      Assert.equal(
        openEvents[0].extra.chat_id,
        "test-conv-id",
        "sidebar_open chat_id is correct"
      );
      Assert.equal(
        openEvents[0].extra.message_seq,
        "2",
        "sidebar_open message_seq counts only user and assistant messages"
      );

      AIWindowUI.closeSidebar(win);

      const closeEvents = Glean.smartWindow.sidebarClose.testGetValue();
      Assert.equal(
        closeEvents?.length,
        1,
        "One sidebar_close event was recorded"
      );
    });
  });

  describe("tabs_opened event", () => {
    it("increments tabs_opened counter when a tab is opened", async () => {
      win = await openAIWindow();

      BrowserTestUtils.addTab(win.gBrowser, "https://example.com/");

      Assert.equal(
        Glean.smartWindow.tabsOpened.testGetValue(),
        1,
        "tabs_opened counter was incremented"
      );
    });
  });
});

/**
 * Awaits an asynchronous telemetry recorder called by the action under test.
 *
 * @param {object} sandbox - The test's Sinon sandbox.
 * @param {object} owner - The object containing the recorder.
 * @param {string} method - The recorder's method name.
 * @param {Function} [matches] - Whether the call belongs to this action.
 * @returns {Promise<void>}
 */
function promiseTelemetryRecording(
  sandbox,
  owner,
  method,
  matches = () => true
) {
  const { promise, resolve } = Promise.withResolvers();
  const original = owner[method];
  sandbox.stub(owner, method).callsFake(function (...args) {
    const recorded = original.apply(this, args);
    if (matches(...args)) {
      resolve(recorded);
    }
    return recorded;
  });
  return promise;
}
