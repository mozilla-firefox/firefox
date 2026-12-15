/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import "chrome://browser/content/aiwindow/components/smartwindow-prompts.mjs";
import "chrome://browser/content/aiwindow/components/smartwindow-digest-create-menu.mjs";

window.MozXULElement.insertFTLIfNeeded("browser/aiWindow.ftl");
window.MozXULElement.insertFTLIfNeeded("preview/aiWindow.ftl");

// The button borrows smartwindow-prompts' styles, so each story renders it
// inside a prompts row.
export default {
  title: "Domain-specific UI Widgets/AI Window/Smartwindow Digest Create Menu",
  component: "smartwindow-digest-create-menu",
};

const Template = ({ prompts }) => html`
  <div style="min-height: 300px; padding: 20px;">
    <smartwindow-prompts
      mode="fullpage"
      .prompts=${prompts}
    ></smartwindow-prompts>
  </div>
`;

const suggestion = (id, title) => ({
  id,
  title,
  description: `Updates on ${title}`,
  domains: [],
  schedule: { type: "daily", hour: 9, minute: 0 },
});

export const Default = Template.bind({});
Default.args = {
  prompts: [
    {
      type: "digest-create",
      suggestions: [
        suggestion("news", "Top news stories"),
        suggestion("nutrition", "Nutrition research and food news"),
        suggestion("zero-waste", "Zero-waste cooking"),
      ],
    },
  ],
};
