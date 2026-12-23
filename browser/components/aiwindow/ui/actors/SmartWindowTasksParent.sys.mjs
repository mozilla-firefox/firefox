/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  MonitorAgent:
    "moz-src:///browser/components/aiwindow/models/agents/MonitorAgent.sys.mjs",
  MONITOR_BLOCKED_STATE_CHANGED_TOPIC:
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs",
  MonitorUIUtils:
    "moz-src:///browser/components/aiwindow/ui/modules/MonitorUIUtils.sys.mjs",
  TOTAL_NUM_MONITORS:
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs",
  TOTAL_NUM_URLS_IN_MONITOR:
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs",
  SCHEDULE_TYPES:
    "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs",
  ResearchAgent:
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs",
  RESEARCH_STATUS:
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs",
  RESEARCH_UPDATE_EVENT:
    "moz-src:///browser/components/aiwindow/models/agents/ResearchAgent.sys.mjs",
  URILoadingHelper: "resource:///modules/URILoadingHelper.sys.mjs",
});

/**
 * What the tasks page shows for a research report
 *
 * @typedef {object} ResearchReportItem
 * @property {string} id - The report id
 * @property {string} title - The generated report title, or the topic until
 *   there is one
 * @property {string} shortTitle - Short title derived from the topic
 * @property {string} topic - What the user asked to research
 * @property {string} status - One of RESEARCH_STATUS
 * @property {number} startedAt - Epoch ms when the report started
 * @property {?number} finishedAt - Epoch ms when it ended, or null
 * @property {Array<{url: string, fromTab: boolean}>} sources - Pages the
 *   report read, and whether each was one of the user's tabs
 * @property {boolean} hasReport - Whether there is a finished report to open
 */

/**
 * @param {object} report - A ResearchReportRecord from ResearchAgent
 * @returns {ResearchReportItem}
 */
function toResearchReportItem(report) {
  return {
    id: report.reportId,
    title: report.reportTitle || report.topic,
    shortTitle: report.shortTitle || report.topic,
    topic: report.topic,
    status: report.status,
    startedAt: report.startedAt,
    finishedAt: report.finishedAt,
    sources: report.sources
      .filter(source => source.extracted)
      .map(source => ({
        url: source.url,
        fromTab: source.id.startsWith("tab_"),
      })),
    hasReport: report.status === lazy.RESEARCH_STATUS.READY && !!report.slug,
  };
}

/**
 * JSWindowActor to handle communication between SmartWindowTasks UI and
 * MonitorAgent and ResearchAgent.
 */
export class SmartWindowTasksParent extends JSWindowActorParent {
  #messageHandlers = new Map([
    ["SmartWindowTasks:ListMonitors", this.#handleListMonitors.bind(this)],
    ["SmartWindowTasks:CreateMonitor", this.#handleCreateMonitor.bind(this)],
    ["SmartWindowTasks:DeleteMonitor", this.#handleDeleteMonitor.bind(this)],
    ["SmartWindowTasks:UpdateMonitor", this.#handleUpdateMonitor.bind(this)],
    ["SmartWindowTasks:RunMonitor", this.#handleRunMonitor.bind(this)],
    ["SmartWindowTasks:PauseMonitor", this.#handlePauseMonitor.bind(this)],
    ["SmartWindowTasks:GetConstants", this.#handleGetConstants.bind(this)],
    ["SmartWindowTasks:OpenUrl", this.#handleOpenUrl.bind(this)],
    ["SmartWindowTasks:ListResearch", this.#handleListResearch.bind(this)],
    [
      "SmartWindowTasks:OpenResearchReport",
      this.#handleOpenResearchReport.bind(this),
    ],
    [
      "SmartWindowTasks:DeleteResearchReport",
      this.#handleDeleteResearchReport.bind(this),
    ],
  ]);

  #observer = {
    observe: () => {
      this.sendAsyncMessage("SmartWindowTasks:BlockedStateChanged");
    },
  };

  // Tells the page a research report changed, so it reloads the list. Only
  // set while the actor listens for research updates.
  #onResearchUpdate = null;

  actorCreated() {
    Services.obs.addObserver(
      this.#observer,
      lazy.MONITOR_BLOCKED_STATE_CHANGED_TOPIC
    );
    if (lazy.ResearchAgent.isEnabled) {
      this.#onResearchUpdate = () =>
        this.sendAsyncMessage("SmartWindowTasks:ResearchChanged");
      lazy.ResearchAgent.on(lazy.RESEARCH_UPDATE_EVENT, this.#onResearchUpdate);
    }
  }

  didDestroy() {
    Services.obs.removeObserver(
      this.#observer,
      lazy.MONITOR_BLOCKED_STATE_CHANGED_TOPIC
    );
    if (this.#onResearchUpdate) {
      lazy.ResearchAgent.off(
        lazy.RESEARCH_UPDATE_EVENT,
        this.#onResearchUpdate
      );
      this.#onResearchUpdate = null;
    }
  }

  async receiveMessage({ data, name }) {
    const handler = this.#messageHandlers.get(name);

    if (!handler) {
      console.warn(`SmartWindowTasksParent received unknown message: ${name}`);
      return null;
    }

    return handler(data);
  }

  async #handleListMonitors() {
    try {
      const monitors = await lazy.MonitorAgent.listMonitors();
      // Resolve page titles
      await Promise.all(
        monitors.map(async monitor => {
          monitor.watchUrlTitles =
            await lazy.MonitorUIUtils.resolveWatchUrlTitles(monitor.watchUrls);
        })
      );
      return { success: true, monitors };
    } catch (error) {
      console.error("Failed to list monitors:", error);
      return { success: false, error: error.message, code: error.code };
    }
  }

  async #handleCreateMonitor(data) {
    try {
      const monitor = await lazy.MonitorAgent.createMonitor(data);
      return { success: true, monitor };
    } catch (error) {
      console.error("Failed to create monitor:", error);
      return { success: false, error: error.message, code: error.code };
    }
  }

  async #handleDeleteMonitor(data) {
    // Check if we're in test mode - tests can pass skipConfirmation flag
    const skipConfirmation = data.skipConfirmation === true;
    return lazy.MonitorUIUtils.deleteMonitorWithConfirmation(
      this.browsingContext,
      data.id,
      skipConfirmation
    );
  }

  async #handleUpdateMonitor(data) {
    try {
      const monitor = await lazy.MonitorAgent.updateMonitor(
        data.id,
        data.updates
      );
      return { success: true, monitor };
    } catch (error) {
      console.error("Failed to update monitor:", error);
      return { success: false, error: error.message, code: error.code };
    }
  }

  async #handleRunMonitor(data) {
    try {
      const result = await lazy.MonitorAgent.runNow(data.id);
      return { success: true, result };
    } catch (error) {
      console.error("Failed to run monitor:", error);
      return { success: false, error: error.message, code: error.code };
    }
  }

  async #handlePauseMonitor(data) {
    try {
      await lazy.MonitorAgent.pauseMonitor(data.id, data.pause);
      return { success: true };
    } catch (error) {
      console.error("Failed to pause monitor:", error);
      return { success: false, error: error.message, code: error.code };
    }
  }

  #handleOpenUrl(data) {
    return lazy.MonitorUIUtils.openMonitorUrl(
      this.browsingContext.topChromeWindow,
      data?.url
    );
  }

