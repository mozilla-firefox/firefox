/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The bars a window shows for the research reports started in it.
 */

"use strict";

const { ResearchAgent, RESEARCH_UPDATE_EVENT } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs"
);
const { ResearchNotifications } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ResearchNotifications.sys.mjs"
);
const { AITab } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs"
);
const { PromptTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromptTestUtils.sys.mjs"
);

const RUNNING_REPORT = {
  id: "report-gear",
  reportId: "report-gear",
  shortTitle: "Havasupai gear",
  status: "running",
  phase: "searching",
  slug: "",
};

const OTHER_REPORT = {
  id: "report-kyoto",
  reportId: "report-kyoto",
  shortTitle: "Kyoto base",
  status: "creating",
  phase: "generating_queries",
  slug: "",
};

function getBar(reportId, win = window) {
  return win.gNotificationBox.getNotificationWithValue(
    `research-report-${reportId}`
  );
}

function waitForBar(reportId, check = () => true, win = window) {
  return TestUtils.waitForCondition(() => {
    const bar = getBar(reportId, win);
    return bar && check(bar) && bar;
  }, `Waiting for the bar of ${reportId}`);
}

function getButton(bar, l10nId) {
  return bar.querySelector(`[data-l10n-id="${l10nId}"]`);
}

async function clickButton(bar, l10nId) {
  await TestUtils.waitForCondition(
    () => !bar._clickjackingDelayActive,
    "Wait for the bar buttons to accept clicks"
  );
  getButton(bar, l10nId).click();
}

/**
 * Answers the window's delete confirmation.
 *
 * @param {object} options
 * @param {boolean} options.confirm - Whether to delete or keep going.
 * @returns {Promise<object>} The prompt's title, message and button labels.
 */
async function answerDeleteDialog({ confirm }) {
  const dialog = await PromptTestUtils.waitForPrompt(window, {
    modalType: Services.prompt.MODAL_TYPE_WINDOW,
    promptType: "confirmEx",
  });
  const { title, text, button0Label, button1Label } = dialog.args;
  await PromptTestUtils.handlePrompt(dialog, {
    buttonNumClick: confirm ? 0 : 1,
  });
  return { title, text, button0Label, button1Label };
}

