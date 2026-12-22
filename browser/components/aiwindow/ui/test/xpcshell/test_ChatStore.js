/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// TODO Bug 2050717 - break up this test file it's gotten too long

do_get_profile();
Services.fog.initializeFOG();

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  sinon: "resource://testing-common/Sinon.sys.mjs",
});

const { ChatStore, ChatConversation, ChatMessage } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);
const { UserRoleOpts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatMessage.sys.mjs"
);
const { AIWINDOW_TOPIC } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs"
);
const { TestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/TestUtils.sys.mjs"
);

async function addBasicConvoTestData(date, title, updated = null) {
  const link = "https://www.firefox.com";
  const updatedDate = updated || date;

  return addConvoWithSpecificTestData(
    new Date(date),
    link,
    link,
    title,
    "test content",
    new Date(updatedDate)
  );
}

async function addBasicConvoWithSpecificUpdatedTestData(updatedDate, title) {
  const link = "https://www.firefox.com";
  return addConvoWithSpecificTestData(
    new Date("1/1/2023"),
    link,
    link,
    title,
    "test content",
    new Date(updatedDate)
  );
}

async function addConvoWithSpecificTestData(
  createdDate,
  mainLink,
  messageLink,
  title,
  message = "the message body",
  updatedDate = false
) {
  const conversation = new ChatConversation({
    createdDate: createdDate.getTime(),
    updatedDate: updatedDate ? updatedDate.getTime() : createdDate.getTime(),
    pageUrl: mainLink,
  });
  conversation.title = title;
  conversation.addUserMessage(message, messageLink, 0);
  await gChatStore.updateConversation(conversation);

  return conversation;
}

async function addConvoWithSpecificCustomContentTestData(
  createdDate,
  mainLink,
  messageLink,
  title,
  content,
  role
) {
  const conversation = new ChatConversation({
    createdDate: createdDate.getTime(),
    updatedDate: createdDate.getTime(),
    pageUrl: mainLink,
  });
  conversation.title = title;
  conversation.addMessage(role, content, 0, { pageUrl: messageLink });
  await gChatStore.updateConversation(conversation);
}

/**
 * Runs a test atomically so that the clean up code
 * runs after each test intead of after the entire
 * list of tasks in the file are done.
 *
 * @todo Bug 2005408
 * Replace add_atomic_task usage when this Bug 1656557 lands
 *
 * @param {Function} func - The test function to run
 */
function add_atomic_task(func) {
  return add_task(async function () {
    await test_ChatStorage_setup();

    try {
      await func();
    } finally {
      await test_cleanUp();
    }
  });
}

let gChatStore, gSandbox;

async function cleanUpDatabase() {
  if (gChatStore) {
    await gChatStore.destroyDatabase();
    gChatStore = null;
  }
}

async function test_ChatStorage_setup() {
  Services.prefs.setBoolPref(
    "browser.smartwindow.removeDatabaseOnStartup",
    true
  );

  gChatStore = ChatStore;
  await gChatStore.destroyDatabase();

  gSandbox = lazy.sinon.createSandbox();
}

async function test_cleanUp() {
  Services.prefs.clearUserPref("browser.smartwindow.removeDatabaseOnStartup");

  await cleanUpDatabase();
  gSandbox.restore();
}

add_atomic_task(async function task_ChatStorage_constructor() {
  Assert.ok(gChatStore, "Should return a ChatStorage instance");
});

add_atomic_task(async function test_ChatStorage_updateConversation() {
  let success = true;
  let errorMessage = "";

  try {
    const conversation = new ChatConversation({});

    conversation.addUserMessage("test content", "https://www.firefox.com", 0);

    await gChatStore.updateConversation(conversation);
  } catch (e) {
    success = false;
    errorMessage = e.message;
  }

  Assert.ok(success, errorMessage);
});

add_atomic_task(async function test_ChatStorage_announcesSavedConversation() {
  const conversation = new ChatConversation({});
  conversation.addUserMessage("test content", "https://www.firefox.com", 0);
  const announced = TestUtils.topicObserved(
    AIWINDOW_TOPIC.CONVERSATION_SAVED,
    (subject, id) => id === conversation.id
  );

  await gChatStore.updateConversation(conversation);
  await announced;

  const stored = await gChatStore.findConversationById(conversation.id);
  Assert.equal(
    stored?.id,
    conversation.id,
    "The announced conversation is stored"
  );
});

add_atomic_task(async function test_ChatStorage_coalescesDatabaseSizeRecords() {
  const measure = gSandbox.spy(gChatStore, "getDatabaseSize");

  for (let i = 0; i < 5; i++) {
    await addBasicConvoTestData("1/1/2025", `conversation ${i}`);
  }

  Assert.equal(
    measure.callCount,
    0,
    "writes should queue a measurement rather than taking one inline"
  );

  await gChatStore.recordDatabaseSizeNow();

  Assert.equal(
    measure.callCount,
    1,
    "five queued writes should collapse into a single measurement"
  );
});

add_atomic_task(async function test_ChatStorage_findRecentConversations() {
  await addBasicConvoTestData("1/1/2025", "conversation 1");
  await addBasicConvoTestData("1/2/2025", "conversation 2");
  await addBasicConvoTestData("1/3/2025", "conversation 3");

  const recentConversations = await gChatStore.findRecentConversations(2);

  Assert.withSoftAssertions(function (soft) {
    soft.equal(recentConversations[0].title, "conversation 3");
    soft.equal(recentConversations[1].title, "conversation 2");
  });
});

