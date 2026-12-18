/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {
  html,
  nothing,
  repeat,
} from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/ai-tasks-group.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/research-report-item.mjs";

/**
 * The research reports on the Tasks page, as research-report-item cards in a
 * "Research" group. Nothing is shown without reports.
 *
 * @property {Array<import("../../actors/SmartWindowTasksParent.sys.mjs").ResearchReportItem>} reports -
 *   Reports to show, newest first
 */
export class ResearchDisplay extends MozLitElement {
  static properties = {
    reports: { type: Array },
  };

  constructor() {
    super();
    this.reports = [];
  }

  render() {
    if (!this.reports.length) {
      return nothing;
    }
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/research-display.css"
      />
      <ai-tasks-group
        class="research-group"
        .headingL10nId=${"smartwindow-tasks-page-group-research"}
        .countL10nId=${"smartwindow-tasks-page-group-count"}
        .countL10nArgs=${{ count: this.reports.length }}
      >
        ${repeat(
          this.reports,
          report => report.id,
          report =>
            html`<research-report-item
              .report=${report}
            ></research-report-item>`
        )}
      </ai-tasks-group>
    `;
  }
}

customElements.define("research-display", ResearchDisplay);
