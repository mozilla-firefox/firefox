/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-confirmation-card.mjs";

window.MozXULElement.insertFTLIfNeeded("preview/aiWindow.ftl");

export default {
  title: "Domain-specific UI Widgets/AI Window/Smartwindow Confirmation Card",
  component: "smartwindow-confirmation-card",
};

const Template = ({ headingL10nId, messageL10nId, confirmL10nId }) => html`
  <link
    rel="stylesheet"
    href="chrome://browser/content/aiwindow/ai-window-shared.css"
  />
  <smartwindow-confirmation-card
    heading-l10n-id=${headingL10nId}
    message-l10n-id=${messageL10nId}
    confirm-l10n-id=${confirmL10nId}
  ></smartwindow-confirmation-card>
`;

export const DeleteDigest = Template.bind({});
DeleteDigest.args = {
  headingL10nId: "smartwindow-digest-delete-heading",
  messageL10nId: "smartwindow-digest-delete-message",
  confirmL10nId: "smartwindow-digest-delete-confirm",
};
