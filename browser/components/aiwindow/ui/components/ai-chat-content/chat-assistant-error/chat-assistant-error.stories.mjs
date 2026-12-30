/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import "chrome://browser/content/aiwindow/components/chat-assistant-error.mjs";

export default {
  title: "Domain-specific UI Widgets/AI Window/Chat Assistant Error",
  component: "chat-assistant-error",
  argTypes: {
    error: {
      control: "object",
    },
    actionButton: {
      control: "object",
    },
    errorText: {
      control: "object",
    },
  },
  parameters: {
    fluent: `
smartwindow-assistant-error-generic-header = Something went wrong. Please try again.
smartwindow-assistant-error-budget-header = You’ve reached today’s chat limit.
smartwindow-assistant-error-budget-body = You can still browse in this window. Chat will be available again after midnight ET.
smartwindow-assistant-error-rate-limit-header = Smart Window needs a moment
smartwindow-assistant-error-rate-limit-body = Too many requests right now.
smartwindow-assistant-error-rate-limit-countdown = Trying again in { $seconds } seconds.
smartwindow-assistant-error-guests-disabled-header = AI features are temporarily unavailable without an account
smartwindow-assistant-error-guests-disabled-body = Sign in or create a Mozilla account to keep using this and other AI features. You can still browse in Smart Window.
smartwindow-assistant-error-guest-pool-header = AI features aren’t available without an account right now
smartwindow-assistant-error-guest-pool-body = Try again later, or sign in or create a Mozilla account to keep going now.
smartwindow-assistant-error-guest-budget-header = Daily AI limit reached
smartwindow-assistant-error-guest-budget-body = Without an account, AI features have a daily limit. Try again at { DATETIME($resetTime, hour: "numeric", minute: "numeric") }, or sign in or create a Mozilla account to keep going now.
smartwindow-assistant-error-max-length-header = It’s time to start a new chat. This one’s reached its length limit.
smartwindow-retry-btn = Try Again
smartwindow-clear-btn = New chat
smartwindow-signin-btn = Sign in
    `,
  },
};

const Template = ({ error, errorText, actionButton }) => html`
  <chat-assistant-error
    .error=${error}
    .errorText=${errorText}
    .actionButton=${actionButton}
  ></chat-assistant-error>
`;

export const Default = Template.bind({});
Default.args = {
  error: {
    error: "generic error message that is not a number",
  },
  errorText: {
    header: "smartwindow-assistant-error-generic-header",
  },
  actionButton: {
    label: "smartwindow-retry-btn",
  },
};

export const Budget = Template.bind({});
Budget.args = {
  error: {
    error: 1,
  },
  errorText: {
    header: "smartwindow-assistant-error-budget-header",
    body: "smartwindow-assistant-error-budget-body",
  },
};

export const RateLimit = Template.bind({});
RateLimit.args = {
  error: {
    error: 2,
  },
};

export const GuestsDisabled = Template.bind({});
GuestsDisabled.args = {
  error: {
    error: 15,
  },
};

export const GuestPool = Template.bind({});
GuestPool.args = {
  error: {
    error: 11,
    isGuest: true,
  },
};

export const GuestBudget = Template.bind({});
GuestBudget.args = {
  error: {
    error: 1,
    isGuest: true,
    // 00:20 US/Eastern, when MLPA resets daily budgets.
    resetTime: Date.UTC(2026, 0, 16, 5, 20),
  },
};

export const MaxLength = Template.bind({});
MaxLength.args = {
  error: {
    error: 3,
  },
  errorText: {
    header: "smartwindow-assistant-error-max-length-header",
  },
  actionButton: {
    label: "smartwindow-clear-btn",
  },
};
