/*
 This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The current SQLite database schema version
 */
export const CURRENT_SCHEMA_VERSION = 14;

/**
 * The name of the SQLite database file
 */
export const DB_FILE_NAME = "chat-store.sqlite";

/**
 * Preference branch for the Chat storage location
 */
export const PREF_BRANCH = "browser.smartwindow.chatHistory";

export const AIWINDOW_EVENT = Object.freeze({
  AITAB_CARD_STATE_CHANGED: "ai-window:aitab-card-state-changed",
  ASSISTANT_MESSAGE_RENDERED: "ai-window:assistant-message-rendered",
  CLEAR_CONVERSATION: "ai-window:clear-conversation",
  CLOSE_SIDEBAR: "ai-window:close-sidebar",
  CONNECTED: "ai-window:connected",
  CONTEXT_CHIPS_CHANGED: "ai-window:context-chips-changed",
  CONVERSATION_CHANGED: "ai-window:conversation-changed",
  CONVERSATION_RESTORED: "ai-window:conversation-restored",
  MODEL_CHANGED: "ai-window:model-changed",
  OPENED_CONVERSATION: "ai-window:opened-conversation",
  READY: "ai-window:ready",
  SIDEBAR_HIDDEN: "ai-window:sidebar-hidden",
  SIDEBAR_NAVIGATING: "ai-window:sidebar-navigating",
  SIDEBAR_POLICY_APPLIED: "ai-window:sidebar-policy-applied",
  SIDEBAR_SHOWN: "ai-window:sidebar-shown",
  SIDEBAR_TAB_STATE_APPLIED: "ai-window:sidebar-tab-state-applied",
  SIDEBAR_TOGGLE: "ai-window:sidebar-toggle",
  SMARTBAR_INPUT: "ai-window:smartbar-input",
  STARTERS_SETTLED: "ai-window:starters-settled",
  STARTERS_VISIBILITY_CHANGED: "ai-window:starters-visibility-changed",
  TURN_FINISHED: "ai-window:turn-finished",
  TURN_STARTED: "ai-window:turn-started",
});

export const AIWINDOW_TOPIC = Object.freeze({
  CONVERSATION_SAVED: "smartwindow-conversation-saved",
});

export {
  CONVERSATION_STATUS,
  MESSAGE_ROLE,
  MEMORIES_FLAG_SOURCE,
  SYSTEM_PROMPT_TYPE,
  TOOL_RESULT_TYPE,
} from "./ChatEnums.sys.mjs";