describe("ResearchNotifications", () => {
  usePrefs([["browser.smartwindow.research.enabled", true]]);
  const sandbox = useSandbox();
  let gReports;
  let gListeners;

  function sendUpdate(report) {
    if (report.deleted) {
      gReports.delete(report.reportId);
    } else {
      gReports.set(report.reportId, report);
    }
    for (const listener of gListeners) {
      listener(RESEARCH_UPDATE_EVENT, report);
    }
  }

  function track(report) {
    gReports.set(report.reportId, report);
    ResearchNotifications.track(window, report.reportId);
  }

  beforeEach(() => {
    gReports = new Map();
    gListeners = new Set();
    sandbox
      .stub(ResearchAgent, "on")
      .callsFake((_event, listener) => gListeners.add(listener));
    sandbox
      .stub(ResearchAgent, "off")
      .callsFake((_event, listener) => gListeners.delete(listener));
    sandbox
      .stub(ResearchAgent, "getReport")
      .callsFake(reportId => gReports.get(reportId) ?? null);
    sandbox.stub(ResearchAgent, "deleteReport").resolves(true);
    sandbox.stub(ResearchAgent, "retry").resolves({});
  });

  afterEach(() => {
    for (const reportId of [...gReports.keys()]) {
      sendUpdate({ id: reportId, reportId, deleted: true });
    }
    gNotificationBox.removeAllNotifications(true);
  });

  it("shows a bar while a report is researched", async () => {
    track(RUNNING_REPORT);

    const bar = await waitForBar(RUNNING_REPORT.reportId);
    Assert.equal(bar.getAttribute("type"), "info", "It is an info bar");
    Assert.equal(
      bar.messageL10nId,
      "smartwindow-research-notification-running",
      "It says the report is being researched"
    );
    Assert.deepEqual(
      bar.messageL10nArgs,
      { topic: "Havasupai gear" },
      "It names what is researched"
    );
    Assert.equal(
      getButton(bar, "smartwindow-research-notification-manage").href,
      "about:smartwindowtasks",
      "It links to the Tasks page"
    );
    Assert.ok(
      getButton(bar, "smartwindow-research-notification-stop-and-delete"),
      "It offers to stop and delete the report"
    );
    Assert.ok(bar.dismissable, "It can be closed");
  });

  it("switches to the Tasks page from the link and keeps the bar", async () => {
    const switchStub = sandbox.stub(URILoadingHelper, "switchToTabHavingURI");
    const tabCount = gBrowser.tabs.length;
    track(RUNNING_REPORT);
    const bar = await waitForBar(RUNNING_REPORT.reportId);

    await clickButton(bar, "smartwindow-research-notification-manage");

    Assert.ok(
      switchStub.calledOnceWith(window, "about:smartwindowtasks", true),
      "The link switches to the Tasks page"
    );
    Assert.equal(
      gBrowser.tabs.length,
      tabCount,
      "The link opens no tab itself"
    );
    Assert.equal(getBar(RUNNING_REPORT.reportId), bar, "The bar stays open");
  });

  it("stacks one bar per report, newest first", async () => {
    track(RUNNING_REPORT);
    await waitForBar(RUNNING_REPORT.reportId);
    track(OTHER_REPORT);
    await waitForBar(OTHER_REPORT.reportId);

    const values = gNotificationBox.allNotifications.map(bar =>
      bar.getAttribute("value")
    );
    Assert.deepEqual(
      values,
      ["research-report-report-kyoto", "research-report-report-gear"],
      "Each report has its own bar, newest first"
    );
  });

  it("keeps the same bar while a report moves between steps", async () => {
    track(OTHER_REPORT);
    const bar = await waitForBar(OTHER_REPORT.reportId);

    sendUpdate({ ...OTHER_REPORT, status: "running", phase: "searching" });
    sendUpdate({ ...OTHER_REPORT, status: "running", phase: "reading" });

    Assert.equal(
      getBar(OTHER_REPORT.reportId),
      bar,
      "Moving from creating to running and between steps keeps the bar"
    );
  });

  it("shows that the report is ready and opens it", async () => {
    const switchStub = sandbox.stub(URILoadingHelper, "switchToTabHavingURI");
    track(RUNNING_REPORT);
    await waitForBar(RUNNING_REPORT.reportId);

    sendUpdate({ ...RUNNING_REPORT, status: "ready", slug: "havasupai-gear" });
    const bar = await waitForBar(
      RUNNING_REPORT.reportId,
      b => b.getAttribute("type") == "success"
    );
    Assert.equal(
      bar.messageL10nId,
      "smartwindow-research-notification-ready",
      "It says the report is ready"
    );
    Assert.deepEqual(
      bar.messageL10nArgs,
      { topic: "Havasupai gear" },
      "It names which report is ready"
    );
    Assert.ok(
      getButton(bar, "smartwindow-research-notification-manage"),
      "It still links to the Tasks page"
    );

    await clickButton(bar, "smartwindow-research-notification-open");
    Assert.ok(
      switchStub.calledOnceWith(
        window,
        AITab.buildViewerURL("havasupai-gear"),
        true
      ),
      "Open shows the report"
    );
  });

  it("shows that the report couldn't finish and tries again", async () => {
    track(RUNNING_REPORT);
    await waitForBar(RUNNING_REPORT.reportId);

    sendUpdate({ ...RUNNING_REPORT, status: "failed" });
    const bar = await waitForBar(
      RUNNING_REPORT.reportId,
      b => b.messageL10nId == "smartwindow-research-notification-failed"
    );
    Assert.equal(bar.getAttribute("type"), "critical", "It is an error bar");
    Assert.deepEqual(
      bar.messageL10nArgs,
      { topic: "Havasupai gear" },
      "It names which report couldn't finish"
    );

    await clickButton(bar, "smartwindow-research-notification-try-again");
    Assert.ok(
      ResearchAgent.retry.calledOnceWith(RUNNING_REPORT.reportId),
      "Try again restarts the report"
    );
    Assert.equal(
      getBar(RUNNING_REPORT.reportId),
      bar,
      "The bar stays until the report restarts"
    );

    sendUpdate({ ...RUNNING_REPORT, status: "creating" });
    await waitForBar(
      RUNNING_REPORT.reportId,
      b => b.messageL10nId == "smartwindow-research-notification-running"
    );
  });

  it("keeps the failed bar when the report can't restart", async () => {
    ResearchAgent.retry.rejects(new Error("Too many reports running"));
    track(RUNNING_REPORT);
    await waitForBar(RUNNING_REPORT.reportId);
    sendUpdate({ ...RUNNING_REPORT, status: "failed" });
    const bar = await waitForBar(
      RUNNING_REPORT.reportId,
      b => b.messageL10nId == "smartwindow-research-notification-failed"
    );

    await clickButton(bar, "smartwindow-research-notification-try-again");
    await TestUtils.waitForTick();

    Assert.equal(getBar(RUNNING_REPORT.reportId), bar, "The failed bar stays");
  });

  it("stops and deletes the report once the user confirms", async () => {
    ResearchAgent.deleteReport.callsFake(async reportId => {
      sendUpdate({ id: reportId, reportId, deleted: true });
      return true;
    });
    track(RUNNING_REPORT);
    const bar = await waitForBar(RUNNING_REPORT.reportId);

    await clickButton(bar, "smartwindow-research-notification-stop-and-delete");
    const prompt = await answerDeleteDialog({ confirm: true });

    Assert.deepEqual(
      prompt,
      {
        title: "Are you sure you want to delete this report?",
        text: "Research will stop and you’ll lose what’s been found so far.",
        button0Label: "Delete report",
        button1Label: "Keep going",
      },
      "The confirmation asks about deleting the report"
    );
    await TestUtils.waitForCondition(
      () => ResearchAgent.deleteReport.calledOnceWith(RUNNING_REPORT.reportId),
      "Waiting for the report to be deleted"
    );
    Assert.ok(!getBar(RUNNING_REPORT.reportId), "The bar closes");
  });

  it("keeps the report and its bar when the user keeps going", async () => {
    track(RUNNING_REPORT);
    const bar = await waitForBar(RUNNING_REPORT.reportId);

    await clickButton(bar, "smartwindow-research-notification-stop-and-delete");
    await answerDeleteDialog({ confirm: false });

    Assert.ok(ResearchAgent.deleteReport.notCalled, "The report is kept");
    Assert.equal(getBar(RUNNING_REPORT.reportId), bar, "The bar stays open");
  });

  it("closes the bar when the report is stopped or deleted elsewhere", async () => {
    track(RUNNING_REPORT);
    track(OTHER_REPORT);
    await waitForBar(RUNNING_REPORT.reportId);
    await waitForBar(OTHER_REPORT.reportId);

    sendUpdate({ ...RUNNING_REPORT, status: "stopped" });
    sendUpdate({ ...OTHER_REPORT, deleted: true });

    await TestUtils.waitForCondition(
      () => !getBar(RUNNING_REPORT.reportId) && !getBar(OTHER_REPORT.reportId),
      "Waiting for both bars to close"
    );
  });

  it("shows a closed bar again on the next status change", async () => {
    track(RUNNING_REPORT);
    const bar = await waitForBar(RUNNING_REPORT.reportId);
    bar.dismiss();
    Assert.ok(!getBar(RUNNING_REPORT.reportId), "The bar is closed");

    sendUpdate({ ...RUNNING_REPORT, phase: "reading" });
    Assert.ok(
      !getBar(RUNNING_REPORT.reportId),
      "A new step of the same status doesn't bring it back"
    );

    sendUpdate({ ...RUNNING_REPORT, status: "ready", slug: "havasupai-gear" });
    await waitForBar(
      RUNNING_REPORT.reportId,
      b => b.messageL10nId == "smartwindow-research-notification-ready"
    );
  });

  it("stops listening once its reports are deleted", async () => {
    track(RUNNING_REPORT);
    await waitForBar(RUNNING_REPORT.reportId);
    Assert.equal(gListeners.size, 1, "The window listens for updates");

    sendUpdate({ ...RUNNING_REPORT, deleted: true });
    Assert.equal(gListeners.size, 0, "The window stopped listening");
  });

  it("only shows the bar in the window that started the report", async () => {
    const otherWindow = await BrowserTestUtils.openNewBrowserWindow();
    track(RUNNING_REPORT);
    await waitForBar(RUNNING_REPORT.reportId);

    Assert.ok(
      !getBar(RUNNING_REPORT.reportId, otherWindow),
      "The other window shows no bar"
    );
    await BrowserTestUtils.closeWindow(otherWindow);
  });

  describe("with the notification click delay enabled", () => {
    // The test profile turns the delay off, and a window's notification box
    // reads it once, so a new window stands in for a release build. Buttons
    // take focus on click as they do on Windows and Linux.
    usePrefs([
      ["security.notification_enable_delay", 500],
      ["accessibility.mouse_focuses_formcontrol", 1],
    ]);
    let gWindow;

    beforeEach(async () => {
      gWindow = await BrowserTestUtils.openNewBrowserWindow();
    });

    afterEach(async () => {
      await BrowserTestUtils.closeWindow(gWindow);
    });

    /**
     * Shows a bar for `report` in the test window, then focuses a field in
     * another document of the window, as the smartbar is, once the bar
     * accepts clicks.
     *
     * @param {object} report
     * @returns {Promise<Element>} The bar
     */
    async function showBarWithFocusElsewhere(report) {
      const browser = gWindow.gBrowser.selectedBrowser;
      BrowserTestUtils.startLoadingURIString(browser, "about:preferences");
      await BrowserTestUtils.browserLoaded(browser);
      gReports.set(report.reportId, report);
      ResearchNotifications.track(gWindow, report.reportId);
      const bar = await waitForBar(report.reportId, undefined, gWindow);
      await TestUtils.waitForCondition(
        () => !bar._clickjackingDelayActive,
        "Waiting for the bar to accept clicks"
      );
      const field = browser.contentDocument.getElementById("searchInput");
      if (!field.matches(":focus-within")) {
        const focused = BrowserTestUtils.waitForEvent(field, "focusin");
        field.focus();
        await focused;
      }
      return bar;
    }

    it("opens the Tasks page on the first click", async () => {
      const switchStub = sandbox.stub(URILoadingHelper, "switchToTabHavingURI");
      const bar = await showBarWithFocusElsewhere(RUNNING_REPORT);

      EventUtils.synthesizeMouseAtCenter(
        getButton(bar, "smartwindow-research-notification-manage"),
        {},
        gWindow
      );

      Assert.ok(
        switchStub.calledOnceWith(gWindow, "about:smartwindowtasks", true),
        "One click switches to the Tasks page"
      );
    });

    it("runs a button on the first click", async () => {
      const bar = await showBarWithFocusElsewhere({
        ...RUNNING_REPORT,
        status: "failed",
      });

      EventUtils.synthesizeMouseAtCenter(
        getButton(bar, "smartwindow-research-notification-try-again"),
        {},
        gWindow
      );

      Assert.ok(
        ResearchAgent.retry.calledOnceWith(RUNNING_REPORT.reportId),
        "One click tries again"
      );
    });
  });
});
