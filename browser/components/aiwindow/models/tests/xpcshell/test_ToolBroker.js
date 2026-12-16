/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Unit tests for the broker's own bookkeeping. Assert how brokering behaves in
// a chat with end to end browser tests that mock only the model, such as
// browser/components/aiwindow/ui/test/browser/chat/browser_chat_tool_broker.js.

const { AITask } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AITask.sys.mjs"
);
const { Tool } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs"
);
const { ToolBroker, TOOL_CONTEXT } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/ToolBroker.sys.mjs"
);

const registeredNames = new Set();

do_get_profile();
Services.fog.initializeFOG();

add_tool_task(function test_getTool_unknown_name() {
  Assert.equal(ToolBroker.getTool("test_unknown"), null);
});

add_tool_task(function test_registerTool_makes_the_tool_available() {
  const tool = makeTool("test_registered");
  const task = new AITask(AITask.generateUUID());

  registerForTest(tool, [TOOL_CONTEXT.TEST]);

  Assert.equal(ToolBroker.getTool("test_registered"), tool);
  Assert.deepEqual(ToolBroker.getTools(task, TOOL_CONTEXT.TEST), [tool]);
});

add_tool_task(function test_registerTool_only_in_its_contexts() {
  const task = new AITask(AITask.generateUUID());

  registerForTest(makeTool("test_context_only"), [TOOL_CONTEXT.TEST]);

  Assert.ok(
    !ToolBroker.getTools(task, TOOL_CONTEXT.CHAT).some(
      tool => tool.name === "test_context_only"
    ),
    "A tool is not offered in a context it was not registered for"
  );
});

add_tool_task(function test_registerTool_in_several_contexts() {
  const tool = makeTool("test_several_contexts");
  const task = new AITask(AITask.generateUUID());

  registerForTest(tool, [TOOL_CONTEXT.TEST, TOOL_CONTEXT.CHAT]);

  Assert.ok(ToolBroker.getTools(task, TOOL_CONTEXT.TEST).includes(tool));
  Assert.ok(ToolBroker.getTools(task, TOOL_CONTEXT.CHAT).includes(tool));
});

add_tool_task(function test_registerTool_duplicate_name_throws() {
  registerForTest(makeTool("test_duplicate"), [TOOL_CONTEXT.TEST]);

  Assert.throws(
    () =>
      ToolBroker.registerTool(makeTool("test_duplicate"), [TOOL_CONTEXT.TEST]),
    /already registered/
  );
});

add_tool_task(function test_registerTool_rejects_a_non_tool() {
  Assert.throws(
    () =>
      ToolBroker.registerTool(
        { name: "test_not_a_tool", isAvailable: () => true },
        [TOOL_CONTEXT.TEST]
      ),
    /not a Tool/
  );
  Assert.equal(ToolBroker.getTool("test_not_a_tool"), null);
});

add_tool_task(function test_registerTool_rejects_null_and_undefined() {
  for (const tool of [null, undefined]) {
    Assert.throws(
      () => ToolBroker.registerTool(tool, [TOOL_CONTEXT.TEST]),
      /not a Tool/,
      `${tool} is rejected`
    );
  }
});

add_tool_task(function test_unregisterTool_removes_the_tool() {
  const task = new AITask(AITask.generateUUID());
  ToolBroker.registerTool(makeTool("test_unregistered"), [TOOL_CONTEXT.TEST]);

  ToolBroker.unregisterTool("test_unregistered");

  Assert.equal(ToolBroker.getTool("test_unregistered"), null);
  Assert.deepEqual(ToolBroker.getTools(task, TOOL_CONTEXT.TEST), []);
});

add_tool_task(function test_unavailable_tool_is_not_offered() {
  const tool = makeTool("test_unavailable", { available: false });
  const task = new AITask(AITask.generateUUID());

  registerForTest(tool, [TOOL_CONTEXT.TEST]);

  Assert.deepEqual(ToolBroker.getTools(task, TOOL_CONTEXT.TEST), []);
  Assert.equal(
    ToolBroker.getTool("test_unavailable"),
    tool,
    "An unavailable tool can still be looked up for past tool calls"
  );
});

