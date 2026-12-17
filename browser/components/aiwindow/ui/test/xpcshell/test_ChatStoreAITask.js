/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

do_get_profile();
Services.fog.initializeFOG();

const { ChatStore, ChatConversation } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);
const { AIStorage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AIStorage.sys.mjs"
);

const PATH = "/notes.txt";

async function addConversation(createdDate) {
  const conversation = new ChatConversation({
    createdDate: new Date(createdDate).getTime(),
    updatedDate: new Date(createdDate).getTime(),
    pageUrl: "https://www.firefox.com",
  });
  conversation.addUserMessage("content", "https://www.firefox.com", 0);
  await ChatStore.updateConversation(conversation);
  await AIStorage.put(conversation.id, PATH, "notes", "text/plain");
  return conversation;
}

function hasTaskData(conversation) {
  return AIStorage.has(conversation.id, PATH);
}

add_setup(async function () {
  Services.prefs.setBoolPref(
    "browser.smartwindow.removeDatabaseOnStartup",
    true
  );
  registerCleanupFunction(async () => {
    await ChatStore.destroyDatabase();
    Services.prefs.clearUserPref("browser.smartwindow.removeDatabaseOnStartup");
  });
});

add_task(async function test_deleteConversationById_deletes_its_task() {
  await ChatStore.destroyDatabase();
  const deleted = await addConversation("1/1/2025");
  const kept = await addConversation("1/1/2025");

  await ChatStore.deleteConversationById(deleted.id);

  Assert.ok(!(await hasTaskData(deleted)), "The task data is deleted");
  Assert.ok(await hasTaskData(kept), "Other tasks keep their data");
});

add_task(async function test_deleteConversationsByDateRange_deletes_tasks() {
  await ChatStore.destroyDatabase();
  const inRange = await addConversation("6/1/2025");
  const outOfRange = await addConversation("1/1/2024");

  await ChatStore.deleteConversationsByDateRange(
    new Date("1/1/2025"),
    new Date("12/31/2025")
  );

  Assert.ok(!(await hasTaskData(inRange)), "Tasks in the range are deleted");
  Assert.ok(
    await hasTaskData(outOfRange),
    "Tasks outside the range keep their data"
  );
});

add_task(async function test_deleteAllConversations_deletes_all_tasks() {
  await ChatStore.destroyDatabase();
  const first = await addConversation("1/1/2025");
  const second = await addConversation("6/1/2025");

  await ChatStore.deleteAllConversations();

  Assert.ok(!(await hasTaskData(first)), "The first task data is deleted");
  Assert.ok(!(await hasTaskData(second)), "The second task data is deleted");
});
