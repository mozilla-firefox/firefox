/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ToolUITelemetry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ToolUITelemetry.sys.mjs"
);

add_setup(() => {
  Services.fog.testResetFOG();
});

describe("ToolUITelemetry", () => {
  describe("recordBrowserActionPrompt", () => {
    it("records the prompt's extras", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-123",
        message_seq: 5,
        action: "close_tabs",
        prompt_type: "safety_confirmation",
        reason: "pinned_tab",
        candidates: 3,
        preselected: 0,
      };

      ToolUITelemetry.recordBrowserActionPrompt(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPrompt,
        testData,
        "prompt"
      );
    });

    it("records each prompt as a separate event", () => {
      ToolUITelemetry.recordBrowserActionPrompt({
        location: "sidebar",
        chat_id: "multi-test-1",
        message_seq: 1,
        action: "close_tabs",
        prompt_type: "safety_confirmation",
        reason: "user_action",
        candidates: 1,
        preselected: 0,
      });
      ToolUITelemetry.recordBrowserActionPrompt({
        location: "fullpage",
        chat_id: "multi-test-2",
        message_seq: 2,
        action: "close_tabs",
        prompt_type: "safety_confirmation",
        reason: "pinned_tab",
        candidates: 3,
        preselected: 0,
      });

      const promptEvents = (
        Glean.smartWindow.browserActionPrompt.testGetValue() ?? []
      ).filter(event => event.extra.chat_id.startsWith("multi-test-"));
      Assert.equal(
        promptEvents.length,
        2,
        "Two separate browser action prompt events were recorded"
      );
      Assert.equal(
        promptEvents[0].extra.chat_id,
        "multi-test-1",
        "First event has correct chat_id"
      );
      Assert.equal(
        promptEvents[1].extra.chat_id,
        "multi-test-2",
        "Second event has correct chat_id"
      );
      Assert.equal(
        promptEvents[0].extra.reason,
        "user_action",
        "First event has correct reason"
      );
      Assert.equal(
        promptEvents[1].extra.reason,
        "pinned_tab",
        "Second event has correct reason"
      );
    });
  });

  describe("recordBrowserActionPromptResponse", () => {
    it("records a confirm response", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-456",
        message_seq: 2,
        action: "close_tabs",
        prompt_type: "safety_confirmation",
        response: "confirm",
        selected: 2,
        reason: "user_action",
      };

      ToolUITelemetry.recordBrowserActionPromptResponse(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPromptResponse,
        testData,
        "prompt response confirm"
      );
    });

    it("records a cancel response", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-789",
        message_seq: 1,
        action: "close_tabs",
        prompt_type: "safety_confirmation",
        response: "cancel",
        selected: 0,
        reason: "user_action",
      };

      ToolUITelemetry.recordBrowserActionPromptResponse(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPromptResponse,
        testData,
        "prompt response cancel"
      );
    });
  });

  describe("recordBrowserActionPromptToggleAll", () => {
    it("records select all from a chat request", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-toggle-1",
        message_seq: 3,
        action: "close_tabs",
        prompt_type: "safety_confirmation",
        entrypoint: "browser_action",
        toggle: "select_all",
        candidates: 4,
      };

      ToolUITelemetry.recordBrowserActionPromptToggleAll(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPromptToggleAll,
        testData,
        "prompt toggle all select all from a chat request"
      );
    });

    it("records deselect all from a resume pill", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-toggle-2",
        message_seq: 2,
        action: "open_tabs",
        prompt_type: "safety_confirmation",
        entrypoint: "resume",
        toggle: "deselect_all",
        candidates: 3,
      };

      ToolUITelemetry.recordBrowserActionPromptToggleAll(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPromptToggleAll,
        testData,
        "prompt toggle all deselect all from a resume pill"
      );
    });
  });

  describe("recordBrowserActionUndo", () => {
    it("records a successful undo", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-undo-123",
        message_seq: 3,
        action: "close_tabs",
        tabs_restored: 2,
        time_delta: 5000,
        result: "success",
        error: "",
      };

      ToolUITelemetry.recordBrowserActionUndo(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionUndo,
        testData,
        "undo success"
      );
    });

    it("records a failed undo", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-undo-error",
        message_seq: 4,
        action: "close_tabs",
        tabs_restored: 0,
        time_delta: 2000,
        result: "error",
        error: "invalid_window",
      };

      ToolUITelemetry.recordBrowserActionUndo(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionUndo,
        testData,
        "undo error"
      );
    });

    it("records a partially successful undo", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-partial",
        message_seq: 6,
        action: "close_tabs",
        tabs_restored: 1,
        time_delta: 3500,
        result: "partial_success",
        error: "one_or_more_tabs_failed_to_restore",
      };

      ToolUITelemetry.recordBrowserActionUndo(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionUndo,
        testData,
        "undo partial success"
      );
    });
  });

  describe("recordBrowserActionSubmit", () => {
    it("records the submit's extras", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-submit",
        message_seq: 2,
        model: "test-model",
        prompt_version: "6",
        submit_type: "enter",
        action: "close_tabs",
        trigger: "tab_mention",
        tabs_open: 5,
        mentions: 2,
      };

      ToolUITelemetry.recordBrowserActionSubmit(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionSubmit,
        testData,
        "submit"
      );
    });
  });

  describe("recordBrowserActionComplete", () => {
    it("records a successful action", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-complete",
        message_seq: 3,
        model: "test-model",
        prompt_version: "6",
        action: "close_tabs",
        trigger: "description",
        result: "success",
        tabs_affected: 2,
        undo_available: true,
        error: "",
      };

      ToolUITelemetry.recordBrowserActionComplete(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionComplete,
        testData,
        "complete success"
      );
    });

    it("records a cancelled action", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-cancelled",
        message_seq: 1,
        model: "test-model",
        prompt_version: "6",
        action: "close_tabs",
        trigger: "tab_mention",
        result: "cancelled",
        tabs_affected: 0,
        undo_available: false,
        error: "",
      };

      ToolUITelemetry.recordBrowserActionComplete(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionComplete,
        testData,
        "complete cancelled"
      );
    });

    it("records an action that matched no tab", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-nomatch",
        message_seq: 4,
        model: "test-model",
        prompt_version: "6",
        action: "close_tabs",
        trigger: "description",
        result: "no_match",
        tabs_affected: 0,
        undo_available: false,
        error: "no_open_tab_match",
      };

      ToolUITelemetry.recordBrowserActionComplete(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionComplete,
        testData,
        "complete no match"
      );
    });
  });

  // group_tabs reuses the same record functions as close_tabs, so these only
  // pin the per-action payload rather than re-testing each function's wiring.
  describe("group_tabs", () => {
    it("records a prompt", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-group-123",
        message_seq: 5,
        action: "group_tabs",
        prompt_type: "safety_confirmation",
        reason: "user_action",
        candidates: 5,
        preselected: 0,
      };

      ToolUITelemetry.recordBrowserActionPrompt(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPrompt,
        testData,
        "group_tabs prompt"
      );
    });

    it("records a confirm response", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-group-confirm",
        message_seq: 10,
        action: "group_tabs",
        prompt_type: "safety_confirmation",
        response: "confirm",
        selected: 4,
        reason: "user_action",
      };

      ToolUITelemetry.recordBrowserActionPromptResponse(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPromptResponse,
        testData,
        "group_tabs prompt response confirm"
      );
    });

    it("records a cancel response", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-group-cancel",
        message_seq: 7,
        action: "group_tabs",
        prompt_type: "safety_confirmation",
        response: "cancel",
        selected: 0,
        reason: "user_action",
      };

      ToolUITelemetry.recordBrowserActionPromptResponse(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionPromptResponse,
        testData,
        "group_tabs prompt response cancel"
      );
    });

    it("records a successful undo", () => {
      const testData = {
        location: "sidebar",
        chat_id: "test-chat-undo-group-success",
        message_seq: 3,
        action: "group_tabs",
        tabs_restored: 5,
        time_delta: 3000,
        result: "success",
        error: "",
      };

      ToolUITelemetry.recordBrowserActionUndo(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionUndo,
        testData,
        "group_tabs undo success"
      );
    });

    it("records a failed undo", () => {
      const testData = {
        location: "fullpage",
        chat_id: "test-chat-undo-group-error",
        message_seq: 4,
        action: "group_tabs",
        tabs_restored: 0,
        time_delta: 2000,
        result: "error",
        error: "ungroup_failed",
      };

      ToolUITelemetry.recordBrowserActionUndo(testData);

      assertGleanEvent(
        Glean.smartWindow.browserActionUndo,
        testData,
        "group_tabs undo error"
      );
    });
  });
});

/**
 * Asserts that `metric` holds one event for `expected.chat_id`, carrying
 * `expected` as its extras.
 *
 * @param {object} metric - A Glean event metric.
 * @param {object} expected - The data the event was recorded with. Glean
 *   stores extras as strings, so values are compared as strings.
 * @param {string} message
 */
function assertGleanEvent(metric, expected, message) {
  const events = (metric.testGetValue() ?? []).filter(
    event => event.extra.chat_id === expected.chat_id
  );
  const expectedString = Object.fromEntries(
    Object.entries(expected).map(([key, value]) => [key, String(value)])
  );
  Assert.equal(events.length, 1, `${message}: one event recorded`);
  Assert.deepEqual(
    events[0]?.extra,
    expectedString,
    `${message}: extras match`
  );
}