add_tool_task(function test_availability_is_checked_on_every_call() {
  let available = true;
  const tool = makeTool("test_toggled", { available: () => available });
  const task = new AITask(AITask.generateUUID());
  registerForTest(tool, [TOOL_CONTEXT.TEST]);
  Assert.deepEqual(ToolBroker.getTools(task, TOOL_CONTEXT.TEST), [tool]);

  available = false;

  Assert.deepEqual(ToolBroker.getTools(task, TOOL_CONTEXT.TEST), []);
});

add_tool_task(function test_getTools_keeps_registration_order() {
  const first = makeTool("test_first");
  const second = makeTool("test_second");
  const task = new AITask(AITask.generateUUID());

  registerForTest(first, [TOOL_CONTEXT.TEST]);
  registerForTest(second, [TOOL_CONTEXT.TEST]);

  Assert.deepEqual(ToolBroker.getTools(task, TOOL_CONTEXT.TEST), [
    first,
    second,
  ]);
});

add_tool_task(async function test_offered_tool_runs_with_its_invocation() {
  const task = new AITask(AITask.generateUUID());
  registerForTest(makeTool("test_execute"), [TOOL_CONTEXT.TEST]);
  const [tool] = ToolBroker.getTools(task, TOOL_CONTEXT.TEST);

  const outcome = await tool.execute(
    { value: 1 },
    { task, conversation: makeConversation(), toolCallId: "call-1" }
  );

  Assert.deepEqual(outcome, {
    result: { params: { value: 1 }, taskId: task.id, toolCallId: "call-1" },
  });
});

add_tool_task(async function test_execute_runs_with_an_object() {
  const task = new AITask(AITask.generateUUID());
  const tool = makeTool("test_params");

  for (const params of [null, undefined, "text", 1, ["a"]]) {
    const outcome = await tool.execute(params, {
      task,
      conversation: makeConversation(),
      toolCallId: "call",
    });
    Assert.deepEqual(
      outcome.result.params,
      {},
      `${JSON.stringify(params)} reaches run as an empty object`
    );
  }
});

add_tool_task(async function test_execute_fills_defaults() {
  const task = new AITask(AITask.generateUUID());
  const tool = makeTool("test_defaults", { parameters: SCHEMA });

  const outcome = await tool.execute(
    { query: "q" },
    { task, conversation: makeConversation(), toolCallId: "call" }
  );

  Assert.deepEqual(outcome.result.params, { query: "q", limit: 5 });
});

add_tool_task(async function test_execute_keeps_given_values() {
  const task = new AITask(AITask.generateUUID());
  const tool = makeTool("test_given", { parameters: SCHEMA });

  const outcome = await tool.execute(
    { query: "q", limit: 2 },
    { task, conversation: makeConversation(), toolCallId: "call" }
  );

  Assert.deepEqual(outcome.result.params, { query: "q", limit: 2 });
});

add_tool_task(async function test_execute_treats_null_as_missing() {
  const task = new AITask(AITask.generateUUID());
  const tool = makeTool("test_null", { parameters: SCHEMA });

  const outcome = await tool.execute(
    { query: "q", limit: null },
    { task, conversation: makeConversation(), toolCallId: "call" }
  );

  Assert.deepEqual(outcome.result.params, { query: "q", limit: 5 });
});

add_tool_task(async function test_execute_refuses_invalid_params() {
  const task = new AITask(AITask.generateUUID());
  let ran = false;
  const tool = makeTool("test_invalid", { parameters: SCHEMA });
  tool.run = async () => {
    ran = true;
    return { result: "ran" };
  };

  for (const params of [{}, { query: 1 }, { query: "q", limit: "5" }]) {
    const outcome = await tool.execute(params, {
      task,
      conversation: makeConversation(),
      toolCallId: "call",
    });
    Assert.equal(
      outcome.refused,
      "invalid_arguments",
      `${JSON.stringify(params)} is refused`
    );
    Assert.ok(
      outcome.result.startsWith("Error: invalid arguments for test_invalid"),
      "The model is told why"
    );
  }
  Assert.ok(!ran, "run is not called with invalid parameters");
});

add_tool_task(async function test_execute_records_a_thrown_error() {
  Services.fog.testResetFOG();
  const tool = makeTool("test_throws");
  tool.run = async () => {
    throw new Error("boom");
  };

  await Assert.rejects(tool.execute({}, makeInvocation()), /boom/);

  Assert.deepEqual(
    toolCallEvents(),
    [["test_throws", "execution_failed"]],
    "A call that throws is recorded as a failure"
  );
});