  async #handleListResearch() {
    try {
      const reports = await lazy.ResearchAgent.listReports();
      return { success: true, reports: reports.map(toResearchReportItem) };
    } catch (error) {
      console.error("Failed to list research reports:", error);
      return { success: false, error: error.message, code: error.code };
    }
  }

  /**
   * Opens a finished report's smart page. Content only names the report; the
   * page address comes from the stored report.
   *
   * @param {{reportId: string}} data
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async #handleOpenResearchReport(data) {
    try {
      const report = await lazy.ResearchAgent.getReport(data?.reportId);
      if (report?.status !== lazy.RESEARCH_STATUS.READY || !report.slug) {
        return { success: false, error: "No finished report with that id" };
      }
      const window = this.browsingContext.topChromeWindow;
      if (!window) {
        return { success: false, error: "No chrome window" };
      }
      lazy.URILoadingHelper.switchToTabHavingURI(
        window,
        lazy.AITab.buildViewerURL(report.slug),
        true,
        {}
      );
      return { success: true };
    } catch (error) {
      console.error("Failed to open research report:", error);
      return { success: false, error: error.message, code: error.code };
    }
  }

  /**
   * Deletes a report, stopping its run first if it's still going, along with
   * its smart page and conversation.
   *
   * @param {{reportId: string}} data
   * @returns {Promise<{success: boolean, reportId: string, error?: string}>}
   *   The reply names the report, so the page can tell which delete it's for.
   */
  async #handleDeleteResearchReport(data) {
    const reportId = data?.reportId;
    try {
      const deleted = await lazy.ResearchAgent.deleteReport(reportId);
      return deleted
        ? { success: true, reportId }
        : { success: false, reportId, error: "No report with that id" };
    } catch (error) {
      console.error("Failed to delete research report:", error);
      return {
        success: false,
        reportId,
        error: error.message,
        code: error.code,
      };
    }
  }

  #handleGetConstants() {
    return {
      success: true,
      constants: {
        TOTAL_NUM_MONITORS: lazy.TOTAL_NUM_MONITORS,
        TOTAL_NUM_URLS_IN_MONITOR: lazy.TOTAL_NUM_URLS_IN_MONITOR,
        SCHEDULE_TYPES: lazy.SCHEDULE_TYPES,
        isMonitorRegionSupported:
          lazy.MonitorUIUtils.isMonitorRegionSupported(),
        isBlocked: lazy.MonitorAgent.isBlocked,
        researchEnabled: lazy.ResearchAgent.isEnabled,
        smartWindowSupportUrl:
          Services.urlFormatter.formatURLPref("app.support.baseURL") +
          "smart-window",
      },
    };
  }
}
