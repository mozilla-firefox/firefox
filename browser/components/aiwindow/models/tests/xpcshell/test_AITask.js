/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { AITask } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AITask.sys.mjs"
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
