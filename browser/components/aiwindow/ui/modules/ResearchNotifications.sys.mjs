/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  ResearchAgent,
  RESEARCH_STATUS,
  RESEARCH_UPDATE_EVENT,
} from "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  URILoadingHelper: "resource:///modules/URILoadingHelper.sys.mjs",
});

const TASKS_PAGE_URL = "about:smartwindowtasks";

/**
 * @typedef {import("moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs").ResearchReportRecord} ResearchReportRecord
 */

/**
 * What `research:update` sends: the report, or only its id once it's deleted.
 *
 * @typedef {ResearchReportRecord | {id: string, reportId: string, deleted: true}} ResearchUpdate
 */

/**
 * A report tracked in a window.
 *
 * @typedef {object} TrackedReport
 * @property {?string} status - The status its bar last showed, with creating
 *   counted as running
 * @property {?Element} bar - The bar while it's shown
 */

/**
 * What the bar shows for each status a report can be in. Other statuses
 * have no bar. Each label gets the report's short title as `$topic`.
 * `onClick` runs for the main button, and returns true to keep the bar open.
 *
 * @type {Record<string, {
 *   label: string,
 *   priority: string,
 *   type?: string,
 *   button: string,
 *   onClick: (window: ChromeWindow, reportId: string) => ?boolean,
 * }>}
 */
const BARS = {
  [RESEARCH_STATUS.RUNNING]: {
    label: "smartwindow-research-notification-running",
    priority: "PRIORITY_INFO_MEDIUM",
    button: "smartwindow-research-notification-stop-and-delete",
    onClick: (window, reportId) => {
      confirmDelete(window, reportId).catch(console.error);
      return true;
    },
  },
  [RESEARCH_STATUS.READY]: {
    label: "smartwindow-research-notification-ready",
    priority: "PRIORITY_INFO_MEDIUM",
    type: "success",
    button: "smartwindow-research-notification-open",
    onClick: openReport,
  },
  [RESEARCH_STATUS.FAILED]: {
    label: "smartwindow-research-notification-failed",
    priority: "PRIORITY_CRITICAL_MEDIUM",
    button: "smartwindow-research-notification-try-again",
    onClick: (_window, reportId) => {
      ResearchAgent.retry(reportId).catch(console.error);
      return true;
    },
  },
};

/**
 * Asks the user to confirm, then stops and deletes a running report. Its bar
 * closes once the report is deleted.
 *
 * @param {ChromeWindow} window
 * @param {string} reportId
 */
async function confirmDelete(window, reportId) {
  const [title, message, keepGoing, deleteReport] =
    await window.document.l10n.formatValues([
      "smartwindow-research-delete-dialog-title",
      "smartwindow-research-delete-dialog-message",
      "smartwindow-research-delete-dialog-cancel",
      "smartwindow-research-delete-dialog-confirm",
    ]);
  const {
    BUTTON_POS_0,
    BUTTON_POS_1,
    BUTTON_POS_1_DEFAULT,
    BUTTON_TITLE_IS_STRING,
  } = Ci.nsIPromptService;
  // Closing the prompt counts as the second button, Keep going.
  const result = await Services.prompt.asyncConfirmEx(
    window.browsingContext,
    Ci.nsIPrompt.MODAL_TYPE_WINDOW,
    title,
    message,
    BUTTON_TITLE_IS_STRING * BUTTON_POS_0 +
      BUTTON_TITLE_IS_STRING * BUTTON_POS_1 +
      BUTTON_POS_1_DEFAULT,
    deleteReport,
    keepGoing,
    null,
    null,
    false,
    { useTitle: true }
  );
  if (result.get("buttonNumClicked") === 0) {
    await ResearchAgent.deleteReport(reportId);
  }
}

/**
 * Opens a finished report, or switches to its tab if it's already open.
 *
 * @param {ChromeWindow} window
 * @param {string} reportId
 */
function openReport(window, reportId) {
  const report = ResearchAgent.getReport(reportId);
  if (report?.status !== RESEARCH_STATUS.READY || !report.slug) {
    return;
  }
  lazy.URILoadingHelper.switchToTabHavingURI(
    window,
    lazy.AITab.buildViewerURL(report.slug),
    true,
    {}
  );
}

/**
 * The bars a browser window shows above all its tabs for the research reports
 * started in it, one per report. Each bar follows its report: researching,
 * then ready to open or couldn't finish. Closing a bar leaves the report
 * running, and the next status change shows it again.
 */
export class ResearchNotifications {
  /** @type {WeakMap<ChromeWindow, ResearchNotifications>} */
  static #byWindow = new WeakMap();

