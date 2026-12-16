/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AITask } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AITask.sys.mjs"
);
const { ToolBroker, TOOL_CONTEXT } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/tools/ToolBroker.sys.mjs"
);

add_task(function test_get_skill_is_offered_in_chat() {
  const tools = ToolBroker.getTools(
    new AITask(AITask.generateUUID()),
    TOOL_CONTEXT.CHAT
  );

  Assert.ok(tools.some(tool => tool.name === "get_skill"));
});

add_task(async function test_get_skill_returns_prompt_text() {
  const { result } = await getSkillTool().execute(
    { name: "kit" },
    { conversation: { engine: { model: "generic" } } }
  );

  Assert.equal(typeof result, "string", "The skill has prompt text");
  Assert.ok(result.length, "The skill prompt is not empty");
});

add_task(async function test_get_skill_returns_error_on_unknown() {
  const { result } = await getSkillTool().execute(
    { name: "nonexistent" },
    { conversation: { engine: { model: "generic" } } }
  );

  Assert.deepEqual(result, { error: "Unknown skill: nonexistent" });
});

/**
 * @returns {object} The get_skill tool the chat is offered.
 */
function getSkillTool() {
  return ToolBroker.getTools(
    new AITask(AITask.generateUUID()),
    TOOL_CONTEXT.CHAT
  ).find(tool => tool.name === "get_skill");
}