add_atomic_task(async function test_ChatStorage_findConversationById() {
  let conversation = new ChatConversation({});
  conversation.title = "conversation 1";
  conversation.addUserMessage("test content", "https://www.firefox.com", 0);
  await gChatStore.updateConversation(conversation);

  const conversationId = conversation.id;

  conversation = await gChatStore.findConversationById(conversationId);

  Assert.withSoftAssertions(function (soft) {
    soft.equal(conversation.id, conversationId);
    soft.equal(conversation.title, "conversation 1");
  });
});

add_atomic_task(async function test_ChatStorage_findConversationsByDate() {
  await addBasicConvoWithSpecificUpdatedTestData("1/1/2025", "conversation 1");
  await addBasicConvoWithSpecificUpdatedTestData("6/1/2025", "conversation 2");
  await addBasicConvoWithSpecificUpdatedTestData("12/1/2025", "conversation 3");

  const startDate = new Date("5/1/2025").getTime();
  const endDate = new Date("1/1/2026").getTime();
  const conversations = await gChatStore.findConversationsByDate(
    startDate,
    endDate
  );

  const errorMessage = `Incorrect message sorting: ${JSON.stringify(conversations)}`;

  Assert.withSoftAssertions(function (soft) {
    soft.equal(
      conversations.length,
      2,
      "Incorrect number of conversations received"
    );
    soft.equal(conversations[0].title, "conversation 3", errorMessage);
    soft.equal(conversations[1].title, "conversation 2", errorMessage);
  });
});

add_atomic_task(async function test_ChatStorage_getMostRecentMessages() {
  await addTestDataForFindMessageByDate();

  const role = -1;
  const limit = 2;
  const messages = await gChatStore.getMostRecentMessages(role, limit);

  Assert.equal(messages.length, 2, "Should have retrieved 2 messages");
  Assert.equal(
    messages[0].content.content,
    "a message in august",
    "First message should be the latest"
  );
});