  /**
   * Shows a bar in the window for a report started there, and keeps it up to
   * date until the report is deleted or the window closes.
   *
   * @param {ChromeWindow} window
   * @param {string} reportId
   */
  static track(window, reportId) {
    let notifications = this.#byWindow.get(window);
    if (!notifications) {
      notifications = new ResearchNotifications(window);
      this.#byWindow.set(window, notifications);
    }
    notifications.#track(reportId);
  }

  /** @type {ChromeWindow} */
  #window;

  /**
   * The reports tracked in this window, by id.
   *
   * @type {Map<string, TrackedReport>}
   */
  #reports = new Map();

  /**
   * Listens for research updates while the window tracks reports.
   *
   * @param {string} _event
   * @param {ResearchUpdate} report
   */
  #onUpdate = (_event, report) => this.#update(report);

  #onUnload = () => this.#destroy();

  /**
   * Starts listening for research updates and for the window closing. Use
   * `ResearchNotifications.track` rather than creating one directly.
   *
   * @param {ChromeWindow} window
   */
  constructor(window) {
    this.#window = window;
    ResearchAgent.on(RESEARCH_UPDATE_EVENT, this.#onUpdate);
    window.addEventListener("unload", this.#onUnload, { once: true });
  }

  /**
   * Starts tracking a report and shows its bar for the status it's in now.
   *
   * @param {string} reportId
   */
  #track(reportId) {
    if (this.#reports.has(reportId)) {
      return;
    }
    this.#reports.set(reportId, { status: null, bar: null });
    const report = ResearchAgent.getReport(reportId);
    if (report) {
      this.#update(report);
    }
  }

  /**
   * Stops listening and forgets the window, once its reports are all deleted
   * or it closes. Its next report starts over.
   */
  #destroy() {
    ResearchAgent.off(RESEARCH_UPDATE_EVENT, this.#onUpdate);
    this.#window.removeEventListener("unload", this.#onUnload);
    ResearchNotifications.#byWindow.delete(this.#window);
  }

  /**
   * Updates a tracked report's bar. The bar is replaced when the status
   * changes, so a closed bar comes back then, and closes when the report is
   * deleted. Steps within a status leave it alone.
   *
   * @param {ResearchUpdate} report
   */
  #update(report) {
    const entry = this.#reports.get(report.reportId);
    if (!entry) {
      return;
    }
    if (report.deleted) {
      entry.bar?.close();
      this.#reports.delete(report.reportId);
      if (!this.#reports.size) {
        this.#destroy();
      }
      return;
    }
    const status =
      report.status === RESEARCH_STATUS.CREATING
        ? RESEARCH_STATUS.RUNNING
        : report.status;
    if (status === entry.status) {
      return;
    }
    entry.status = status;
    entry.bar?.close();
    entry.bar = null;
    this.#show(report, status, entry).catch(console.error);
  }

  /**
   * Shows the bar for a status, if it has one. The bar is closed again if the
   * report moved on or was deleted while it was being added.
   *
   * @param {ResearchReportRecord} report
   * @param {string} status - The status to show, with creating counted as
   *   running
   * @param {TrackedReport} entry - The report's tracking entry, which keeps
   *   the bar
   */
  async #show(report, status, entry) {
    const config = BARS[status];
    if (!config) {
      return;
    }
    const { reportId } = report;
    const box = this.#window.gNotificationBox;
    const bar = await box.appendNotification(
      `research-report-${reportId}`,
      {
        label: {
          "l10n-id": config.label,
          "l10n-args": { topic: report.shortTitle },
        },
        priority: box[config.priority],
      },
      [
        {
          "l10n-id": "smartwindow-research-notification-manage",
          link: TASKS_PAGE_URL,
          callback: () => {
            lazy.URILoadingHelper.switchToTabHavingURI(
              this.#window,
              TASKS_PAGE_URL,
              true,
              {}
            );
            return true;
          },
        },
        {
          "l10n-id": config.button,
          primary: true,
          callback: () => config.onClick(this.#window, reportId),
        },
      ]
    );
    if (config.type) {
      bar.setAttribute("type", config.type);
    }
    // The link would open the Tasks page itself with a null principal, which
    // about: pages refuse, so the callback opens it instead.
    bar.addEventListener(
      "click",
      event => {
        if (event.target.classList.contains("notification-link")) {
          event.preventDefault();
        }
      },
      true
    );
    // Clicking the link, or a button on Windows and Linux, would focus it.
    // Focus moving in from another document, such as the smartbar, focuses the
    // window, which restarts the bar's click delay and drops the click.
    bar.addEventListener(
      "mousedown",
      event => {
        if (event.target.matches(".notification-link, .notification-button")) {
          event.preventDefault();
        }
      },
      true
    );
    if (entry.status !== status || !this.#reports.has(reportId)) {
      bar.close();
      return;
    }
    bar.eventCallback = event => {
      if (event === "disconnected" && entry.bar === bar) {
        entry.bar = null;
      }
    };
    entry.bar = bar;
  }
}
