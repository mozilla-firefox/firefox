/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import { RESEARCH_CARD_STEPS } from "./ai-research-card.mjs";

export default {
  title: "Domain-specific UI Widgets/AI Window/Research Card",
  component: "ai-research-card",
  argTypes: {
    step: {
      control: "select",
      options: Object.values(RESEARCH_CARD_STEPS),
    },
  },
  parameters: {
    fluent: `
smartwindow-research-card-started-log = Started research report
smartwindow-research-card-tabs-log =
    { $count ->
        [1] Included this tab
       *[other] Included { $count } tabs
    }
smartwindow-research-card-tasks-note = This chat can’t change the report once it starts. To check on it, go to <a data-l10n-name="tasks">about:smartwindowtasks</a>.
    `,
  },
};

const Template = ({ step, tabs }) => html`
  <div style="max-width: 360px;">
    <ai-research-card .step=${step} .tabs=${tabs}></ai-research-card>
  </div>
`;

export const StartedWithTab = Template.bind({});
StartedWithTab.args = {
  step: RESEARCH_CARD_STEPS.STARTED,
  tabs: [
    {
      url: "https://example.com/cat-food",
      title: "Best dry cat food of 2026",
    },
  ],
};

export const StartedWithoutTabs = Template.bind({});
StartedWithoutTabs.args = {
  step: RESEARCH_CARD_STEPS.STARTED,
  tabs: [],
};
