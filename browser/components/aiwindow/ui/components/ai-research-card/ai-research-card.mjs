/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/ai-action-result.mjs";

/**
 * Steps of the research card
 * Kept in sync with RESEARCH_CARD_STEPS in AgentUI.sys.mjs
 */
export const RESEARCH_CARD_STEPS = Object.freeze({
  STARTED: "started",
});

const TASKS_PAGE_URL = "about:smartwindowtasks";

/**
 * Research card shown in chat after the research command. The started step
 * logs the tabs the report reads and points to the Tasks page, where the
 * report is listed.
 *
 * @property {string} step - One of RESEARCH_CARD_STEPS
 * @property {Array<{url: string, title: string}>} tabs - Tabs sent with the
 *   research request
 */
export class AIResearchCard extends MozLitElement {
  static properties = {
    step: { type: String },
    tabs: { type: Array },
  };

  constructor() {
    super();
    this.step = RESEARCH_CARD_STEPS.STARTED;
    this.tabs = [];
  }

  #handleTasksNoteClick(event) {
    const link = event.target.closest("a");
    if (!link) {
      return;
    }
    event.preventDefault();
    this.dispatchEvent(
      new CustomEvent("AIChatContent:OpenLink", {
        bubbles: true,
        composed: true,
        detail: {
          url: link.href,
          shiftKey: event.shiftKey,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          button: event.button,
        },
      })
    );
  }

  #renderStarted() {
    const rows = this.tabs.length
      ? [
          {
            labelL10nId: "smartwindow-research-card-tabs-log",
            labelL10nArgs: { count: this.tabs.length },
            items: this.tabs.map(({ url, title }) => ({
              url,
              label: title || url,
            })),
          },
        ]
      : [];
    return html`
      <ai-action-result
        labelL10nId="smartwindow-research-card-started-log"
        .rows=${rows}
      ></ai-action-result>
      <p
        class="tasks-note"
        data-l10n-id="smartwindow-research-card-tasks-note"
        @click=${this.#handleTasksNoteClick}
      >
        <a data-l10n-name="tasks" href=${TASKS_PAGE_URL}></a>
      </p>
    `;
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/ai-research-card.css"
      />
      ${this.step === RESEARCH_CARD_STEPS.STARTED
        ? this.#renderStarted()
        : nothing}
    `;
  }
}

customElements.define("ai-research-card", AIResearchCard);
