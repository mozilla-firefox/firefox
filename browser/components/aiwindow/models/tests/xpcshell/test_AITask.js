/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { AITask } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/AITask.sys.mjs"
);
const { Conversation } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs"
);
const { ChatConversation } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
);
const { Monitor } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs"
);
const { IntervalSchedule } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs"
);

add_task(function test_principal_origin_is_the_task_id() {
  const id = AITask.generateUUID();

  const task = new AITask(id);

  Assert.ok(task.principal.isContentPrincipal, "It is a content principal");
  Assert.equal(task.principal.origin, `ai://${id}`, "Its origin is ai://<id>");
});

add_task(function test_same_id_gives_equal_principals() {
  const id = AITask.generateUUID();

  const first = new AITask(id);
  const second = new AITask(id);

  Assert.ok(
    first.principal.equals(second.principal),
    "A task recreated from its id has the same principal"
  );
});

add_task(function test_different_ids_give_different_principals() {
  const first = new AITask(AITask.generateUUID());
  const second = new AITask(AITask.generateUUID());

  Assert.notEqual(first.id, second.id, "Each task gets its own id");
  Assert.ok(
    !first.principal.equals(second.principal),
    "Different tasks have different principals"
  );
});

add_task(function test_invalid_ids_are_rejected() {
  for (const id of [
    undefined,
    null,
    42,
    "",
    "abc",
    "abc/1",
    "abc?x",
    "abc#x",
    "user@abc",
    "abc:80",
    `${AITask.generateUUID()}/x`,
    AITask.generateUUID().toUpperCase(),
  ]) {
    Assert.throws(
      () => new AITask(id),
      /Invalid AITask id/,
      `${id} is rejected`
    );
  }
});

add_task(function test_conversation_id_is_a_task_id() {
  const conversation = new Conversation();

  const task = new AITask(conversation.id);

  Assert.equal(task.principal.origin, `ai://${conversation.id}`);
});

add_task(function test_chat_conversation_id_is_a_task_id() {
  const conversation = new ChatConversation({
    title: "",
    description: "",
    pageUrl: new URL("https://example.com/"),
    pageMeta: {},
  });

  const task = new AITask(conversation.id);

  Assert.equal(task.principal.origin, `ai://${conversation.id}`);
});

add_task(function test_monitor_id_is_a_task_id() {
  const monitor = new Monitor({
    monitorPrompt: "Check for a change.",
    watchUrls: ["https://example.com/"],
    schedule: new IntervalSchedule(1),
  });

  const task = new AITask(monitor.id);

  Assert.equal(task.principal.origin, `ai://${monitor.id}`);
});
