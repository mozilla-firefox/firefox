/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import "chrome://browser/content/aiwindow/components/smartwindow-prompts.mjs";
import "chrome://browser/content/aiwindow/components/smartwindow-digest-prompt.mjs";

window.MozXULElement.insertFTLIfNeeded("browser/aiWindow.ftl");
window.MozXULElement.insertFTLIfNeeded("preview/aiWindow.ftl");

// The digest pill borrows smartwindow-prompts' styles, so each story renders
// it inside a prompts row. Right-click the pill to open its menu. Saving,
// deleting and dismissing need DigestManager, which Storybook can't load.
export default {
  title: "Domain-specific UI Widgets/AI Window/Smartwindow Digest Prompt",
  component: "smartwindow-digest-prompt",
};

const Template = ({ digestStatus, highlighted }) => html`
  <link
    rel="stylesheet"
    href="chrome://browser/content/aiwindow/ai-window-shared.css"
  />
  <div style="min-height: 300px; padding: 20px;">
    <smartwindow-prompts
      mode="fullpage"
      .prompts=${[
        {
          id: "catch-up",
          memory_id: "catch-up",
          type: "digest",
          title: "Morning News",
          description: "Top headlines and local news to start the day.",
          domains: ["bbcnews.com", "apnews.com"],
          schedule: { type: "daily", hour: 9, minute: 0 },
          status: digestStatus,
          // Keeps the highlight on while the story is open.
          highlightExpiresAt: highlighted
            ? Date.now() + 24 * 60 * 60 * 1000
            : 0,
        },
      ]}
    ></smartwindow-prompts>
  </div>
`;

export const Enabled = Template.bind({});
Enabled.args = { digestStatus: "enabled", highlighted: false };

export const EnabledHighlighted = Template.bind({});
EnabledHighlighted.args = { digestStatus: "enabled", highlighted: true };

export const Suggested = Template.bind({});
Suggested.args = { digestStatus: "suggested", highlighted: false };