add_atomic_task(async function test_ChatStorage_findConversationsByURL() {
  async function addTestData() {
    await addConvoWithSpecificTestData(
      new Date("1/1/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.com"),
      "conversation 1"
    );

    await addConvoWithSpecificTestData(
      new Date("1/2/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org conversation 1"
    );

    await addConvoWithSpecificTestData(
      new Date("1/3/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org conversation 2"
    );
  }

  await addTestData();

  const conversations = await gChatStore.findConversationsByURL(
    new URL("https://www.mozilla.org")
  );

  Assert.withSoftAssertions(function (soft) {
    soft.equal(conversations.length, 2, "Chat conversations not found");
    soft.equal(conversations[0].title, "Mozilla.org conversation 2");
    soft.equal(conversations[1].title, "Mozilla.org conversation 1");
  });
});

async function addTestDataForFindMessageByDate() {
  await gChatStore.updateConversation(
    new ChatConversation({
      title: "convo 1",
      description: "",
      pageUrl: new URL("https://www.firefox.com"),
      pageMeta: {},
      messages: [
        new ChatMessage({
          createdDate: new Date("1/1/2025").getTime(),
          ordinal: 0,
          role: 0,
          content: { type: "text", content: "a message" },
          pageUrl: new URL("https://www.mozilla.com"),
        }),
      ],
    })
  );

  await gChatStore.updateConversation(
    new ChatConversation({
      title: "convo 2",
      description: "",
      pageUrl: new URL("https://www.firefox.com"),
      pageMeta: {},
      messages: [
        new ChatMessage({
          createdDate: new Date("7/1/2025").getTime(),
          ordinal: 0,
          role: 0,
          content: { type: "text", content: "a message in july" },
          pageUrl: new URL("https://www.mozilla.com"),
        }),
      ],
    })
  );

  await gChatStore.updateConversation(
    new ChatConversation({
      title: "convo 3",
      description: "",
      pageUrl: new URL("https://www.firefox.com"),
      pageMeta: {},
      messages: [
        new ChatMessage({
          createdDate: new Date("8/1/2025").getTime(),
          ordinal: 0,
          role: 1,
          content: { type: "text", content: "a message in august" },
          pageUrl: new URL("https://www.mozilla.com"),
        }),
      ],
    })
  );
}

add_atomic_task(
  async function test_withoutSpecifiedRole_ChatStorage_findMessagesByDate() {
    await addTestDataForFindMessageByDate();

    const startDate = new Date("6/1/2025");
    const endDate = new Date("1/1/2026");
    const messages = await gChatStore.findMessagesByDate(startDate, endDate);

    Assert.withSoftAssertions(function (soft) {
      soft.equal(messages.length, 2, "Chat messages not found");
      soft.equal(messages?.[0]?.content?.content, "a message in august");
      soft.equal(messages?.[1]?.content?.content, "a message in july");
    });
  }
);

add_atomic_task(async function test_limit_ChatStorage_findMessagesByDate() {
  await addTestDataForFindMessageByDate();

  const startDate = new Date("6/1/2025");
  const endDate = new Date("1/1/2026");
  const messages = await gChatStore.findMessagesByDate(
    startDate,
    endDate,
    -1,
    1
  );

  Assert.withSoftAssertions(function (soft) {
    soft.equal(messages.length, 1, "Chat messages not found");
    soft.equal(messages?.[0]?.content?.content, "a message in august");
  });
});

add_atomic_task(async function test_skip_ChatStorage_findMessagesByDate() {
  await addTestDataForFindMessageByDate();

  const startDate = new Date("6/1/2025");
  const endDate = new Date("1/1/2026");
  const messages = await gChatStore.findMessagesByDate(
    startDate,
    endDate,
    -1,
    -1,
    1
  );

  Assert.withSoftAssertions(function (soft) {
    soft.equal(messages.length, 1, "Chat messages not found");
    soft.equal(messages?.[0]?.content?.content, "a message in july");
  });
});

add_atomic_task(
  async function test_withSpecifiedRole_ChatStorage_findMessagesByDate() {
    await addTestDataForFindMessageByDate();

    const startDate = new Date("6/1/2025");
    const endDate = new Date("1/1/2026");
    const messages = await gChatStore.findMessagesByDate(startDate, endDate, 0);

    Assert.withSoftAssertions(function (soft) {
      soft.equal(messages.length, 1, "Chat messages not found");
      soft.equal(messages?.[0]?.content?.content, "a message in july");
    });
  }
);

add_atomic_task(async function test_ChatStorage_searchContent() {
  await addConvoWithSpecificTestData(
    new Date("1/2/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Mozilla.org conversation 1",
    "a random message"
  );

  await addConvoWithSpecificTestData(
    new Date("1/2/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Mozilla.org conversation 2",
    "a random message again"
  );

  await addConvoWithSpecificTestData(
    new Date("1/2/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Mozilla.org conversation 3",
    "the interesting message"
  );

  const conversations = await gChatStore.searchContent("body");

  Assert.equal(conversations.length, 3);
});

add_atomic_task(async function test_deepPath_ChatStorage_searchContent() {
  async function addTestData() {
    await addConvoWithSpecificCustomContentTestData(
      new Date("1/2/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org conversation 1",
      { type: "text", content: "a random message" },
      0 // MessageRole.USER
    );

    await addConvoWithSpecificCustomContentTestData(
      new Date("1/2/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org conversation 2",
      { type: "text", content: "a random message again" },
      0 // MessageRole.USER
    );

    await addConvoWithSpecificCustomContentTestData(
      new Date("1/2/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org conversation 3",
      {
        type: "text",
        someKey: {
          deeper: {
            keyToLookIn: "the interesting message",
          },
        },
      },
      0 // MessageRole.USER
    );
  }

  await addTestData();

  const conversations = await gChatStore.searchContent(
    "someKey.deeper.keyToLookIn"
  );

  const foundConvo = conversations[0];
  const firstMessage = foundConvo?.messages?.[0];
  const contentJson = firstMessage?.content;

  Assert.withSoftAssertions(function (soft) {
    soft.equal(conversations.length, 1);
    soft.equal(
      contentJson?.someKey?.deeper?.keyToLookIn,
      "the interesting message"
    );
  });
});

add_atomic_task(async function test_ChatStorage_search() {
  async function addTestData() {
    await addConvoWithSpecificTestData(
      new Date("1/2/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org conversation 1",
      "a random message"
    );

    await addConvoWithSpecificTestData(
      new Date("1/2/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org interesting conversation 2",
      "a random message again"
    );

    await addConvoWithSpecificTestData(
      new Date("1/2/2025"),
      new URL("https://www.firefox.com"),
      new URL("https://www.mozilla.org"),
      "Mozilla.org conversation 3",
      "some other message"
    );
  }

  await addTestData();

  const conversations = await gChatStore.search("interesting");

  Assert.withSoftAssertions(function (soft) {
    soft.equal(conversations.length, 1);
    soft.equal(
      conversations[0].title,
      "Mozilla.org interesting conversation 2"
    );

    const message = conversations[0].messages[0];
    soft.equal(message.content.body, "a random message again");
  });
});

add_atomic_task(async function test_ChatStorage_search_matchingSnippet() {
  // Title-only match: matchingSnippet should be null
  await addConvoWithSpecificTestData(
    new Date("1/2/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Conversation with xyzSnippetToken in title",
    "unrelated message body"
  );

  // Body match: matchingSnippet should be populated
  await addConvoWithSpecificTestData(
    new Date("1/2/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Unrelated title",
    "message body containing xyzSnippetToken"
  );

  const conversations = await gChatStore.search("xyzSnippetToken");

  Assert.withSoftAssertions(function (soft) {
    soft.equal(conversations.length, 2, "Both conversations match");

    const titleMatch = conversations.find(c =>
      c.title.includes("xyzSnippetToken")
    );
    const bodyMatch = conversations.find(
      c => !c.title.includes("xyzSnippetToken")
    );

    soft.equal(
      titleMatch.matchingSnippet,
      null,
      "Title-only match has no snippet"
    );
    soft.ok(
      bodyMatch.matchingSnippet?.includes("xyzSnippetToken"),
      "Body match snippet includes the search term"
    );
  });
});

add_atomic_task(
  async function test_ChatStorage_search_excludes_system_messages() {
    const conversation = new ChatConversation({
      createdDate: new Date("1/2/2025").getTime(),
      updatedDate: new Date("1/2/2025").getTime(),
    });
    conversation.title = "Unrelated title";
    // role 2 = SYSTEM
    conversation.addMessage(2, { body: "system prompt xyzSystemToken99" }, 0);
    conversation.addUserMessage("unrelated user message");
    await gChatStore.updateConversation(conversation);

    const conversations = await gChatStore.search("xyzSystemToken99");
    Assert.equal(
      conversations.length,
      0,
      "System message content excluded from search"
    );
  }
);

add_atomic_task(async function test_ChatStorage_deleteConversationById() {
  await addBasicConvoTestData("1/1/2025", "a conversation");

  let conversations = await gChatStore.findRecentConversations(10);

  Assert.equal(
    conversations.length,
    1,
    "Test conversation for deleteConversationById() did not save."
  );

  const conversation = conversations[0];

  await gChatStore.deleteConversationById(conversation.id);
  conversations = await gChatStore.findRecentConversations(10);
  Assert.equal(conversations.length, 0, "Test conversation was not deleted");
});

add_atomic_task(async function test_ChatStorage_pruneDatabase() {
  const CONVERSATION_COUNT = 100;
  const MESSAGE_CONTENT_BYTES = 50_000;
  const DELETE_BATCH_SIZE = 2;
  const REDUCE_BY_PERCENTAGE = 0.5;

  // Give each conversation one large message so it occupies its own, roughly
  // equal chunk of storage so it's deleted predictably during testing.
  const largeContent = "a".repeat(MESSAGE_CONTENT_BYTES);
  const link = "https://www.firefox.com";

  for (let i = 0; i < CONVERSATION_COUNT; i++) {
    await addConvoWithSpecificTestData(
      new Date("1/1/2025"),
      link,
      link,
      "a conversation",
      largeContent
    );
  }

  const sizeBefore = await gChatStore.getDbBytesInUse();

  await gChatStore.pruneDatabase(
    REDUCE_BY_PERCENTAGE,
    1_000_000,
    DELETE_BATCH_SIZE
  );

  const sizeAfter = await gChatStore.getDbBytesInUse();

  // Assert on the in-use byte size, which is what pruneDatabase() targets:
  // the loop stops once size drops below REDUCE_BY_PERCENTAGE of the start, so
  // this lands around ~50% every run.
  const reduction = 1 - sizeAfter / sizeBefore;
  Assert.greater(
    reduction,
    0.45,
    "pruneDatabase() should free ~50% of in-use bytes"
  );
  Assert.less(
    reduction,
    0.55,
    "pruneDatabase() should not over-free past ~50%"
  );

  // Pruning is the only path that shrinks the file, so it has to record the
  // size itself rather than leaving the metric stale-high until the next write.
  Assert.equal(
    Glean.smartWindow.chatStorage.testGetValue(),
    await gChatStore.getDatabaseSize(),
    "pruneDatabase() should record the post-vacuum file size"
  );

  const [autoVacuumRow] =
    await gChatStore.connection.execute("PRAGMA auto_vacuum");
  Assert.equal(
    autoVacuumRow.getResultByIndex(0),
    2,
    "The database should use auto_vacuum INCREMENTAL"
  );

  const [freelistRow] = await gChatStore.connection.execute(
    "PRAGMA freelist_count"
  );
  Assert.equal(
    freelistRow.getResultByIndex(0),
    0,
    "pruneDatabase() should empty the freelist"
  );
});

add_atomic_task(async function test_applyMigrations_notCalledOnInitialSetup() {
  gSandbox.stub(gChatStore, "CURRENT_SCHEMA_VERSION").returns(0);
  gSandbox.spy(gChatStore, "applyMigrations");

  // Trigger connection to db so file creates and migrations applied
  await gChatStore.getDatabaseSize();

  Assert.ok(gChatStore.applyMigrations.notCalled);
});

add_atomic_task(
  async function test_applyMigrations_calledOnceIfSchemaIsGreaterThanDb() {
    gSandbox.stub(gChatStore, "CURRENT_SCHEMA_VERSION").get(() => 2);
    gSandbox.stub(gChatStore, "getDatabaseSchemaVersion").resolves(1);
    gSandbox.stub(gChatStore, "applyMigrations");
    gSandbox.stub(gChatStore, "setSchemaVersion");

    // Trigger connection to db so file creates and migrations applied
    await gChatStore.getDatabaseSize();

    Assert.withSoftAssertions(function (soft) {
      soft.ok(gChatStore.applyMigrations.calledOnce);
      soft.ok(gChatStore.setSchemaVersion.calledWith(2));
    });
  }
);

add_atomic_task(
  async function test_applyMigrations_notCalledIfCurrentSchemaIsLessThanDbSchema_dbDowngrades() {
    gSandbox.stub(gChatStore, "CURRENT_SCHEMA_VERSION").get(() => 1);
    gSandbox.stub(gChatStore, "getDatabaseSchemaVersion").resolves(2);
    gSandbox.stub(gChatStore, "applyMigrations");
    gSandbox.stub(gChatStore, "setSchemaVersion");

    // Trigger connection to db so file creates and migrations applied
    await gChatStore.getDatabaseSize();

    Assert.withSoftAssertions(function (soft) {
      soft.ok(
        gChatStore.applyMigrations.notCalled,
        "applyMigrations was called"
      );
      soft.ok(
        gChatStore.setSchemaVersion.calledWith(1),
        "setSchemaVersion was not called with 1"
      );
    });
  }
);

const V12_INDEXES = [
  "message_role_created_date_idx",
  "message_parent_id_idx",
  "message_revision_root_idx",
];

async function getIndexNames() {
  // substr avoids a LIKE clause, which mozStorage rejects unless the pattern is
  // a bound parameter.
  const rows = await gChatStore.connection.execute(
    `SELECT name FROM sqlite_master
     WHERE type = 'index' AND substr(name, 1, 7) != 'sqlite_'
     ORDER BY name`
  );

  return rows.map(row => row.getResultByName("name"));
}

add_atomic_task(async function test_v12_indexesExistOnFreshDatabase() {
  // Trigger connection to db so file creates and migrations applied
  await gChatStore.getDatabaseSize();

  const indexes = await getIndexNames();

  Assert.withSoftAssertions(function (soft) {
    for (const name of V12_INDEXES) {
      soft.ok(indexes.includes(name), `${name} exists on a fresh database`);
    }
    soft.ok(
      !indexes.includes("message_ordinal_idx"),
      "message_ordinal_idx is not created on a fresh database"
    );
  });
});

// A fresh database and a migrated one must end up with the same indexes,
// otherwise query plans differ between new and upgraded profiles.
add_atomic_task(async function test_v12_migrationMatchesFreshSchema() {
  // Trigger connection to db so file creates and migrations applied
  await gChatStore.getDatabaseSize();

  const fresh = await getIndexNames();

  // Put the schema back to its v11 shape.
  for (const name of V12_INDEXES) {
    await gChatStore.connection.execute(`DROP INDEX ${name}`);
  }
  await gChatStore.connection.execute(
    "CREATE INDEX message_ordinal_idx ON message(ordinal)"
  );

  await gChatStore.applyMigrations(11);

  Assert.deepEqual(
    await getIndexNames(),
    fresh,
    "applyMigrations produces the same index set as a fresh database"
  );
});

async function addChatHistoryTestData() {
  await addConvoWithSpecificTestData(
    new Date("1/2/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Mozilla.org conversation 1",
    "a random message"
  );

  await addConvoWithSpecificTestData(
    new Date("1/3/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Mozilla.org interesting conversation 2",
    "a random message again"
  );

  await addConvoWithSpecificTestData(
    new Date("1/4/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Mozilla.org conversation 3",
    "some other message"
  );
}

add_atomic_task(async function test_chatHistoryView() {
  await addChatHistoryTestData();

  const entries = await gChatStore.chatHistoryView();

  Assert.withSoftAssertions(function (soft) {
    soft.equal(entries.length, 3);
    soft.equal(entries[0].title, "Mozilla.org conversation 3");
    soft.equal(entries[1].title, "Mozilla.org interesting conversation 2");
    soft.equal(entries[2].title, "Mozilla.org conversation 1");
  });
});

add_atomic_task(async function test_chatHistoryView_sorting_desc() {
  await addChatHistoryTestData();

  const entries = await gChatStore.chatHistoryView(1, 20, "desc");

  Assert.withSoftAssertions(function (soft) {
    soft.equal(entries.length, 3);
    soft.equal(entries[0].title, "Mozilla.org conversation 3");
    soft.equal(entries[1].title, "Mozilla.org interesting conversation 2");
    soft.equal(entries[2].title, "Mozilla.org conversation 1");
  });
});

add_atomic_task(async function test_chatHistoryView_sorting_asc() {
  await addChatHistoryTestData();

  const entries = await gChatStore.chatHistoryView(1, 20, "asc");

  Assert.withSoftAssertions(function (soft) {
    soft.equal(entries.length, 3);
    soft.equal(entries[0].title, "Mozilla.org conversation 1");
    soft.equal(entries[1].title, "Mozilla.org interesting conversation 2");
    soft.equal(entries[2].title, "Mozilla.org conversation 3");
  });
});

add_atomic_task(async function test_chatHistoryView_pageSize() {
  await addChatHistoryTestData();

  const entries = await gChatStore.chatHistoryView(1, 2, "asc");

  Assert.equal(entries.length, 2);
});

add_atomic_task(async function test_chatHistoryView_pageNumber() {
  await addChatHistoryTestData();

  const entries = await gChatStore.chatHistoryView(3, 1, "asc");

  Assert.withSoftAssertions(function (soft) {
    soft.equal(entries.length, 1);
    soft.equal(entries[0].title, "Mozilla.org conversation 3");
  });
});

async function addConversationWithMessages() {
  const conversation = await addConvoWithSpecificTestData(
    new Date("1/4/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.mozilla.org"),
    "Mozilla.org conversation 3",
    "some other message"
  );

  conversation.addUserMessage("test message 1");
  conversation.addUserMessage("test message 2");
  conversation.addUserMessage("test message 3");

  await gChatStore.updateConversation(conversation);

  return conversation;
}

add_atomic_task(async function test_ChatStorage_deleteMessages() {
  const conversation = await addConversationWithMessages();

  const messagesToDelete = [conversation.messages[1], conversation.messages[2]];
  await gChatStore.deleteMessages(messagesToDelete);

  const updatedConversation = await gChatStore.findConversationById(
    conversation.id
  );

  Assert.withSoftAssertions(function (soft) {
    soft.equal(
      updatedConversation.messages.length,
      1,
      "Conversations were not deleted"
    );

    soft.equal(
      updatedConversation.messages[0].convId,
      conversation.messages[0].convId,
      "The wrong conversations were deleted"
    );
  });
});

add_atomic_task(
  async function test_deleteParentMessage_ChatStorage_deleteMessages() {
    const conversation = await addConversationWithMessages();

    const messagesToDelete = [conversation.messages[1]];
    await gChatStore.deleteMessages(messagesToDelete);

    const updatedConversation = await gChatStore.findConversationById(
      conversation.id
    );

    Assert.withSoftAssertions(function (soft) {
      soft.equal(
        updatedConversation.messages.length,
        1,
        "Conversations were not deleted"
      );

      soft.equal(
        updatedConversation.messages[0].convId,
        conversation.messages[0].convId,
        "The wrong conversations were deleted"
      );
    });
  }
);

add_atomic_task(
  async function test_removeAllMessagesFromConvo_ChatStorage_deleteMessages() {
    const conversation = await addConversationWithMessages();

    await gChatStore.deleteMessages([conversation.messages[0]]);

    const updatedConversation = await gChatStore.findConversationById(
      conversation.id
    );

    Assert.equal(null, updatedConversation);
  }
);

async function addTestMessagesForUrlDeleteTests() {
  const conv0 = await addConvoWithSpecificTestData(
    new Date("1/4/2025"),
    new URL("https://www.mozilla.com"),
    new URL("https://www.mozilla.com"),
    "Mozilla.org conversation 1",
    "some other message"
  );
  const conv1 = await addConvoWithSpecificTestData(
    new Date("1/4/2025"),
    new URL("https://www.firefox.com/en-US/features/private-browsing/"),
    new URL("https://www.firefox.com/en-US/features/private-browsing/"),
    "Mozilla.org conversation 2",
    "some other message"
  );
  const conv2 = await addConvoWithSpecificTestData(
    new Date("1/4/2025"),
    new URL("https://www.firefox.com"),
    new URL("https://www.firefox.com"),
    "Mozilla.org conversation 3",
    "some other message"
  );

  return { conv0, conv1, conv2 };
}

add_atomic_task(async function test_ChatStorage_deleteAllUrlsFromMessages() {
  const { conv0, conv1, conv2 } = await addTestMessagesForUrlDeleteTests();

  await gChatStore.deleteAllUrlsFromMessages();

  const updatedConv0 = await gChatStore.findConversationById(conv0.id);
  const updatedConv1 = await gChatStore.findConversationById(conv1.id);
  const updatedConv2 = await gChatStore.findConversationById(conv2.id);

  Assert.withSoftAssertions(function (soft) {
    soft.equal(
      updatedConv0.messages[0].pageUrl,
      null,
      `Conversation 0 was not updated correctly: ${JSON.stringify(updatedConv0.messages)}`
    );
    soft.equal(
      updatedConv0.messages[0].pageHistoryDeleted,
      true,
      `Conversation 0 pageHistoryDeleted was not set to true`
    );

    soft.equal(
      updatedConv1.messages[0].pageUrl,
      null,
      `Conversation 1 was not updated correctly: ${JSON.stringify(updatedConv1.messages)}`
    );
    soft.equal(
      updatedConv1.messages[0].pageHistoryDeleted,
      true,
      `Conversation 1 pageHistoryDeleted was not set to true`
    );

    soft.equal(
      updatedConv2.messages[0].pageUrl,
      null,
      `Conversation 2 was not updated correctly: ${JSON.stringify(updatedConv2.messages)}`
    );
    soft.equal(
      updatedConv2.messages[0].pageHistoryDeleted,
      true,
      `Conversation 2 pageHistoryDeleted was not set to true`
    );
  });
});

add_atomic_task(async function test_ChatStorage_deleteUrlFromMessages() {
  const { conv1 } = await addTestMessagesForUrlDeleteTests();

  await gChatStore.deleteUrlFromMessages(
    "https://www.firefox.com/en-US/features/private-browsing/"
  );

  const updatedConv = await gChatStore.findConversationById(conv1.id);

  Assert.withSoftAssertions(function (soft) {
    soft.equal(
      updatedConv.messages[0].pageUrl,
      null,
      `Conversation 1 was not updated correctly: ${JSON.stringify(updatedConv.messages)}`
    );
    soft.equal(
      updatedConv.messages[0].pageHistoryDeleted,
      true,
      `Conversation 1 pageHistoryDeleted was not set to true`
    );
  });
});

add_atomic_task(
  async function test_ChatStorage_deleteUrlFromMessages_marksContextMentionHistoryDeleted() {
    const targetUrl = "https://www.example.com/page";
    const otherUrl = "https://www.other.com/";

    const conversation = new ChatConversation({
      createdDate: new Date("1/4/2025").getTime(),
      updatedDate: new Date("1/4/2025").getTime(),
    });
    conversation.title = "test";
    conversation.addUserMessage(
      "test message",
      new URL(targetUrl),
      new UserRoleOpts({
        contextMentions: [
          { url: targetUrl, label: "Example", iconSrc: "", type: "tab" },
          { url: otherUrl, label: "Other", iconSrc: "", type: "tab" },
        ],
      })
    );
    await gChatStore.updateConversation(conversation);

    await gChatStore.deleteUrlFromMessages(targetUrl);

    const updated = await gChatStore.findConversationById(conversation.id);
    const mentions = updated.messages[0].content.contextMentions;

    Assert.withSoftAssertions(function (soft) {
      soft.equal(
        mentions[0].historyDeleted,
        true,
        "Matching context mention should be marked historyDeleted"
      );
      soft.equal(
        mentions[1].historyDeleted,
        undefined,
        "Non-matching context mention should not be marked historyDeleted"
      );
    });
  }
);

add_atomic_task(async function test_securityProperties_roundTrip_mixedFlags() {
  const conversation = new ChatConversation({
    securityProperties: { privateData: false, untrustedInput: true },
  });
  conversation.title = "partially tainted conversation";

  // Provide at least one message so the insert has valid data
  // to bind in `updateConversation()`. Empty array causes constraint error.
  conversation.addUserMessage("test content", "https://www.firefox.com");
  await gChatStore.updateConversation(conversation);

  const restored = await gChatStore.findConversationById(conversation.id);

  Assert.ok(restored, "conversation should restore from DB");
  Assert.withSoftAssertions(function (soft) {
    soft.ok(
      restored.securityProperties.untrustedInput,
      "untrustedInput should be true after restore"
    );
    soft.ok(
      !restored.securityProperties.privateData,
      "privateData should be false after restore"
    );
  });
});

add_atomic_task(
  async function test_ChatStorage_deleteAllUrlsFromMessages_marksAllContextMentionsHistoryDeleted() {
    const conversation = new ChatConversation({
      createdDate: new Date("1/4/2025").getTime(),
      updatedDate: new Date("1/4/2025").getTime(),
    });
    conversation.title = "test";
    conversation.addUserMessage(
      "test message",
      new URL("https://www.example.com/"),
      new UserRoleOpts({
        contextMentions: [
          {
            url: "https://www.example.com/",
            label: "Example",
            iconSrc: "",
            type: "tab",
          },
          {
            url: "https://www.other.com/",
            label: "Other",
            iconSrc: "",
            type: "tab",
          },
        ],
      })
    );
    await gChatStore.updateConversation(conversation);

    await gChatStore.deleteAllUrlsFromMessages();

    const updated = await gChatStore.findConversationById(conversation.id);
    const mentions = updated.messages[0].content.contextMentions;

    Assert.withSoftAssertions(function (soft) {
      soft.equal(
        mentions[0].historyDeleted,
        true,
        "First context mention should be marked historyDeleted"
      );
      soft.equal(
        mentions[1].historyDeleted,
        true,
        "Second context mention should be marked historyDeleted"
      );
    });
  }
);

add_atomic_task(
  async function test_ChatStorage_deleteConversationsByDateRange() {
    await addBasicConvoTestData("1/1/2025", "conversation 1");
    await addBasicConvoTestData("6/1/2025", "conversation 2");
    await addBasicConvoTestData("12/1/2025", "conversation 3");

    let startDate = new Date("5/1/2025");
    let endDate = new Date("1/1/2026");
    await gChatStore.deleteConversationsByDateRange(startDate, endDate);

    let remaining = await gChatStore.findRecentConversations(10);
    Assert.equal(remaining.length, 1, "only one conversation should remain");
    Assert.equal(
      remaining[0].title,
      "conversation 1",
      "the conversation outside the range should remain"
    );
  }
);

add_atomic_task(
  async function test_ChatStorage_deleteConversationsByDateRange_messages_cascade() {
    let conv = await addBasicConvoTestData("6/1/2025", "to delete");

    let startDate = new Date("5/1/2025");
    let endDate = new Date("7/1/2025");
    await gChatStore.deleteConversationsByDateRange(startDate, endDate);

    let remaining = await gChatStore.findRecentConversations(10);
    Assert.equal(remaining.length, 0, "conversation should be deleted");

    let found = await gChatStore.findConversationById(conv.id);
    Assert.equal(
      found,
      null,
      "messages should be cascade-deleted with conversation"
    );
  }
);

add_atomic_task(async function test_ChatStorage_deleteAllConversations() {
  await addBasicConvoTestData("1/1/2025", "conversation 1");
  await addBasicConvoTestData("6/1/2025", "conversation 2");
  await addBasicConvoTestData("12/1/2025", "conversation 3");

  let before = await gChatStore.findRecentConversations(10);
  Assert.equal(before.length, 3, "should start with 3 conversations");

  await gChatStore.deleteAllConversations();

  let after = await gChatStore.findRecentConversations(10);
  Assert.equal(after.length, 0, "all conversations should be deleted");
});

add_atomic_task(
  async function test_ChatStorage_deleteAllConversations_empty_db() {
    let conversations = await gChatStore.findRecentConversations(10);
    Assert.equal(conversations.length, 0, "should start empty");

    await gChatStore.deleteAllConversations();

    conversations = await gChatStore.findRecentConversations(10);
    Assert.equal(conversations.length, 0, "should still be empty after delete");
  }
);

add_atomic_task(async function test_seenUrls_roundTrip() {
  const conversation = new ChatConversation({});
  conversation.title = "conversation with seen urls";
  conversation.addUserMessage("test content", "https://www.firefox.com");
  conversation.addSeenUrls([
    "https://example.com/page1",
    "https://example.com/page2",
  ]);
  await gChatStore.updateConversation(conversation);

  const restored = await gChatStore.findConversationById(conversation.id);

  Assert.ok(restored, "conversation should restore from DB");
  Assert.ok(
    restored.seenUrls.has("https://example.com/page1"),
    "page1 should be in seenUrls after restore"
  );
  Assert.ok(
    restored.seenUrls.has("https://example.com/page2"),
    "page2 should be in seenUrls after restore"
  );
  Assert.equal(
    restored.seenUrls.size,
    2,
    "seenUrls should have exactly 2 entries"
  );
});

add_atomic_task(async function test_serpUrlsForAnonymousFetch_roundTrip() {
  const conversation = new ChatConversation({});
  conversation.title = "conversation with search result url ledger";
  conversation.addUserMessage("test content", "https://www.firefox.com");
  conversation.addSerpUrlsForAnonymousFetch([
    "https://search-result.example.com/a",
    "https://search-result.example.com/b",
  ]);
  await gChatStore.updateConversation(conversation);

  const restored = await gChatStore.findConversationById(conversation.id);

  Assert.ok(restored, "conversation should restore from DB");
  Assert.ok(
    restored.serpUrlsForAnonymousFetch.has(
      "https://search-result.example.com/a"
    ),
    "first ledger URL should be restored"
  );
  Assert.ok(
    restored.serpUrlsForAnonymousFetch.has(
      "https://search-result.example.com/b"
    ),
    "second ledger URL should be restored"
  );
  Assert.equal(
    restored.serpUrlsForAnonymousFetch.size,
    2,
    "serpUrlsForAnonymousFetch should have exactly 2 entries"
  );
});

add_atomic_task(async function test_securityProperties_upsert_updatesFlags() {
  const conversation = new ChatConversation({});
  conversation.title = "conversation that becomes tainted";

  // Provide at least one message so the insert has valid data
  // to bind in `updateConversation()`. Empty array causes constraint error.
  conversation.addUserMessage("test content", "https://www.firefox.com");
  await gChatStore.updateConversation(conversation);

  // Simulate flags being set during conversation lifetime
  conversation.securityProperties.setUntrustedInput();
  conversation.securityProperties.setPrivateData();
  conversation.securityProperties.commit();
  await gChatStore.updateConversation(conversation);

  const restored = await gChatStore.findConversationById(conversation.id);

  Assert.ok(restored, "conversation should restore from DB");
  Assert.withSoftAssertions(function (soft) {
    soft.ok(
      restored.securityProperties.untrustedInput,
      "untrustedInput should be true after upsert"
    );
    soft.ok(
      restored.securityProperties.privateData,
      "privateData should be true after upsert"
    );
  });
});

add_atomic_task(async function test_memoriesToggled_roundTrip() {
  // Test null value (default)
  const conversation1 = new ChatConversation({});
  conversation1.title = "conversation with null memoriesToggled";
  conversation1.addUserMessage("test content", "https://www.firefox.com");
  await gChatStore.updateConversation(conversation1);

  const restored1 = await gChatStore.findConversationById(conversation1.id);
  Assert.ok(restored1, "conversation should restore from DB");
  Assert.equal(
    restored1.memoriesToggled,
    null,
    "memoriesToggled should be null after restore"
  );

  // Test true value
  const conversation2 = new ChatConversation({ memoriesToggled: true });
  conversation2.title = "conversation with memoriesToggled true";
  conversation2.addUserMessage("test content", "https://www.firefox.com");
  await gChatStore.updateConversation(conversation2);

  const restored2 = await gChatStore.findConversationById(conversation2.id);
  Assert.ok(restored2, "conversation should restore from DB");
  Assert.equal(
    restored2.memoriesToggled,
    true,
    "memoriesToggled should be true after restore"
  );

  // Test false value
  const conversation3 = new ChatConversation({ memoriesToggled: false });
  conversation3.title = "conversation with memoriesToggled false";
  conversation3.addUserMessage("test content", "https://www.firefox.com");
  await gChatStore.updateConversation(conversation3);

  const restored3 = await gChatStore.findConversationById(conversation3.id);
  Assert.ok(restored3, "conversation should restore from DB");
  Assert.equal(
    restored3.memoriesToggled,
    false,
    "memoriesToggled should be false after restore"
  );
});

add_atomic_task(async function test_memoriesToggled_upsert_updatesValue() {
  const conversation = new ChatConversation({});
  conversation.title = "conversation with changing memoriesToggled";
  conversation.addUserMessage("test content", "https://www.firefox.com");
  await gChatStore.updateConversation(conversation);

  // Simulate memories toggle being set during conversation lifetime
  conversation.memoriesToggled = true;
  await gChatStore.updateConversation(conversation);

  let restored = await gChatStore.findConversationById(conversation.id);
  Assert.ok(restored, "conversation should restore from DB");
  Assert.equal(
    restored.memoriesToggled,
    true,
    "memoriesToggled should be true after upsert"
  );

  // Toggle to false
  conversation.memoriesToggled = false;
  await gChatStore.updateConversation(conversation);

  restored = await gChatStore.findConversationById(conversation.id);
  Assert.ok(restored, "conversation should restore from DB");
  Assert.equal(
    restored.memoriesToggled,
    false,
    "memoriesToggled should be false after second upsert"
  );
});
