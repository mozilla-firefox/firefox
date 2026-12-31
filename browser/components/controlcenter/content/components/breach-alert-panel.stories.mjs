/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// eslint-disable-next-line import-x/no-unresolved
import { html } from "lit.all.mjs";
import "./breach-alert-panel.mjs";

const BREACH_STATUSES = [
  "disabled",
  "pending",
  "breached",
  "not-breached",
  "affected",
  "resolved",
  "unaffected",
];

export default {
  title: "Domain-specific UI Widgets/Trust Panel/Breach Alert",
  component: "breach-alert-panel",
  args: {
    hidden: false,
  },
  argTypes: {
    hidden: { control: "boolean" },
    breachStatus: { control: "select", options: BREACH_STATUSES },
    breachNames: { control: "object" },
    affectedEmails: { control: "object" },
  },
};

window.MozXULElement.insertFTLIfNeeded("branding/brand.ftl");
window.MozXULElement.insertFTLIfNeeded("toolkit/branding/brandings.ftl");
window.MozXULElement.insertFTLIfNeeded("browser/browser.ftl");

export const AnonymousBreachAlert = ({ hidden, breachStatus, breachNames }) => {
  return html`
    <breach-alert-panel
      ?hidden=${hidden}
      .breachStatus=${breachStatus}
      .breachNames=${breachNames}
    >
    </breach-alert-panel>
  `;
};
AnonymousBreachAlert.args = {
  breachStatus: "breached",
  breachNames: ["Example breach"],
};

export const MonitorBreachAlert = ({
  hidden,
  breachStatus,
  breachNames,
  affectedEmails,
}) => {
  return html`
    <breach-alert-panel
      ?hidden=${hidden}
      .breachStatus=${breachStatus}
      .breachNames=${breachNames}
      .affectedEmails=${affectedEmails}
    >
    </breach-alert-panel>
  `;
};
MonitorBreachAlert.args = {
  breachStatus: "affected",
  breachNames: ["Example breach"],
  affectedEmails: ["example@example.com"],
};

export const MonitorNoBreachAlert = ({ hidden, breachStatus, breachNames }) => {
  return html`
    <breach-alert-panel
      ?hidden=${hidden}
      .breachStatus=${breachStatus}
      .breachNames=${breachNames}
    >
    </breach-alert-panel>
  `;
};
MonitorNoBreachAlert.args = {
  breachStatus: "unaffected",
  breachNames: ["Example breach"],
};

export const MonitorResolvedBreachAlert = ({
  hidden,
  breachStatus,
  breachNames,
}) => {
  return html`
    <breach-alert-panel
      ?hidden=${hidden}
      .breachStatus=${breachStatus}
      .breachNames=${breachNames}
    >
    </breach-alert-panel>
  `;
};
MonitorResolvedBreachAlert.args = {
  breachStatus: "resolved",
  breachNames: ["Example breach"],
};
