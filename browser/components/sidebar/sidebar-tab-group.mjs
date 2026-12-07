/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, ifDefined } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";

/**
 * A collapsible tab group in a sidebar panel: a label in the group's color,
 * above the group's tabs. The tabs go in the default slot.
 *
 * The element exposes the same `summaryEl`, `expanded` and `summaryTabIndex`
 * as an accordion `moz-card`, so `SidebarTreeView` treats its label as a
 * collapsible header.
 *
 * @tagname sidebar-tab-group
 * @property {string} label - The name of the group.
 * @property {string} color
 *   The group's color, as stored on a tab group, e.g. "blue". An unknown color
 *   shows as gray.
 * @property {boolean} expanded - Whether the group's tabs are shown.
 * @property {number} summaryTabIndex - The tabindex of the label.
 * @fires toggle - When the group is expanded or collapsed.
 */
export class SidebarTabGroup extends MozLitElement {
  static properties = {
    label: { type: String, fluent: true },
    color: { type: String, reflect: true },
    expanded: { type: Boolean, reflect: true },
    summaryTabIndex: { type: Number },
  };

  static queries = {
    detailsEl: "details",
    summaryEl: "summary",
  };

  constructor() {
    super();
    this.label = "";
    this.color = "gray";
    this.expanded = true;
    this.summaryTabIndex = undefined;
  }

  onToggle() {
    this.expanded = this.detailsEl.open;
  }

  updated(changedProperties) {
    // Fire as soon as `expanded` changes, rather than waiting for the details
    // element's asynchronous toggle event, so that hosts can update in step.
    if (
      changedProperties.has("expanded") &&
      changedProperties.get("expanded") !== undefined
    ) {
      this.dispatchEvent(
        new ToggleEvent("toggle", {
          newState: this.expanded ? "open" : "closed",
          oldState: this.expanded ? "closed" : "open",
        })
      );
    }
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/sidebar/sidebar-tab-group.css"
      />
      <details ?open=${this.expanded} @toggle=${this.onToggle}>
        <summary
          class="tab-group-label"
          part="label"
          title=${this.label}
          tabindex=${ifDefined(this.summaryTabIndex)}
        >
          ${this.label}
        </summary>
        <div class="tab-group-tabs">
          <slot></slot>
        </div>
      </details>
    `;
  }
}
customElements.define("sidebar-tab-group", SidebarTabGroup);
