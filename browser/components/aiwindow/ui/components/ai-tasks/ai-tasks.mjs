/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/agent-monitor-item.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/monitors-display.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/monitor-icon.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/research-display.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-select.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-textarea.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/panel-list.mjs";

// Default constants - will be overridden by values from the actor
const DEFAULT_CONSTANTS = {
  TOTAL_NUM_MONITORS: 15,
  TOTAL_NUM_URLS_IN_MONITOR: 5,
  SCHEDULE_TYPES: {
    DAILY: "daily",
    WEEKLY: "weekly",
  },
  isMonitorRegionSupported: true,
  isBlocked: false,
  researchEnabled: false,
  smartWindowSupportUrl: "https://support.mozilla.org/kb/smart-window",
};

// How long to wait for a burst of research updates to settle before reloading
// the reports.
const RESEARCH_RELOAD_DELAY_MS = 250;

// Actor action constants - must match the event names in SmartWindowTasksChild
const TASKS_ACTIONS = {
  REQUEST_CONSTANTS: "RequestConstants",
  REQUEST_LIST_MONITORS: "RequestListMonitors",
  REQUEST_CREATE_MONITOR: "RequestCreateMonitor",
  REQUEST_DELETE_MONITOR: "RequestDeleteMonitor",
  REQUEST_UPDATE_MONITOR: "RequestUpdateMonitor",
  REQUEST_RUN_MONITOR: "RequestRunMonitor",
  REQUEST_PAUSE_MONITOR: "RequestPauseMonitor",
  REQUEST_OPEN_URL: "RequestOpenUrl",
  REQUEST_LIST_RESEARCH: "RequestListResearch",
  REQUEST_OPEN_RESEARCH_REPORT: "RequestOpenResearchReport",
  REQUEST_DELETE_RESEARCH_REPORT: "RequestDeleteResearchReport",
};

/**
 * AI Tasks component for displaying and managing tasks.
 *
 * The create form and the monitor cards are both `agent-monitor-item`, shared
 * with the chat. This component only owns the actor plumbing: it turns the
 * card's bubbling events into actor requests and reloads the list.
 *
 * @property {Array} monitors - Monitors loaded from the MonitorAgent
 * @property {Array} researchReports - Research reports loaded from the
 *   ResearchAgent
 * @property {boolean} dialogOpen - Whether the create dialog is open
 */
export class AITasks extends MozLitElement {
  static properties = {
    monitors: { type: Array },
    researchReports: { type: Array },
    dialogOpen: { type: Boolean, state: true },
  };

  constructor() {
    super();
    // Use default constants initially, will be updated from actor
    this._constants = { ...DEFAULT_CONSTANTS };
    this.monitors = [];
    this.researchReports = [];
    this.dialogOpen = false;
  }

  // ===== Lifecycle Methods =====

