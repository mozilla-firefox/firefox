/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";

// Favicons shown next to the number of pages a report read.
const MAX_SOURCE_ICONS = 3;

// Fluent id of the status shown under a report's title, by RESEARCH_STATUS
// value. A report still being set up reads the same as a running one.
const STATUS_L10N_IDS = Object.freeze({
  creating: "smartwindow-research-item-status-running",
  running: "smartwindow-research-item-status-running",
  ready: "smartwindow-research-item-status-ready",
  failed: "smartwindow-research-item-status-failed",
  stopped: "smartwindow-research-item-status-stopped",
});

/**
 * A research report on the Tasks page. Collapsed, it shows the report's short
 * title and status; expanded, also the topic, the pages it read and a button
 * to open it.
 *
 * Dispatches "research-report-item:open" with { id } when the user asks to
 * open the report, and "research-report-item:delete" with { id } when they ask
 * to delete it, which also stops it if it's still running.
 *
 * @property {import("../../actors/SmartWindowTasksParent.sys.mjs").ResearchReportItem} report -
 *   The report, as the tasks page lists it
 * @property {boolean} expanded - Whether the details are shown
 */
export class ResearchReportItem extends MozLitElement {
  static properties = {
    report: { type: Object },
    expanded: { type: Boolean, reflect: true },
  };

  constructor() {
    super();
    this.report = null;
    this.expanded = false;
  }

  #toggle(event) {
    event.stopPropagation();
    this.expanded = !this.expanded;
  }

  #dispatch(action) {
    this.dispatchEvent(
      new CustomEvent(`research-report-item:${action}`, {
        bubbles: true,
        composed: true,
        detail: { id: this.report.id },
      })
    );
  }

  #renderActions() {
    if (["creating", "running"].includes(this.report.status)) {
      return html`<moz-button
        data-l10n-id="smartwindow-research-item-stop-and-delete"
        @click=${() => this.#dispatch("delete")}
      ></moz-button>`;
    }
    return html`${this.report.hasReport
        ? html`<moz-button
            type="primary"
            data-l10n-id="smartwindow-research-item-open-report"
            @click=${() => this.#dispatch("open")}
          ></moz-button>`
        : nothing}
      <moz-button
        data-l10n-id="smartwindow-research-item-delete"
        @click=${() => this.#dispatch("delete")}
      ></moz-button>`;
  }

  #renderSources() {
    const { sources } = this.report;
    if (!sources.length) {
      return nothing;
    }
    const tabCount = sources.filter(source => source.fromTab).length;
    return html`<div class="sources">
      <span class="source-icons">
        ${sources
          .slice(0, MAX_SOURCE_ICONS)
          .map(
            ({ url }) =>
              html`<img class="source-icon" src=${`page-icon:${url}`} alt="" />`
          )}
      </span>
      <span
        data-l10n-id=${tabCount
          ? "smartwindow-research-item-sources-with-tabs"
          : "smartwindow-research-item-sources"}
        data-l10n-args=${JSON.stringify({ count: sources.length, tabCount })}
      ></span>
    </div>`;
  }

  #renderDetails() {
    return html`<div class="details" @click=${e => e.stopPropagation()}>
      <p class="topic">${this.report.topic}</p>
      ${this.#renderSources()}
      <div class="actions">${this.#renderActions()}</div>
    </div>`;
  }

  render() {
    if (!this.report) {
      return nothing;
    }
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/research-report-item.css"
      />
      <div class="card" @click=${this.#toggle}>
        <div class="head">
          <div class="heading">
            <span class="title" title=${this.report.shortTitle}
              >${this.report.shortTitle}</span
            >
            ${STATUS_L10N_IDS[this.report.status]
              ? html`<span
                  class="status"
                  data-l10n-id=${STATUS_L10N_IDS[this.report.status]}
                ></span>`
              : nothing}
          </div>
          <button
            type="button"
            class="chev"
            aria-expanded=${this.expanded}
            data-l10n-id="smartwindow-tasks-show-details"
            data-l10n-attrs="aria-label"
            @click=${this.#toggle}
          ></button>
        </div>
        ${this.expanded ? this.#renderDetails() : nothing}
      </div>
    `;
  }
}

customElements.define("research-report-item", ResearchReportItem);
