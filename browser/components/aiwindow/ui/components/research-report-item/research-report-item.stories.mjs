/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import "./research-report-item.mjs";

export default {
  title: "Domain-specific UI Widgets/AI Window/Research Report Item",
  component: "research-report-item",
  argTypes: {
    expanded: { control: "boolean" },
  },
  parameters: {
    actions: {
      handles: ["research-report-item:open", "research-report-item:delete"],
    },
    fluent: `
smartwindow-tasks-show-details =
    .aria-label = Show task details
smartwindow-research-item-sources =
    { $count ->
        [one] { $count } page read
       *[other] { $count } pages read
    }
smartwindow-research-item-sources-with-tabs =
    { $count ->
        [one] { $count } page read · { $tabCount } from your tabs
       *[other] { $count } pages read · { $tabCount } from your tabs
    }
smartwindow-research-item-open-report = Open report
smartwindow-research-item-stop-and-delete = Stop and delete
smartwindow-research-item-delete = Delete
smartwindow-research-item-status-running = Researching
smartwindow-research-item-status-ready = Ready
smartwindow-research-item-status-failed = Couldn’t finish
smartwindow-research-item-status-stopped = Stopped
    `,
  },
};

const Template = ({ report, expanded }) => html`
  <div style="max-width: 640px;">
    <research-report-item
      .report=${report}
      ?expanded=${expanded}
    ></research-report-item>
  </div>
`;

export const Finished = Template.bind({});
Finished.args = {
  expanded: true,
  report: {
    id: "report-1",
    title: "Havasupai Gear Guide",
    shortTitle: "Havasupai gear, Nov 12–15",
    topic: "What do I need to stay warm and light at Havasupai, Nov 12–15?",
    status: "ready",
    sources: [
      ...[
        "https://www.rei.com/",
        "https://www.nps.gov/",
        "https://www.reddit.com/",
        "https://www.outdoorgearlab.com/",
      ].map(url => ({ url, fromTab: true })),
      ...Array.from({ length: 12 }, (_, i) => ({
        url: `https://example.com/havasupai-${i + 1}`,
        fromTab: false,
      })),
    ],
    hasReport: true,
  },
};

export const Running = Template.bind({});
Running.args = {
  expanded: true,
  report: {
    ...Finished.args.report,
    id: "report-2",
    title: "Is a JR pass worth it if I base myself in Kyoto?",
    shortTitle: "Skip the pass, base in Kyoto",
    topic: "Is a JR pass worth it if I base myself in Kyoto?",
    status: "running",
    sources: [
      { url: "https://www.japan-guide.com/", fromTab: false },
      { url: "https://www.jrailpass.com/", fromTab: false },
    ],
    hasReport: false,
  },
};

export const Failed = Template.bind({});
Failed.args = {
  expanded: true,
  report: {
    ...Running.args.report,
    id: "report-3",
    status: "failed",
  },
};

export const Collapsed = Template.bind({});
Collapsed.args = {
  ...Finished.args,
  expanded: false,
};
