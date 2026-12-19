/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { JourneyStore, JourneyStoreImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyStore.sys.mjs"
);

const PATH = testStorePath("journeys-test.json.lz4");
const stores = new RestartableStore(JourneyStoreImpl, PATH);
let store;

registerCleanupFunction(async () => {
  await stores.close();
  await IOUtils.remove(PATH, { ignoreAbsent: true });
});

describe("JourneyStore", () => {
  beforeEach(async () => {
    store = await stores.reset();
  });

  it("should start empty without a file", async () => {
    Assert.deepEqual(await store.getAll(), [], "A missing file starts empty");
  });

  it("should return the same instance from repeated imports", () => {
    const imported = ChromeUtils.importESModule(
      "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyStore.sys.mjs"
    );
    Assert.strictEqual(
      imported.JourneyStore,
      JourneyStore,
      "Repeated imports return the same JourneyStore instance"
    );
  });

  it("should keep created and updated metadata across a restart", async () => {
    const expected = {
      memory_id: "memory-1",
      headline: "Compare hotels",
      status: "Compared two hotels.",
      dismissed: false,
      dismissed_until: null,
    };

    Assert.strictEqual(
      await store.addOrUpdateJourney({
        memoryId: "memory-1",
        headline: expected.headline,
        status: expected.status,
      }),
      true,
      "Creating metadata returns true"
    );
    Assert.deepEqual(
      await store.get("memory-1"),
      expected,
      "New journey defaults to not dismissed and null dismissal time"
    );
    Assert.strictEqual(
      await store.addOrUpdateJourney({
        memoryId: "memory-1",
        dismissed: true,
        dismissed_until: 1000,
      }),
      true,
      "Updating dismissal fields returns true"
    );
    expected.dismissed = true;
    expected.dismissed_until = 1000;
    Assert.deepEqual(
      await store.get("memory-1"),
      expected,
      "Updates to dismissal fields preserve other metadata fields"
    );

    Assert.strictEqual(
      await store.addOrUpdateJourney({
        memoryId: "memory-1",
        headline: "Book a hotel",
        status: "Selected a hotel.",
      }),
      true,
      "Refreshing generated text returns true"
    );
    expected.headline = "Book a hotel";
    expected.status = "Selected a hotel.";

    Assert.strictEqual(
      await store.addOrUpdateJourney({ memoryId: "memory-1" }),
      true,
      "An empty update to existing metadata returns true"
    );

    const record = await store.get("memory-1");
    Assert.deepEqual(
      record,
      expected,
      "Text refresh preserves dismissal state while updating text"
    );

    const records = await store.getAll();
    Assert.deepEqual(
      records,
      [expected],
      "getAll returns all records, including suppressed ones"
    );

    record.headline = "Changed outside the store";
    Assert.deepEqual(
      await store.get("memory-1"),
      expected,
      "Changing a get result does not change stored metadata"
    );
    records[0].status = "Changed outside the store";
    records.length = 0;
    Assert.deepEqual(
      await store.getAll(),
      [expected],
      "Changing getAll records or its array does not change stored metadata"
    );

    store = await stores.restart();
    Assert.deepEqual(
      await store.get("memory-1"),
      expected,
      "A restart reloads the created and updated metadata from disk"
    );
  });

  it("should delete and clear entries across a restart", async () => {
    const fields = {
      headline: "Compare hotels",
      status: "Compared two hotels.",
    };

    for (const id of ["memory-1", "memory-2", "memory-3"]) {
      await store.addOrUpdateJourney({ memoryId: id, ...fields });
    }
    store = await stores.restart();

    Assert.strictEqual(
      await store.deleteJourney("memory-1"),
      true,
      "Removing an existing entry returns true"
    );
    Assert.strictEqual(await store.get("memory-1"), null, "Entry is removed");
    Assert.strictEqual(
      await store.deleteJourney("memory-1"),
      false,
      "Removing an absent entry returns false"
    );
    const remaining = [
      await store.get("memory-2"),
      await store.get("memory-3"),
    ];
    Assert.deepEqual(
      (await store.getAll()).sort((a, b) =>
        a.memory_id.localeCompare(b.memory_id)
      ),
      remaining,
      "Removing one entry leaves the others unchanged"
    );

    store = await stores.restart();
    Assert.deepEqual(
      (await store.getAll()).sort((a, b) =>
        a.memory_id.localeCompare(b.memory_id)
      ),
      remaining,
      "Removal persists after reopening"
    );

    await store.clear();
    Assert.deepEqual(await store.getAll(), [], "Clear removes every entry");

    store = await stores.restart();
    Assert.deepEqual(
      await store.getAll(),
      [],
      "Clear persists after reopening"
    );
  });

  it("should validate input before storing it", async () => {
    const fields = {
      headline: "Compare hotels",
      status: "Compared two hotels.",
      dismissed: false,
      dismissed_until: null,
    };
    const expected = [{ memory_id: "existing", ...fields }];

    await store.addOrUpdateJourney({ memoryId: "existing", ...fields });

    for (const memoryId of ["", "   ", null, undefined, 42]) {
      await Assert.rejects(
        store.addOrUpdateJourney({ memoryId, ...fields }),
        /TypeError/,
        `Reject invalid memory ID: ${String(memoryId)}`
      );
    }

    await Assert.rejects(
      store.addOrUpdateJourney(fields),
      /TypeError/,
      "Reject inputs missing a memory ID"
    );

    for (const invalid of [null, undefined, [], "headline"]) {
      await Assert.rejects(
        store.addOrUpdateJourney(invalid),
        /TypeError/,
        `Reject invalid journey argument: ${String(invalid)}`
      );
      Assert.deepEqual(
        await store.getAll(),
        expected,
        "Rejected arguments do not change stored metadata"
      );
    }

    const invalidFields = [
      { headline: "" },
      { headline: "   " },
      { headline: 42 },
      { headline: undefined },
      { status: "" },
      { status: "   " },
      { status: null },
      { status: undefined },
      { dismissed: "false" },
      { dismissed: null },
      { dismissed: undefined },
      { dismissed_until: -1 },
      { dismissed_until: 1.5 },
      { dismissed_until: Number.MAX_SAFE_INTEGER + 1 },
      { dismissed_until: NaN },
      { dismissed_until: Infinity },
      { dismissed_until: "1000" },
      { dismissed_until: undefined },
      { memory_id: "replacement" },
      { unknown: true },
    ];
    for (const memoryId of ["new", "existing"]) {
      for (const [index, invalid] of invalidFields.entries()) {
        const input = {
          memoryId,
          ...fields,
          headline: "Changed headline",
          ...invalid,
        };
        await Assert.rejects(
          store.addOrUpdateJourney(input),
          /TypeError/,
          `Reject invalid fields case ${index} for ${memoryId}`
        );
        Assert.deepEqual(
          await store.getAll(),
          expected,
          "Rejected input neither creates a record nor partially updates one"
        );
      }
    }

    for (const incomplete of [
      {},
      { headline: fields.headline },
      { status: fields.status },
      { dismissed: true },
    ]) {
      Assert.strictEqual(
        await store.addOrUpdateJourney({
          memoryId: "new",
          ...incomplete,
        }),
        false,
        "Creation requires both headline and status"
      );
    }
    Assert.deepEqual(
      await store.getAll(),
      expected,
      "Only valid data is stored"
    );

    store = await stores.restart();
    Assert.deepEqual(
      await store.getAll(),
      expected,
      "Rejected creates and updates do not change persisted metadata"
    );
  });

  it("should drop invalid records when loading", async () => {
    const usable = {
      memory_id: "memory-1",
      headline: "Compare hotels",
      status: "Compared two hotels.",
      dismissed: true,
      dismissed_until: 1000,
    };
    const unusable = [
      null,
      "memory-2",
      [],
      { headline: "No ID", status: "No ID." },
      { memory_id: "   ", headline: "Blank ID", status: "Blank ID." },
      { memory_id: "memory-3", status: "No headline." },
      { memory_id: "memory-4", headline: "No status." },
      { memory_id: "memory-5", headline: "", status: "Blank headline." },
      {
        memory_id: "memory-6",
        headline: "Bad dismissal",
        status: "Bad.",
        dismissed: "true",
      },
      {
        memory_id: "memory-7",
        headline: "Bad expiry",
        status: "Bad.",
        dismissed_until: -1,
      },
    ];

    await IOUtils.writeJSON(
      PATH,
      { version: 1, journeys_metadata: [usable, ...unusable] },
      { compress: true }
    );
    Assert.deepEqual(
      await store.getAll(),
      [usable],
      "Loading drops invalid records and preserves the valid record"
    );
  });

  it("should load unsupported file shapes as an empty store", async () => {
    const usable = {
      memory_id: "memory-1",
      headline: "Compare hotels",
      status: "Compared two hotels.",
      dismissed: true,
      dismissed_until: 1000,
    };
    const cases = [
      {
        name: "Unsupported version",
        contents: { version: 2, journeys_metadata: [usable] },
      },
      {
        name: "Records are an object instead of an array",
        contents: { version: 1, journeys_metadata: {} },
      },
      { name: "Missing records", contents: { version: 1 } },
      { name: "Top-level array", contents: [usable] },
      { name: "Top-level string", contents: "not an object" },
    ];
    for (const { name, contents } of cases) {
      store = await stores.restart();
      await IOUtils.writeJSON(PATH, contents, { compress: true });
      Assert.deepEqual(
        await store.getAll(),
        [],
        `${name} loads as an empty store`
      );
    }
  });

  it("should drop unknown fields when loading", async () => {
    const expected = {
      memory_id: "memory-1",
      headline: "Compare hotels",
      status: "Compared two hotels.",
      dismissed: true,
      dismissed_until: 1000,
    };
    await IOUtils.writeJSON(
      PATH,
      { version: 1, journeys_metadata: [{ ...expected, unknown: true }] },
      { compress: true }
    );
    Assert.deepEqual(
      await store.getAll(),
      [expected],
      "Loading retains supported fields only"
    );
  });

  it("should default missing dismissal fields when loading", async () => {
    const record = {
      memory_id: "memory-1",
      headline: "Compare hotels",
      status: "Compared two hotels.",
    };
    await IOUtils.writeJSON(
      PATH,
      { version: 1, journeys_metadata: [record] },
      { compress: true }
    );
    Assert.deepEqual(
      await store.getAll(),
      [{ ...record, dismissed: false, dismissed_until: null }],
      "Loading supplies correct default values for omitted dismissal fields"
    );
  });

  it("should store, validate and copy follow-ups", async () => {
    const fields = {
      headline: "Compare hotels",
      status: "Compared two hotels.",
    };
    const expected = {
      memory_id: "memory-1",
      ...fields,
      dismissed: false,
      dismissed_until: null,
      followups: ["Which hotel is closer to the airport?", "Pack list"],
    };

    Assert.strictEqual(
      await store.addOrUpdateJourney({
        memoryId: "memory-1",
        ...fields,
        followups: expected.followups,
      }),
      true,
      "Creating a journey with follow-ups returns true"
    );
    Assert.deepEqual(
      await store.get("memory-1"),
      expected,
      "Follow-ups are stored with the journey"
    );

    Assert.strictEqual(
      await store.addOrUpdateJourney({
        memoryId: "memory-2",
        ...fields,
        followups: [],
      }),
      true,
      "An empty follow-ups array is accepted"
    );
    Assert.deepEqual(
      (await store.get("memory-2")).followups,
      [],
      "An empty follow-ups array is stored"
    );

    const stored = [await store.get("memory-1"), await store.get("memory-2")];
    for (const followups of [
      "Compare hotels",
      ["Compare hotels", ""],
      ["Compare hotels", "   "],
      ["Compare hotels", 3],
      [null],
      {},
      null,
      undefined,
    ]) {
      await Assert.rejects(
        store.addOrUpdateJourney({ memoryId: "memory-1", followups }),
        /TypeError/,
        `Reject invalid follow-ups: ${JSON.stringify(followups)}`
      );
    }
    Assert.deepEqual(
      [await store.get("memory-1"), await store.get("memory-2")],
      stored,
      "Rejected follow-ups do not change stored metadata"
    );

    const input = ["Original follow-up"];
    await store.addOrUpdateJourney({
      memoryId: "memory-3",
      ...fields,
      followups: input,
    });
    input.push("Changed after saving");
    const record = await store.get("memory-3");
    Assert.deepEqual(
      record.followups,
      ["Original follow-up"],
      "Changing the saved input array does not change stored follow-ups"
    );
    record.followups.push("Changed from get");
    (await store.getAll())
      .find(journey => journey.memory_id === "memory-3")
      .followups.push("Changed from getAll");
    Assert.deepEqual(
      (await store.get("memory-3")).followups,
      ["Original follow-up"],
      "Changing returned follow-up arrays does not change stored follow-ups"
    );

    store = await stores.restart();
    Assert.deepEqual(
      await store.get("memory-1"),
      expected,
      "Follow-ups persist across a restart"
    );
  });

  it("should validate follow-ups when loading", async () => {
    const base = {
      headline: "Compare hotels",
      status: "Compared two hotels.",
      dismissed: false,
      dismissed_until: null,
    };
    const usable = [
      { memory_id: "with-followups", ...base, followups: ["Pack list"] },
      { memory_id: "without-followups", ...base },
    ];
    await IOUtils.writeJSON(
      PATH,
      {
        version: 1,
        journeys_metadata: [
          ...usable,
          { memory_id: "bad-type", ...base, followups: "Pack list" },
          { memory_id: "bad-item", ...base, followups: ["Pack list", ""] },
        ],
      },
      { compress: true }
    );
    Assert.deepEqual(
      (await store.getAll()).sort((a, b) =>
        a.memory_id.localeCompare(b.memory_id)
      ),
      usable.sort((a, b) => a.memory_id.localeCompare(b.memory_id)),
      "Loading keeps valid follow-ups, allows records without them, and drops records with invalid ones"
    );
  });

  it("should read a loaded record synchronously", async () => {
    await store.addOrUpdateJourney({
      memoryId: "memory-1",
      headline: "Learn about Firefox",
      status: "Read about Firefox features.",
    });
    Assert.deepEqual(
      store.getIfLoaded("memory-1"),
      await store.get("memory-1"),
      "Reads a loaded record synchronously"
    );
    Assert.strictEqual(store.getIfLoaded("unknown"), null);

    store = await stores.restart();
    Assert.strictEqual(
      store.getIfLoaded("memory-1"),
      null,
      "Nothing before the data loads"
    );
  });
});