add_tool_task(async function test_execute_records_a_missing_outcome() {
  Services.fog.testResetFOG();
  const tool = makeTool("test_no_outcome");
  tool.run = async () => undefined;

  await Assert.rejects(
    tool.execute({}, makeInvocation()),
    /test_no_outcome returned no outcome/
  );

  Assert.deepEqual(
    toolCallEvents(),
    [["test_no_outcome", "execution_failed"]],
    "A missing outcome is recorded as a failure"
  );
});

add_tool_task(function test_definition_needs_description_and_parameters() {
  /**
   * A tool that defines neither a description nor parameters.
   */
  class IncompleteTool extends Tool {
    name = "test_incomplete";
  }

  Assert.throws(
    () => new IncompleteTool().definition,
    /test_incomplete has no description/
  );

  /**
   * A tool that defines a description but no parameters.
   */
  class NoParametersTool extends IncompleteTool {
    description = "A tool without parameters.";
  }

  Assert.throws(
    () => new NoParametersTool().definition,
    /test_incomplete has no parameters/
  );
});

add_tool_task(function test_definition_uses_getters() {
  /**
   * A tool whose description and parameters are getters.
   */
  class DynamicTool extends Tool {
    name = "test_dynamic";
    get description() {
      return "A dynamic tool.";
    }
    get parameters() {
      return { type: "object", properties: {} };
    }
  }

  Assert.deepEqual(new DynamicTool().definition, {
    type: "function",
    function: {
      name: "test_dynamic",
      description: "A dynamic tool.",
      parameters: { type: "object", properties: {} },
    },
  });
});

add_tool_task(function test_getUIArgs_gets_an_object() {
  const tool = makeTool("test_ui_args");
  tool.uiArgs = params => ({ seen: params });

  Assert.deepEqual(tool.getUIArgs(null), { seen: {} });
  Assert.deepEqual(tool.getUIArgs({ a: 1 }), { seen: { a: 1 } });
});

const SCHEMA = {
  type: "object",
  properties: {
    query: { type: "string", description: "The query." },
    limit: { type: "integer", description: "The limit.", default: 5 },
  },
  required: ["query"],
};

/**
 * A tool for the TEST context whose result echoes what it ran with.
 *
 * @param {string} name
 * @param {object} [options]
 * @param {boolean | (() => boolean)} [options.available] - What
 *   isAvailable() returns.
 * @param {object} [options.parameters] - The JSON schema of its parameters.
 * @returns {Tool}
 */
function makeTool(
  name,
  { available = true, parameters = { type: "object", properties: {} } } = {}
) {
  /**
   * A tool that records what it runs with.
   */
  class TestTool extends Tool {
    name = name;
    description = "A test tool.";
    parameters = parameters;

    isAvailable() {
      return typeof available === "function" ? available() : available;
    }

    async run(params, invocation) {
      return {
        result: {
          params,
          taskId: invocation.task.id,
          toolCallId: invocation.toolCallId,
        },
      };
    }
  }
  return new TestTool();
}

/**
 * @returns {ToolInvocation}
 */
function makeInvocation() {
  return {
    task: new AITask(AITask.generateUUID()),
    conversation: makeConversation(),
    mode: "sidebar",
    toolCallId: "call",
  };
}

/**
 * @returns {Array<[string, string]>} The tool name and error of each recorded
 *   tool_call event.
 */
function toolCallEvents() {
  return (Glean.smartWindow.toolCall.testGetValue() ?? []).map(event => [
    event.extra.tool_name,
    event.extra.error ?? "",
  ]);
}

/**
 * Adds a task that unregisters the tools it registered with registerForTest
 * when it ends, even if it fails.
 *
 * @param {Function} testFn
 */
function add_tool_task(testFn) {
  const task = async () => {
    try {
      await testFn();
    } finally {
      for (const name of registeredNames) {
        ToolBroker.unregisterTool(name);
      }
      registeredNames.clear();
    }
  };
  Object.defineProperty(task, "name", { value: testFn.name });
  add_task(task);
}

/**
 * Registers a tool for the rest of the current task.
 *
 * @param {object} tool
 * @param {Array<string>} contexts
 */
function registerForTest(tool, contexts) {
  ToolBroker.registerTool(tool, contexts);
  registeredNames.add(tool.name);
}