  async connectedCallback() {
    super.connectedCallback();
    // Try to initialize actor but don't block if it fails (e.g., in tests)
    this.#initializeActor().catch(error => {
      console.warn("Failed to initialize actor (expected in tests):", error);
    });
    // Load monitors async but don't block
    this.loadMonitors().catch(error => {
      console.warn("Failed to load monitors (expected in tests):", error);
    });
    this.loadResearchReports();

    // Bind event handlers for agent-monitor-item events
    this.boundHandleMonitorDelete = this.handleMonitorDelete.bind(this);
    this.boundHandleMonitorPause = this.handleMonitorPause.bind(this);
    this.boundHandleMonitorCheckNow = this.handleMonitorCheckNow.bind(this);
    this.boundHandleMonitorOpen = this.handleMonitorOpen.bind(this);
    this.boundHandleMonitorSubmit = this.handleMonitorSubmit.bind(this);
    this.boundHandleMonitorCancel = this.handleMonitorCancel.bind(this);
    this.boundHandleBlockedStateChanged =
      this.handleBlockedStateChanged.bind(this);
    this.boundHandleResearchReportOpen =
      this.handleResearchReportOpen.bind(this);
    this.boundHandleResearchReportDelete =
      this.handleResearchReportDelete.bind(this);
    this.boundHandleResearchChanged = this.handleResearchChanged.bind(this);
    this.boundHandleVisibilityChange = this.handleVisibilityChange.bind(this);

    window.addEventListener(
      "SmartWindowTasks:BlockedStateChanged",
      this.boundHandleBlockedStateChanged
    );
    window.addEventListener(
      "SmartWindowTasks:ResearchChanged",
      this.boundHandleResearchChanged
    );
    document.addEventListener(
      "visibilitychange",
      this.boundHandleVisibilityChange
    );

    // Listen for events bubbling up from the create dialog and from
    // monitors-display > agent-monitor-item
    this.addEventListener(
      "agent-monitor-item:delete",
      this.boundHandleMonitorDelete
    );
    this.addEventListener(
      "agent-monitor-item:pause",
      this.boundHandleMonitorPause
    );
    this.addEventListener(
      "agent-monitor-item:check-now",
      this.boundHandleMonitorCheckNow
    );
    this.addEventListener(
      "agent-monitor-item:submit",
      this.boundHandleMonitorSubmit
    );
    this.addEventListener(
      "AIChatContent:OpenLink",
      this.boundHandleMonitorOpen
    );
    this.addEventListener(
      "agent-monitor-item:cancel",
      this.boundHandleMonitorCancel
    );
    this.addEventListener(
      "research-report-item:open",
      this.boundHandleResearchReportOpen
    );
    this.addEventListener(
      "research-report-item:delete",
      this.boundHandleResearchReportDelete
    );
  }

  /**
   * Initializes the actor communication and loads constants from the parent process.
   *
   * @private
   */
  async #initializeActor() {
    try {
      // Get constants from the parent process
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_CONSTANTS
      );
      if (result?.success && result.constants) {
        // Store constants on the instance to avoid shared mutable state
        this._constants = Object.freeze(result.constants);
        // _constants is not a reactive property, so request a render to
        // reflect the actor-provided values (e.g. region support).
        this.requestUpdate();
      }
    } catch (error) {
      console.error("Failed to initialize SmartWindowTasks actor:", error);
    }
  }

  /**
   * Dispatches an action to the SmartWindowTasks actor and waits for a response.
   * This follows the same event-based pattern as ai-chat-content but adds
   * response handling for operations that need to return data.
   *
   * @param {string} action - The action name to dispatch (e.g., "RequestListMonitors")
   * @param {object} detail - Optional data to send with the action
   * @returns {Promise<object>} Promise that resolves with the response from the parent actor
   * @private
   */
  #dispatchTasksAction(action, detail = {}) {
    return new Promise((resolve, reject) => {
      const eventType = `SmartWindowTasks:${action}`;

      // Set up one-time listeners for response
      const handleResponse = event => {
        // Clean up the error listener to prevent memory leaks
        this.removeEventListener(`${eventType}:Error`, handleError);
        resolve(event.detail);
      };

      const handleError = event => {
        // Clean up the response listener to prevent memory leaks
        this.removeEventListener(`${eventType}:Response`, handleResponse);
        reject(new Error(event.detail?.error || "Operation failed"));
      };

      this.addEventListener(`${eventType}:Response`, handleResponse, {
        once: true,
      });
      this.addEventListener(`${eventType}:Error`, handleError, { once: true });

      // Dispatch the request event
      this.dispatchEvent(
        new CustomEvent(eventType, {
          bubbles: true,
          detail,
        })
      );
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();

    window.removeEventListener(
      "SmartWindowTasks:BlockedStateChanged",
      this.boundHandleBlockedStateChanged
    );
    window.removeEventListener(
      "SmartWindowTasks:ResearchChanged",
      this.boundHandleResearchChanged
    );
    document.removeEventListener(
      "visibilitychange",
      this.boundHandleVisibilityChange
    );
    clearTimeout(this.#researchReloadTimer);

    // Remove event listeners
    this.removeEventListener(
      "agent-monitor-item:delete",
      this.boundHandleMonitorDelete
    );
    this.removeEventListener(
      "agent-monitor-item:pause",
      this.boundHandleMonitorPause
    );
    this.removeEventListener(
      "agent-monitor-item:check-now",
      this.boundHandleMonitorCheckNow
    );
    this.removeEventListener(
      "agent-monitor-item:submit",
      this.boundHandleMonitorSubmit
    );
    this.removeEventListener(
      "AIChatContent:OpenLink",
      this.boundHandleMonitorOpen
    );
    this.removeEventListener(
      "agent-monitor-item:cancel",
      this.boundHandleMonitorCancel
    );
    this.removeEventListener(
      "research-report-item:open",
      this.boundHandleResearchReportOpen
    );
    this.removeEventListener(
      "research-report-item:delete",
      this.boundHandleResearchReportDelete
    );
  }

  // ===== Getters =====

  /**
   * Checks if the maximum number of active monitors has been reached.
   * Paused monitors do not count toward the limit.
   *
   * @returns {boolean} True if max active monitors reached, false otherwise
   */
  get isMaxMonitorsReached() {
    const activeCount = this.monitors.filter(monitor => monitor.enabled).length;
    return activeCount >= this._constants.TOTAL_NUM_MONITORS;
  }

  /**
   * Checks whether the current region supports monitors.
   *
   * @returns {boolean} True if monitors are supported in this region
   */
  get isMonitorRegionSupported() {
    return this._constants.isMonitorRegionSupported;
  }

  get #dialog() {
    return this.shadowRoot.querySelector("dialog");
  }

  /**
   * Refreshes the page when Smart Window is blocked or unblocked in AI
   * Controls.
   */
  async handleBlockedStateChanged() {
    await this.#initializeActor();
    if (this._constants.isBlocked) {
      this.closeDialog();
    }
    await this.loadMonitors();
    await this.loadResearchReports();
  }

  // ===== Dialog Management =====

  openDialog() {
    // The card is only rendered while the dialog is open so every open starts
    // from a blank form.
    this.dialogOpen = true;
    this.#dialog?.showModal();
  }

  closeDialog() {
    this.dialogOpen = false;
    this.#dialog?.close();
  }

  // ===== Monitor Management =====

  /**
   * Handles delete monitor event from agent-monitor-item.
   *
   * @param {CustomEvent} event - Event containing monitor id
   */
  async handleMonitorDelete(event) {
    const { id } = event.detail;
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_DELETE_MONITOR,
        { id }
      );
      // Only reload monitors if deletion actually occurred (not cancelled)
      if (result?.success && result?.deleted) {
        await this.loadMonitors(); // Refresh the list
      } else if (!result?.success) {
        console.error("Failed to delete monitor:", result?.error);
      }
      // If cancelled (result.success && result.cancelled), do nothing
    } catch (error) {
      console.error("Failed to delete monitor:", error);
    }
  }

  /**
   * Handles pause/unpause monitor event from agent-monitor-item.
   *
   * @param {CustomEvent} event - Event containing monitor id and paused state
   */
  async handleMonitorPause(event) {
    const { id, paused } = event.detail;
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_PAUSE_MONITOR,
        { id, pause: paused }
      );
      if (result?.success) {
        await this.loadMonitors(); // Refresh the list
      } else {
        console.error("Failed to pause monitor:", result?.error);
      }
    } catch (error) {
      console.error("Failed to pause monitor:", error);
    }
  }

  /**
   * Handles check now event from agent-monitor-item.
   *
   * @param {CustomEvent} event - Event containing monitor id
   */
  async handleMonitorCheckNow(event) {
    const { id } = event.detail;

    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_RUN_MONITOR,
        { id }
      );
      if (result?.success) {
        await this.loadMonitors(); // Refresh the list
      } else {
        console.error("Failed to run monitor check:", result?.error);
      }
    } catch (error) {
      console.error("Failed to run monitor check:", error);
    }
  }

  /**
   * Handles the open event from a watched page chip in agent-monitor-item.
   *
   * @param {CustomEvent} event - Event containing the page url
   */
  async handleMonitorOpen(event) {
    event.stopPropagation();

    const { url } = event.detail;
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_OPEN_URL,
        { url }
      );
      if (!result?.success) {
        console.error("Failed to open monitor URL:", result?.error);
      }
    } catch (error) {
      console.error("Failed to open monitor URL:", error);
    }
  }

  /**
   * Handles submit/update event from agent-monitor-item edit mode.
   * Handles the submit event from agent-monitor-item. The create dialog and the
   * edit form of an existing card share the event, so the mode picks the action.
   *
   * @param {CustomEvent} event - Event containing monitor data
   */
  handleMonitorSubmit(event) {
    if (event.detail?.mode === "create") {
      return this.createMonitor(event.detail);
    }
    return this.updateMonitor(event.detail);
  }

  /**
   * Closes the create dialog when its card is cancelled.
   */
  handleMonitorCancel() {
    this.closeDialog();
  }

  /**
   * Creates a monitor from the create card's form data.
   *
   * @param {object} detail - Submit event detail from agent-monitor-item
   */
  async createMonitor(detail) {
    const { monitorName, condition, watchUrls, schedule } = detail;
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_CREATE_MONITOR,
        {
          prompt: condition,
          watchUrls,
          pageTitle: monitorName,
          schedule: this.#toMonitorSchedule(schedule),
          source: "about_page",
        }
      );

      if (!result?.success) {
        console.error("Failed to create monitor:", result?.error);
        return;
      }
    } catch (error) {
      console.error("Failed to create monitor:", error);
      return;
    }

    this.closeDialog();
    await this.loadMonitors();
  }

  /**
   * Applies an edit made in an existing monitor's card.
   *
   * @param {object} detail - Submit event detail from agent-monitor-item
   */
  async updateMonitor(detail) {
    const { id, monitorName, condition, watchUrls, schedule } = detail;
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_UPDATE_MONITOR,
        {
          id,
          updates: {
            title: monitorName,
            monitorPrompt: condition,
            watchUrls,
            schedule: this.#toMonitorSchedule(schedule),
          },
        }
      );
      if (result?.success) {
        await this.loadMonitors(); // Refresh the list
      } else {
        console.error("Failed to update monitor:", result?.error);
      }
    } catch (error) {
      console.error("Failed to update monitor:", error);
    }
  }

  /**
   * Converts a schedule from the agent-monitor-item shape to the one the
   * MonitorAgent stores.
   *
   * @param {?object} schedule - { frequency, time: "HH:MM", weekday }
   * @returns {object|null} Schedule configuration object or null if not scheduled
   */
  #toMonitorSchedule(schedule) {
    const isScheduledFrequency = [
      this._constants.SCHEDULE_TYPES.DAILY,
      this._constants.SCHEDULE_TYPES.WEEKLY,
    ].includes(schedule?.frequency);

    if (!isScheduledFrequency || !schedule.time) {
      return null;
    }

    const [hour, minute] = schedule.time.split(":").map(Number);

    return {
      type: schedule.frequency,
      ...(schedule.frequency === this._constants.SCHEDULE_TYPES.WEEKLY && {
        weekday: Number(schedule.weekday),
      }),
      hour,
      minute,
    };
  }

  /**
   * Loads all existing monitors from the MonitorAgent.
   * Called on component connection and after creating new monitors.
   */
  async loadMonitors() {
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_LIST_MONITORS
      );
      if (result?.success) {
        this.monitors = result.monitors;
      } else {
        console.error("Failed to load monitors:", result?.error);
      }
    } catch (error) {
      console.error("Failed to load monitors:", error);
    }
  }

  // ===== Research Reports =====

  #researchReloadTimer = null;

  /**
   * Reloads the research reports when one changes. A running report changes
   * at every step, so the reload waits for the updates to settle. A hidden
   * page waits until it's shown again, which reloads it anyway.
   */
  handleResearchChanged() {
    if (document.visibilityState !== "visible") {
      return;
    }
    clearTimeout(this.#researchReloadTimer);
    this.#researchReloadTimer = setTimeout(() => {
      this.#researchReloadTimer = null;
      this.loadResearchReports();
    }, RESEARCH_RELOAD_DELAY_MS);
  }

  /**
   * Reloads the research reports when the page is shown again, for example
   * when the chat's research card switches to an already open Tasks tab.
   */
  handleVisibilityChange() {
    if (document.visibilityState === "visible") {
      this.loadResearchReports();
    }
  }

  #researchLoadPromise = null;
  #researchReloadWanted = false;

  /**
   * Loads the research reports from the ResearchAgent, one load at a time,
   * since replies of the same kind can't be told apart:
   * 1. If a load is running, asks for one more and waits for the running one.
   * 2. Otherwise runs this load.
   * 3. Then runs the load asked for in the meantime, if any.
   */
  async loadResearchReports() {
    if (this.#researchLoadPromise) {
      this.#researchReloadWanted = true;
      await this.#researchLoadPromise;
      return;
    }

    try {
      this.#researchLoadPromise = this.#fetchResearchReports();
      await this.#researchLoadPromise;
    } finally {
      this.#researchLoadPromise = null;
    }

    if (this.#researchReloadWanted) {
      this.#researchReloadWanted = false;
      await this.loadResearchReports();
    }
  }

  async #fetchResearchReports() {
    // TODO: bug 2107708 - Record telemetry when the reports fail to load.
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_LIST_RESEARCH
      );
      if (result?.success) {
        this.researchReports = result.reports;
      } else {
        console.error("Failed to load research reports:", result?.error);
      }
    } catch (error) {
      console.error("Failed to load research reports:", error);
    }
  }

  /**
   * Opens a finished report from research-report-item.
   *
   * @param {CustomEvent} event - Event containing the report id
   */
  async handleResearchReportOpen(event) {
    // TODO: bug 2107708 - Record telemetry when a report fails to open.
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_OPEN_RESEARCH_REPORT,
        { reportId: event.detail.id }
      );
      if (!result?.success) {
        console.error("Failed to open research report:", result?.error);
      }
    } catch (error) {
      console.error("Failed to open research report:", error);
    }
  }

  /**
   * Deletes a report from research-report-item, stopping it first if it's
   * still running. The card is removed straight away; the research update
   * that follows reloads the list from the ResearchAgent.
   *
   * @param {CustomEvent} event - Event containing the report id
   */
  async handleResearchReportDelete(event) {
    const { id } = event.detail;
    // TODO: bug 2107708 - Record telemetry when a report fails to delete.
    try {
      const result = await this.#dispatchTasksAction(
        TASKS_ACTIONS.REQUEST_DELETE_RESEARCH_REPORT,
        { reportId: id }
      );
      // A reply meant for another delete leaves this card to the reload
      // that follows every delete.
      if (result?.reportId !== id) {
        return;
      }
      if (result.success) {
        this.researchReports = this.researchReports.filter(
          report => report.id !== id
        );
      } else {
        console.error("Failed to delete research report:", result.error);
      }
    } catch (error) {
      console.error("Failed to delete research report:", error);
    }
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/ai-tasks.css"
      />

      <dialog
        class="modal-wrapper"
        @close=${() => {
          this.dialogOpen = false;
        }}
      >
        ${this.dialogOpen
          ? html`<agent-monitor-item
              mode="create"
              .maxWatchUrls=${this._constants.TOTAL_NUM_URLS_IN_MONITOR}
              .canSuggest=${false}
            ></agent-monitor-item>`
          : nothing}
      </dialog>

      ${this._constants.isBlocked || !this.isMonitorRegionSupported
        ? html`
            <div class="unavailable-wrapper">
              <div class="unavailable-container">
                <h2
                  data-l10n-id=${this._constants.isBlocked
                    ? "smartwindow-tasks-page-blocked-title"
                    : "smartwindow-tasks-page-unavailable-title"}
                ></h2>
                <p data-l10n-id="smartwindow-tasks-page-unavailable-message">
                  <a
                    href=${this._constants.smartWindowSupportUrl}
                    data-l10n-name="smart-window-link"
                    target="_blank"
                  ></a>
                </p>
              </div>
            </div>
          `
        : html`<div class="page-wrapper">
            <div class="page-container">
              <div class="header">
                <div class="title-container">
                  <monitor-icon></monitor-icon>
                  <h2 data-l10n-id="smartwindow-tasks-page-title"></h2>
                </div>

                <moz-button
                  iconSrc="chrome://global/skin/icons/plus.svg"
                  type="primary"
                  class="add-task-button"
                  data-l10n-id="smartwindow-tasks-page-create-button"
                  ?disabled=${this.isMaxMonitorsReached}
                  @click=${() => this.openDialog()}
                ></moz-button>
              </div>
              ${this._constants.researchEnabled
                ? html`<research-display
                    .reports=${this.researchReports}
                  ></research-display>`
                : nothing}
              <!-- Monitors display component -->

              <monitors-display
                .monitors=${this.monitors}
                .scheduleTypes=${this._constants.SCHEDULE_TYPES}
                .canResume=${!this.isMaxMonitorsReached}
                .activeLimit=${this._constants.TOTAL_NUM_MONITORS}
              ></monitors-display>
            </div>
          </div>`}
    `;
  }
}

customElements.define("ai-tasks", AITasks);
