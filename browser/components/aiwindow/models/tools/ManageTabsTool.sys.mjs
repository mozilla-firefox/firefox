/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  isAllowedURLProtocol:
    "moz-src:///browser/components/aiwindow/models/SecurityProperties.sys.mjs",
  isNewPageUrl:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  manageTabsAction:
    "moz-src:///browser/components/aiwindow/models/ManageTabs.sys.mjs",
  TAB_ACTIONS:
    "moz-src:///browser/components/aiwindow/models/ManageTabs.sys.mjs",
  ToolUITelemetry:
    "moz-src:///browser/components/aiwindow/ui/modules/ToolUITelemetry.sys.mjs",
});

const NAME = "manage_tabs";

const INCLUDE_CHAT_TAB_PREF = "browser.smartwindow.manageTabs.includeChatTab";

/**
 * Counts open http(s) tabs across all active AI windows. Used for
 * browser_action_submit telemetry.
 *
 * @returns {number}
 */
function countOpenAIWindowTabs() {
  let count = 0;
  for (const win of lazy.BrowserWindowTracker.orderedWindows) {
    if (!lazy.AIWindow.isAIWindowActive(win) || win.closed || !win.gBrowser) {
      continue;
    }
    for (const tab of win.gBrowser.tabs) {
      const url = tab.linkedBrowser?.currentURI?.spec;
      if (lazy.isAllowedURLProtocol(url) && !lazy.isNewPageUrl(url)) {
        count += 1;
      }
    }
  }
  return count;
}

/**
 * Determines the telemetry trigger for a manage_tabs invocation.
 *
 * @param {ChatConversation} conversation
 * @returns {"tab_mention" | "description"}
 */
function getActionTrigger(conversation) {
  const mentions = conversation.getLatestUserMentionCount();
  return mentions > 0 ? "tab_mention" : "description";
}

/**
 * Tool entrypoint for manage_tabs. Dispatches to a per-action handler
 * based on `action`.
 *
 * @param {object} params
 * @param {ChatConversation} conversation
 * @param {string} [mode] - Location/mode of the AI Window for telemetry
 * @param {string} [model] - Identifier of the model that invoked the tool
 * @param {string} [toolCallId] - Id of the tool call, used to register the
 *   confirmation's token -> permanentKey map
 * @returns {Promise<{ toolResult: object, uiData: ?object }>}
 *   `toolResult` is appended as the body of the `role: "tool"` message sent
 *   to the model. `uiData` is attached to the assistant message for UI
 *   rendering, or `null` to skip the UI attachment.
 */
async function manageTabs(
  params,
  conversation,
  mode = "",
  model = "",
  toolCallId = ""
) {
  const {
    action,
    ask_confirmation,
    include_chat_tab = false,
    url_tokens,
    label = "",
  } = params;

  const actionTrigger = getActionTrigger(conversation);

  const baseTelemetryInfo = {
    location: mode,
    chat_id: conversation.id,
    message_seq: conversation.messageCount,
    model,
    prompt_version: conversation.systemPromptVersion,
    action,
    trigger: actionTrigger,
  };

  lazy.ToolUITelemetry.recordBrowserActionSubmit({
    ...baseTelemetryInfo,
    tabs_open: countOpenAIWindowTabs(),
    mentions: conversation.getLatestUserMentionCount(),
    submit_type: conversation.lastSubmitType || "",
  });

  const validUrls = new Set(
    url_tokens.filter(u => lazy.isAllowedURLProtocol(u))
  );

  if (!validUrls.size) {
    lazy.ToolUITelemetry.recordBrowserActionComplete({
      ...baseTelemetryInfo,
      result: "no_match",
      tabs_affected: 0,
      undo_available: false,
      error: "no_valid_urls",
    });
    return {
      toolResult: "Error: No valid URLs were provided to manage_tabs.",
      uiData: null,
    };
  }

  return lazy.manageTabsAction(
    {
      action,
      validUrls,
      ask_confirmation,
      include_chat_tab:
        include_chat_tab === true &&
        Services.prefs.getBoolPref(INCLUDE_CHAT_TAB_PREF, false),
      label,
      baseTelemetryInfo,
      toolCallId,
    },
    conversation
  );
}

/**
 * Closes, groups or otherwise manages a selection of the user's open tabs,
 * optionally after the user confirms the selection in a card.
 */
class ManageTabsToolImpl extends Tool {
  name = NAME;

  description =
    "Perform a management action on a list of selected open tabs. You can " +
    "set ask_confirmation to true to request user confirmation and allow " +
    "them to confirm the selected list before the action is finalized.";

  get parameters() {
    const parameters = {
      type: "object",
      properties: {
        action: {
          type: "string",
          description: "The action to be performed on the tabs.",
          enum: lazy.TAB_ACTIONS,
        },
        ask_confirmation: {
          type: "boolean",
          default: true,
          description:
            "Whether to show the user the list of tabs and require their " +
            "confirmation before executing the action. Default to true. Only " +
            "set to false when the user's request unambiguously identifies " +
            "the specific tabs to act on, and the action does not affect all " +
            "(or nearly all) of the user's open tabs. When in doubt, set to " +
            "true.",
        },
        url_tokens: {
          type: "array",
          items: {
            type: "string",
            description: "A URL token corresponding to an open tab",
          },
          minItems: 1,
          description:
            "List of URL tokens identifying the tabs the action should be " +
            "taken on.",
        },
        include_chat_tab: {
          type: "boolean",
          description:
            "Whether to also put the tab this chat is open in into the new " +
            "tab group. Only used when action is 'group_tabs'. Default to " +
            "false. Only set to true when the user refers to this " +
            "conversation (e.g. 'with this chat') or the conversation is " +
            "about the same topic as the selected tabs. When in doubt, set " +
            "to false.",
        },
        label: {
          type: "string",
          description:
            "Optional concise label (1-3 words) for the new tab group. " +
            "Only used when action is 'group_tabs'. Derive from the common " +
            "theme of the selected tabs. Omit when no clear theme exists.",
        },
      },
      required: ["action", "ask_confirmation", "url_tokens"],
    };
    if (!Services.prefs.getBoolPref(INCLUDE_CHAT_TAB_PREF, false)) {
      delete parameters.properties.include_chat_tab;
    }
    return parameters;
  }

  /**
   * @param {object} params
   * @param {ToolInvocation} invocation
   * @returns {Promise<{ result: object|string, ui?: object, endsTurn?: true }>}
   *   Ends the turn when the tool shows a card.
   */
  async run(params, { conversation, mode, toolCallId }) {
    const { toolResult, uiData } = await manageTabs(
      params,
      conversation,
      mode,
      conversation.engine?.model,
      toolCallId
    );
    if (!uiData) {
      return { result: toolResult };
    }
    return { result: toolResult, ui: uiData, endsTurn: true };
  }
}

export const ManageTabsTool = new ManageTabsToolImpl();
