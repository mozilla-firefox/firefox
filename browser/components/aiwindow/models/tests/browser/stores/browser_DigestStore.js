/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { DigestStore, DigestStoreImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
);
const { DIGEST_LENGTH, DIGEST_STATUS, DIGEST_SCHEDULE_TYPE } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs"
  );

const { MEMORY_FILTER_COMPARATOR } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/MemoryStoreConstants.sys.mjs"
);

const path = testStorePath("digests-test.json.lz4");
const stores = new RestartableStore(DigestStoreImpl, path);

registerCleanupFunction(async () => {
  await stores.close();
  await IOUtils.remove(path, { ignoreAbsent: true });
});

describe("DigestStore", () => {
  let store;

  beforeEach(async () => {
    store = await stores.reset();
  });

  describe("initialization and persistence", () => {
    it("should start empty", async () => {
      Assert.deepEqual(
        await store.getDigests(),
        [],
        "A missing file starts empty"
      );
    });

    it("should return the same DigestStore instance from repeated imports", () => {
      const imported = ChromeUtils.importESModule(
        "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
      );
      Assert.strictEqual(
        imported.DigestStore,
        DigestStore,
        "Repeated imports return the same DigestStore instance"
      );
    });

    it("should load digests from disk on first use", async () => {
      const digests = [
        makeDigest(),
        makeDigest({
          id: "9c858901-8a57-4791-81fe-4c455b099bc9",
          status: DIGEST_STATUS.SUGGESTED,
          unread: false,
          schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
          next_run_time: null,
          enabled_at: null,
        }),
      ];
      // Save the file directly without relying on DigestStore to save
      // This makes sure the file ends up where we want, so we can test loading
      await IOUtils.writeJSON(
        path,
        { version: 1, digests },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        digests,
        "Loading returns the digests stored on disk"
      );
    });

    it("should load fields that aren't required whether empty, null, or set", async () => {
      const allNull = makeDigest({
        id: "all-null",
        schedule: null,
        length: null,
        last_run_time: null,
        last_read_time: null,
        next_run_time: null,
        enabled_at: null,
      });
      const allSet = makeDigest({
        id: "all-set",
        ai_tab_slug: [
          { slug: "lisbon-news-suggested", ran_at: null },
          { slug: "lisbon-news", ran_at: 1000 },
          { slug: "lisbon-news-2", ran_at: 2000 },
        ],
        length: DIGEST_LENGTH.SHORT,
        best_suggestion: true,
        last_run_time: 2000,
        last_read_time: 2500,
        next_run_time: 3000,
        enabled_at: 1500,
      });
      await IOUtils.writeJSON(
        path,
        { version: 1, digests: [allNull, allSet] },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        [allNull, allSet],
        "ai_tab_slug, schedule, length, best_suggestion, last_run_time, last_read_time, next_run_time, and enabled_at load unchanged whether empty, null, or set"
      );
    });

    it("should migrate a digest saved before enabled_at existed", async () => {
      const withoutEnabledAt = overrides => {
        const digest = makeDigest(overrides);
        delete digest.enabled_at;
        return digest;
      };
      const enabledRan = withoutEnabledAt({
        id: "enabled-ran",
        last_run_time: 2000,
        updated_at: 2500,
      });
      const enabledNeverRun = withoutEnabledAt({
        id: "enabled-never-run",
        last_run_time: null,
        updated_at: 1500,
      });
      const suggested = withoutEnabledAt({
        id: "suggested",
        status: DIGEST_STATUS.SUGGESTED,
        last_run_time: 2000,
      });
      const disabled = withoutEnabledAt({
        id: "disabled",
        status: DIGEST_STATUS.DISABLED,
        last_run_time: 2000,
      });
      await IOUtils.writeJSON(
        path,
        {
          version: 1,
          digests: [enabledRan, enabledNeverRun, suggested, disabled],
        },
        { compress: true }
      );

      const expected = [
        { ...enabledRan, enabled_at: 2000 },
        { ...enabledNeverRun, enabled_at: 1500 },
        { ...suggested, enabled_at: null },
        { ...disabled, enabled_at: null },
      ];
      Assert.deepEqual(
        await store.getDigests(),
        expected,
        "An enabled digest gets last_run_time, or updated_at if never run; others get null"
      );

      await store.requestSave();
      store = await stores.restart();
      Assert.deepEqual(
        await IOUtils.readJSON(path, { decompress: true }),
        { version: 1, digests: expected },
        "The next save writes the migrated enabled_at"
      );
    });

    it("should load a digest saved before best_suggestion existed as not the best", async () => {
      const withoutBest = makeDigest();
      delete withoutBest.best_suggestion;
      await IOUtils.writeJSON(
        path,
        { version: 1, digests: [withoutBest] },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        [{ ...withoutBest, best_suggestion: false }],
        "A digest without best_suggestion loads with best_suggestion false"
      );
    });

    it("should load a digest saved before length existed with a null length", async () => {
      const withoutLength = makeDigest();
      delete withoutLength.length;
      await IOUtils.writeJSON(
        path,
        { version: 1, digests: [withoutLength] },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        [{ ...withoutLength, length: null }],
        "A digest without a length loads with a null length"
      );
    });

    it("should migrate a digest saved with a single ai_tab_slug or null", async () => {
      const withSlug = makeDigest({
        id: "with-slug",
        ai_tab_slug: "lisbon-news",
        last_run_time: 2000,
      });
      const withSlugNeverRun = makeDigest({
        id: "with-slug-never-run",
        ai_tab_slug: "porto-news",
        last_run_time: null,
        updated_at: 1500,
      });
      const withoutSlug = makeDigest({ id: "without-slug", ai_tab_slug: null });
      const withBlankSlug = makeDigest({
        id: "with-blank-slug",
        ai_tab_slug: "",
      });
      await IOUtils.writeJSON(
        path,
        {
          version: 1,
          digests: [withSlug, withSlugNeverRun, withoutSlug, withBlankSlug],
        },
        { compress: true }
      );

      const expected = [
        {
          ...withSlug,
          ai_tab_slug: [{ slug: "lisbon-news", ran_at: 2000 }],
        },
        {
          ...withSlugNeverRun,
          ai_tab_slug: [{ slug: "porto-news", ran_at: 1500 }],
        },
        { ...withoutSlug, ai_tab_slug: [] },
      ];
      Assert.deepEqual(
        await store.getDigests(),
        expected,
        "A saved slug becomes the only entry, ran at last_run_time or updated_at if never run; null becomes empty; a blank slug is dropped"
      );

      await store.requestSave();
      store = await stores.restart();
      Assert.deepEqual(
        await IOUtils.readJSON(path, { decompress: true }),
        { version: 1, digests: expected },
        "The next save writes the migrated ai_tab_slug"
      );
    });

    it("should write to disk when a save is requested", async () => {
      // Clear, save clean, flush, and read back immediately
      await store.requestSave();
      store = await stores.restart();
      Assert.deepEqual(
        await IOUtils.readJSON(path, { decompress: true }),
        { version: 1, digests: [] },
        "requestSave writes the current state to disk"
      );

      // Add a digest, flush, and read back.
      const digest = makeDigest();
      await store.addDigest(digest);
      await store.requestSave();
      store = await stores.restart();
      Assert.deepEqual(
        await IOUtils.readJSON(path, { decompress: true }),
        { version: 1, digests: [digest] },
        "The file on disk contains the added digest"
      );
    });
  });

  describe("addDigest", () => {
    it("should keep a new digest when read back and reloaded from disk", async () => {
      const digest = makeDigest();
      Assert.deepEqual(
        await store.addDigest(digest),
        digest,
        "addDigest returns the stored digest"
      );
      Assert.deepEqual(
        await store.getDigests(),
        [digest],
        "getDigests returns the added digest"
      );

      store = await stores.restart();
      Assert.deepEqual(
        await store.getDigests(),
        [digest],
        "Flush + reset reloads the added digest from disk"
      );
    });

    it("should add defaults for fields that aren't required", async () => {
      const required = {
        memory_id: "mem.0000abcd",
        title: "Tourist news in Lisbon",
        description: "Give me general tourism news from Lisbon.",
      };
      const before = Date.now();
      const digest = await store.addDigest(required);
      const after = Date.now();

      Assert.stringMatches(
        digest.id,
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        "A missing id defaults to a UUID"
      );
      Assert.greaterOrEqual(
        digest.created_at,
        before,
        "created_at is greater than or equal to the time before the digest was created"
      );
      Assert.lessOrEqual(
        digest.created_at,
        after,
        "created_at is is less than or equal to the time after the digest was created"
      );
      Assert.deepEqual(
        digest,
        {
          ...required,
          id: digest.id,
          status: DIGEST_STATUS.SUGGESTED,
          unread: false,
          ai_tab_slug: [],
          domains: [],
          schedule: null,
          length: null,
          best_suggestion: false,
          last_run_time: null,
          last_read_time: null,
          next_run_time: null,
          enabled_at: null,
          created_at: digest.created_at,
          updated_at: digest.created_at,
        },
        "Omitted fields get default values"
      );

      // Adding the same fields again without an ID creates a separate digest with a new ID
      const second = await store.addDigest(required);
      Assert.notEqual(second.id, digest.id, "Each digest gets a new id");
    });

    it("should not be affected by in-place edits to the input or returned digest", async () => {
      const input = makeDigest();
      const expected = structuredClone(input);
      const returned = await store.addDigest(input);

      input.title = "Changed outside the store";
      input.schedule.hour = 23;
      input.domains.push("changed.example");
      input.ai_tab_slug.push({ slug: "changed", ran_at: 1 });
      returned.title = "Changed outside the store";
      returned.schedule.hour = 23;
      Assert.deepEqual(
        await store.getDigests(),
        [expected],
        "Changing the input or the returned digest does not change stored digests"
      );
    });

    it("should reject invalid digests without storing them", async () => {
      const existing = makeDigest();
      await store.addDigest(existing);

      const assertRejected = async (input, message) => {
        await Assert.rejects(store.addDigest(input), /TypeError/, message);
        Assert.deepEqual(
          await store.getDigests(),
          [existing],
          `Rejected input does not change stored digests: ${message}`
        );
      };

      // Check addDigest rejects different non-Object data types
      for (const invalid of [null, undefined, [], "digest", 42]) {
        await assertRejected(invalid, `Invalid argument: ${String(invalid)}`);
      }

      // Check addDigest rejects when specific required fields are missing
      const newDigest = makeDigest({
        id: "a7c9e0a4-7f0a-4a40-9d8b-1c2a3e4f5a6b",
      });
      for (const field of ["memory_id", "title", "description"]) {
        const input = { ...newDigest };
        delete input[field];
        await assertRejected(input, `Missing required field: ${field}`);
      }

      // Check addDigest rejects when fields contain the incorrect data type
      const invalidFields = [
        { id: "" },
        { id: 42 },
        { status: "paused" },
        { status: undefined },
        { unread: "true" },
        { memory_id: "   " },
        { ai_tab_slug: null },
        { ai_tab_slug: "lisbon-news" },
        { ai_tab_slug: ["lisbon-news"] },
        { ai_tab_slug: [null] },
        { ai_tab_slug: [[]] },
        { ai_tab_slug: [{ slug: "lisbon-news" }] },
        { ai_tab_slug: [{ ran_at: 1000 }] },
        { ai_tab_slug: [{ slug: "   ", ran_at: 1000 }] },
        { ai_tab_slug: [{ slug: 42, ran_at: 1000 }] },
        { ai_tab_slug: [{ slug: "lisbon-news", ran_at: -1 }] },
        { ai_tab_slug: [{ slug: "lisbon-news", ran_at: 1.5 }] },
        { ai_tab_slug: [{ slug: "lisbon-news", ran_at: 1000, extra: true }] },
        {
          ai_tab_slug: [
            { slug: "lisbon-news", ran_at: 1000 },
            { slug: "", ran_at: 2000 },
          ],
        },
        { domains: "visitlisboa.com" },
        { domains: null },
        { domains: [""] },
        { domains: ["visitlisboa.com", 42] },
        { title: "" },
        { description: 42 },
        { length: "long" },
        { length: "" },
        { length: undefined },
        { best_suggestion: "true" },
        { best_suggestion: null },
        { last_run_time: -1 },
        { last_run_time: 1.5 },
        { last_run_time: undefined },
        { last_read_time: -1 },
        { last_read_time: "1000" },
        { next_run_time: "1000" },
        { next_run_time: NaN },
        { enabled_at: -1 },
        { enabled_at: "1000" },
        { enabled_at: undefined },
        { created_at: null },
        { updated_at: Infinity },
        { unknown: true },
      ];
      for (const [index, invalid] of invalidFields.entries()) {
        await assertRejected(
          { ...newDigest, ...invalid },
          `Invalid fields case ${index}`
        );
      }

      // Check addDigest rejects when the schedule object is malformed
      const { WEEKLY, DAILY, ON_DEMAND } = DIGEST_SCHEDULE_TYPE;
      const invalidSchedules = [
        [],
        "weekly",
        {},
        { type: "interval", hours: 4 },
        { type: WEEKLY, hour: 9, minute: 30 },
        { type: WEEKLY, weekday: 7, hour: 9, minute: 30 },
        { type: WEEKLY, weekday: "1", hour: 9, minute: 30 },
        { type: DAILY, hour: 24, minute: 0 },
        { type: DAILY, hour: 9, minute: 60 },
        { type: DAILY, hour: 9.5, minute: 0 },
        { type: DAILY, hour: 9 },
        { type: DAILY, weekday: 1, hour: 9, minute: 0 },
        { type: ON_DEMAND, hour: 9, minute: 0 },
      ];
      for (const [index, schedule] of invalidSchedules.entries()) {
        await assertRejected(
          { ...newDigest, schedule },
          `Invalid schedule case ${index}`
        );
      }

      // Check the rejcted adds didn't change the saved file
      store = await stores.restart();
      Assert.deepEqual(
        await store.getDigests(),
        [existing],
        "Rejected input does not change persisted digests"
      );
    });

    it("should update the existing digest when its id is already stored", async () => {
      const digest = makeDigest();
      await store.addDigest(digest);

      // Add a digest with the original's ID
      const updated = await store.addDigest({
        id: digest.id,
        title: "Tourist news in Porto",
        updated_at: 3000,
      });
      const expected = {
        ...digest,
        title: "Tourist news in Porto",
        updated_at: 3000,
      };
      Assert.deepEqual(
        updated,
        expected,
        "addDigest with an existing id updates that digest"
      );
      Assert.deepEqual(
        await store.getDigests(),
        [expected],
        "addDigest with an existing id does not add a digest"
      );
    });

    it("should remove duplicate domains on add and update, keeping the first of each in order", async () => {
      const added = await store.addDigest(
        makeDigest({
          domains: [
            "visitlisboa.com",
            "timeout.com",
            "visitlisboa.com",
            "publico.pt",
            "timeout.com",
          ],
        })
      );
      Assert.deepEqual(
        added.domains,
        ["visitlisboa.com", "timeout.com", "publico.pt"],
        "addDigest removes duplicate domains"
      );

      const updated = await store.updateDigest(added.id, {
        domains: ["publico.pt", "publico.pt", "visitporto.travel"],
      });
      Assert.deepEqual(
        updated.domains,
        ["publico.pt", "visitporto.travel"],
        "updateDigest removes duplicate domains"
      );

      store = await stores.restart();
      Assert.deepEqual(
        (await store.getDigests())[0].domains,
        ["publico.pt", "visitporto.travel"],
        "The deduplicated domains are saved"
      );
    });
  });

  describe("updateDigest", () => {
    it("should update a digest", async () => {
      // Create a starter digest
      const digest = makeDigest();
      await store.addDigest(digest);

      // Update 3 attributes
      const before = Date.now();
      const updated = await store.updateDigest(digest.id, {
        unread: false,
        last_run_time: 2000,
        schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 7, minute: 15 },
      });
      const after = Date.now();

      // Check the updated_at timestamp updates
      Assert.greaterOrEqual(
        updated.updated_at,
        before,
        "updated_at is greater than or equal to the time before the digest was updated"
      );
      Assert.lessOrEqual(
        updated.updated_at,
        after,
        "updated_at is is less than or equal to the time after the digest was updated"
      );

      // Check each of the 3 fields updates as expected
      const expected = {
        ...digest,
        unread: false,
        last_run_time: 2000,
        last_read_time: updated.updated_at,
        schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 7, minute: 15 },
        updated_at: updated.updated_at,
      };
      Assert.deepEqual(
        updated,
        expected,
        "Updated fields change, omitted fields are kept, and the schedule is replaced"
      );

      // Check getDigests returns the updated one
      Assert.deepEqual(
        await store.getDigests(),
        [expected],
        "getDigests returns the updated digest"
      );

      // Checks updateDigest allows updated_at to change explictly
      expected.updated_at = 3000;
      Assert.deepEqual(
        await store.updateDigest(digest.id, { updated_at: 3000 }),
        expected,
        "An explicit updated_at is kept"
      );

      // Checks new domains replace the existing list rather than merging into it
      expected.domains = ["publico.pt"];
      Assert.deepEqual(
        await store.updateDigest(digest.id, {
          domains: ["publico.pt"],
          updated_at: 3000,
        }),
        expected,
        "New domains replace the existing domains"
      );

      // Checks new AI tab slugs replace the existing list rather than merging into it
      expected.ai_tab_slug = [{ slug: "lisbon-news", ran_at: 2000 }];
      Assert.deepEqual(
        await store.updateDigest(digest.id, {
          ai_tab_slug: [{ slug: "lisbon-news", ran_at: 2000 }],
          updated_at: 3000,
        }),
        expected,
        "New AI tab slugs are stored"
      );
      expected.ai_tab_slug = [
        { slug: "lisbon-news", ran_at: 2000 },
        { slug: "lisbon-news-2", ran_at: 4000 },
      ];
      Assert.deepEqual(
        await store.updateDigest(digest.id, {
          ai_tab_slug: expected.ai_tab_slug,
          updated_at: 3000,
        }),
        expected,
        "New AI tab slugs replace the existing AI tab slugs"
      );

      // Flush and check the updated digest persists
      store = await stores.restart();
      Assert.deepEqual(
        await store.getDigests(),
        [expected],
        "Updates persist after reopening"
      );

      Assert.strictEqual(
        await store.updateDigest("absent", { unread: true }),
        null,
        "Updating an absent digest returns null"
      );
      Assert.deepEqual(
        await store.getDigests(),
        [expected],
        "Updating an absent digest does not add one"
      );
    });

    it("should set last_read_time only when unread changes from true to false, unless one is given", async () => {
      const digest = makeDigest({ unread: true, last_read_time: null });
      await store.addDigest(digest);

      // Check unread changing from true to false sets last_read_time to updated_at
      const before = Date.now();
      const read = await store.updateDigest(digest.id, { unread: false });
      const after = Date.now();
      Assert.greaterOrEqual(
        read.last_read_time,
        before,
        "last_read_time is greater than or equal to the time before the digest was read"
      );
      Assert.lessOrEqual(
        read.last_read_time,
        after,
        "last_read_time is less than or equal to the time after the digest was read"
      );
      Assert.equal(
        read.last_read_time,
        read.updated_at,
        "last_read_time matches updated_at"
      );

      // Check updates that don't change unread from true to false keep last_read_time
      for (const updates of [
        { unread: false },
        { unread: true },
        { unread: true },
        { title: "Tourist news in Porto" },
      ]) {
        Assert.equal(
          (await store.updateDigest(digest.id, updates)).last_read_time,
          read.last_read_time,
          `last_read_time is unchanged by ${JSON.stringify(updates)}`
        );
      }

      // Check an explicit last_read_time is kept, whether or not unread changes
      Assert.equal(
        (
          await store.updateDigest(digest.id, {
            unread: false,
            last_read_time: 1500,
          })
        ).last_read_time,
        1500,
        "An explicit last_read_time is kept when unread changes from true to false"
      );
      Assert.strictEqual(
        (await store.updateDigest(digest.id, { last_read_time: null }))
          .last_read_time,
        null,
        "last_read_time can be explicitly reset to null"
      );

      // Check addDigest with an existing id also sets last_read_time
      await store.updateDigest(digest.id, { unread: true });
      const readAgain = await store.addDigest({
        id: digest.id,
        unread: false,
      });
      Assert.equal(
        readAgain.last_read_time,
        readAgain.updated_at,
        "addDigest with an existing id sets last_read_time when unread changes from true to false"
      );
    });

    it("should not be affected by in-place edits to the updates or returned digest", async () => {
      // Create a digest
      const digest = makeDigest();
      await store.addDigest(digest);

      // Update it through the proper API
      const updates = {
        schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 7, minute: 15 },
        updated_at: 3000,
      };
      const returned = await store.updateDigest(digest.id, updates);
      const expected = structuredClone(returned);

      // Make in-place updates and check the store doesn't save them
      // Updates need to go through the proper API
      updates.schedule.hour = 23;
      returned.title = "Changed outside the store";
      returned.schedule.minute = 59;
      Assert.deepEqual(
        await store.getDigests(),
        [expected],
        "Changing the updates or the returned digest does not change stored digests"
      );
    });

    it("should validate updates before storing anything", async () => {
      const existing = makeDigest();
      await store.addDigest(existing);

      const invalidUpdates = [
        null,
        undefined,
        [],
        "updates",
        { id: "9c858901-8a57-4791-81fe-4c455b099bc9" },
        { id: existing.id },
        { status: "paused" },
        { unread: undefined },
        { ai_tab_slug: null },
        { ai_tab_slug: "lisbon-news" },
        { ai_tab_slug: [{ slug: "", ran_at: 1000 }] },
        { best_suggestion: 1 },
        { domains: ["   "] },
        { title: "   " },
        { last_read_time: 1.5 },
        { next_run_time: -1 },
        { enabled_at: 1.5 },
        { updated_at: null },
        { schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 7 } },
        { unknown: true },
        { unread: true, unknown: true },
      ];
      for (const [index, updates] of invalidUpdates.entries()) {
        await Assert.rejects(
          store.updateDigest(existing.id, updates),
          /TypeError/,
          `Invalid updates case ${index}`
        );
        Assert.deepEqual(
          await store.getDigests(),
          [existing],
          `Rejected updates do not change stored digests: case ${index}`
        );
      }

      // Check all the invalid updates above didn't change the store state
      store = await stores.restart();
      Assert.deepEqual(
        await store.getDigests(),
        [existing],
        "Rejected updates do not change persisted digests"
      );
    });
  });

  describe("deleteDigest", () => {
    it("should remove the digest from the store", async () => {
      const ids = [
        "3b241101-e2bb-4255-8caf-4136c566a962",
        "9c858901-8a57-4791-81fe-4c455b099bc9",
        "a7c9e0a4-7f0a-4a40-9d8b-1c2a3e4f5a6b",
      ];
      const digests = ids.map(id => makeDigest({ id }));
      for (const digest of digests) {
        await store.addDigest(digest);
      }
      store = await stores.restart();

      Assert.strictEqual(
        await store.deleteDigest(ids[0]),
        true,
        "Deleting an existing digest returns true"
      );
      Assert.strictEqual(
        await store.deleteDigest(ids[0]),
        false,
        "Deleting an absent digest returns false"
      );
      Assert.deepEqual(
        await store.getDigests(),
        digests.slice(1),
        "Deleting one digest leaves the others unchanged"
      );

      store = await stores.restart();
      Assert.deepEqual(
        await store.getDigests(),
        digests.slice(1),
        "Deletion persists after reopening"
      );
    });
  });

  describe("getDigests", () => {
    it("should filter by a set of digest ids", async () => {
      const digests = ["first", "second", "third"].map(id =>
        makeDigest({ id })
      );
      for (const digest of digests) {
        await store.addDigest(digest);
      }
      const [first, second, third] = digests;

      Assert.deepEqual(
        await store.getDigests({ digestIds: new Set(["third", "first"]) }),
        [first, third],
        "digestIds returns the matching digests in stored order"
      );
      Assert.deepEqual(
        await store.getDigests({
          digestIds: new Set(["second", "absent"]),
        }),
        [second],
        "Absent ids in digestIds are ignored"
      );
      Assert.deepEqual(
        await store.getDigests({ digestIds: new Set(["absent"]) }),
        [],
        "digestIds with no matching digests returns nothing"
      );
      Assert.deepEqual(
        await store.getDigests({ digestIds: new Set() }),
        [first, second, third],
        "An empty digestIds returns all digests"
      );
      Assert.deepEqual(
        await store.getDigests({}),
        [first, second, third],
        "Omitting digestIds returns all digests"
      );
    });

    it("should return all digests for an empty attributeFilters and keep the digestIds filter", async () => {
      const digests = ["first", "second"].map(id => makeDigest({ id }));
      for (const digest of digests) {
        await store.addDigest(digest);
      }

      Assert.deepEqual(
        await store.getDigests({ attributeFilters: [] }),
        digests,
        "No attribute filters returns all digests"
      );
      Assert.deepEqual(
        await store.getDigests({
          digestIds: new Set(["second"]),
          attributeFilters: [],
        }),
        [digests[1]],
        "No attribute filters leaves the digestIds filter in place"
      );
    });

    it("should filter with the EQUAL_TO and IN comparators", async () => {
      const enabledUnreadWeekly = makeDigest({
        id: "enabled-unread-weekly",
        status: DIGEST_STATUS.ENABLED,
        unread: true,
        memory_id: "mem.shared",
        last_run_time: 2000,
        next_run_time: 3000,
      });
      const enabledReadDaily = makeDigest({
        id: "enabled-read-daily",
        status: DIGEST_STATUS.ENABLED,
        unread: false,
        memory_id: "mem.daily-only",
        schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 8, minute: 0 },
        last_run_time: 1000,
        last_read_time: 1500,
        next_run_time: 4000,
        enabled_at: 800,
      });
      const suggestedNeverRun = makeDigest({
        id: "suggested-never-run",
        status: DIGEST_STATUS.SUGGESTED,
        unread: false,
        memory_id: "mem.suggested-only",
        schedule: null,
        last_run_time: null,
        next_run_time: null,
        enabled_at: null,
      });
      const disabledUnscheduled = makeDigest({
        id: "disabled-unscheduled",
        status: DIGEST_STATUS.DISABLED,
        unread: false,
        memory_id: "mem.shared",
        schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
        last_run_time: 2000,
        next_run_time: null,
        enabled_at: null,
      });
      for (const digest of [
        enabledUnreadWeekly,
        enabledReadDaily,
        suggestedNeverRun,
        disabledUnscheduled,
      ]) {
        await store.addDigest(digest);
      }

      const { EQUAL_TO, IN } = MEMORY_FILTER_COMPARATOR;
      const { DAILY, WEEKLY, ON_DEMAND } = DIGEST_SCHEDULE_TYPE;
      const cases = [
        [
          {
            field: "status",
            comparator: EQUAL_TO,
            value: DIGEST_STATUS.ENABLED,
          },
          [enabledUnreadWeekly, enabledReadDaily],
        ],
        [
          {
            field: "status",
            comparator: IN,
            value: [DIGEST_STATUS.SUGGESTED, DIGEST_STATUS.DISABLED],
          },
          [suggestedNeverRun, disabledUnscheduled],
        ],
        [
          { field: "unread", comparator: EQUAL_TO, value: false },
          [enabledReadDaily, suggestedNeverRun, disabledUnscheduled],
        ],
        [
          { field: "memory_id", comparator: EQUAL_TO, value: "mem.shared" },
          [enabledUnreadWeekly, disabledUnscheduled],
        ],
        [
          {
            field: "memory_id",
            comparator: IN,
            value: ["mem.suggested-only", "mem.absent"],
          },
          [suggestedNeverRun],
        ],
        [
          { field: "next_run_time", comparator: EQUAL_TO, value: null },
          [suggestedNeverRun, disabledUnscheduled],
        ],
        [
          { field: "last_run_time", comparator: EQUAL_TO, value: 2000 },
          [enabledUnreadWeekly, disabledUnscheduled],
        ],
        [
          { field: "last_read_time", comparator: EQUAL_TO, value: null },
          [enabledUnreadWeekly, suggestedNeverRun, disabledUnscheduled],
        ],
        [
          { field: "enabled_at", comparator: EQUAL_TO, value: null },
          [suggestedNeverRun, disabledUnscheduled],
        ],
        [
          { field: "enabled_at", comparator: EQUAL_TO, value: 800 },
          [enabledReadDaily],
        ],
        [
          { field: "schedule.type", comparator: EQUAL_TO, value: ON_DEMAND },
          [disabledUnscheduled],
        ],
        [
          { field: "schedule.type", comparator: EQUAL_TO, value: null },
          [suggestedNeverRun],
        ],
        [
          { field: "schedule.type", comparator: IN, value: [ON_DEMAND, null] },
          [suggestedNeverRun, disabledUnscheduled],
        ],
        [
          { field: "schedule.type", comparator: IN, value: [DAILY, WEEKLY] },
          [enabledUnreadWeekly, enabledReadDaily],
        ],
        [
          { field: "schedule.type", comparator: EQUAL_TO, value: WEEKLY },
          [enabledUnreadWeekly],
        ],
        [
          { field: "schedule.type", comparator: EQUAL_TO, value: DAILY },
          [enabledReadDaily],
        ],
        [{ field: "memory_id", comparator: EQUAL_TO, value: "mem.absent" }, []],
        [{ field: "status", comparator: IN, value: [] }, []],
      ];
      for (const [filter, expected] of cases) {
        Assert.deepEqual(
          (await store.getDigests({ attributeFilters: [filter] })).map(
            digest => digest.id
          ),
          expected.map(digest => digest.id),
          `${filter.field} ${filter.comparator} ${JSON.stringify(filter.value)}`
        );
      }
    });

    it("should filter with the ordering comparators", async () => {
      const suggestedUnscheduled = makeDigest({
        id: "suggested-unscheduled",
        status: DIGEST_STATUS.SUGGESTED,
        unread: false,
        last_run_time: null,
        next_run_time: null,
        enabled_at: null,
        created_at: 100,
        updated_at: 100,
      });
      const ranAt2000DueAt3000 = makeDigest({
        id: "ran-at-2000-due-at-3000",
        last_run_time: 2000,
        next_run_time: 3000,
        created_at: 200,
        updated_at: 2000,
      });
      const ranAt4000DueAt5000 = makeDigest({
        id: "ran-at-4000-due-at-5000",
        last_run_time: 4000,
        last_read_time: 4500,
        next_run_time: 5000,
        enabled_at: 3500,
        created_at: 300,
        updated_at: 4000,
      });
      for (const digest of [
        suggestedUnscheduled,
        ranAt2000DueAt3000,
        ranAt4000DueAt5000,
      ]) {
        await store.addDigest(digest);
      }

      const {
        GREATER_THAN,
        LESS_THAN,
        GREATER_THAN_OR_EQUAL_TO,
        LESS_THAN_OR_EQUAL_TO,
      } = MEMORY_FILTER_COMPARATOR;
      const cases = [
        [
          {
            field: "next_run_time",
            comparator: LESS_THAN_OR_EQUAL_TO,
            value: 3000,
          },
          [ranAt2000DueAt3000],
        ],
        [{ field: "next_run_time", comparator: LESS_THAN, value: 3000 }, []],
        [
          {
            field: "next_run_time",
            comparator: GREATER_THAN_OR_EQUAL_TO,
            value: 3000,
          },
          [ranAt2000DueAt3000, ranAt4000DueAt5000],
        ],
        [
          { field: "next_run_time", comparator: GREATER_THAN, value: 3000 },
          [ranAt4000DueAt5000],
        ],
        [
          { field: "last_run_time", comparator: LESS_THAN, value: 10000 },
          [ranAt2000DueAt3000, ranAt4000DueAt5000],
        ],
        [
          {
            field: "last_run_time",
            comparator: GREATER_THAN_OR_EQUAL_TO,
            value: 0,
          },
          [ranAt2000DueAt3000, ranAt4000DueAt5000],
        ],
        [
          { field: "last_read_time", comparator: GREATER_THAN, value: 0 },
          [ranAt4000DueAt5000],
        ],
        [
          { field: "enabled_at", comparator: GREATER_THAN, value: 1000 },
          [ranAt4000DueAt5000],
        ],
        [
          { field: "enabled_at", comparator: LESS_THAN, value: 10000 },
          [ranAt2000DueAt3000, ranAt4000DueAt5000],
        ],
        [
          { field: "created_at", comparator: GREATER_THAN, value: 150 },
          [ranAt2000DueAt3000, ranAt4000DueAt5000],
        ],
        [
          {
            field: "updated_at",
            comparator: LESS_THAN_OR_EQUAL_TO,
            value: 2000,
          },
          [suggestedUnscheduled, ranAt2000DueAt3000],
        ],
      ];
      for (const [filter, expected] of cases) {
        Assert.deepEqual(
          (await store.getDigests({ attributeFilters: [filter] })).map(
            digest => digest.id
          ),
          expected.map(digest => digest.id),
          `${filter.field} ${filter.comparator} ${filter.value}`
        );
      }
    });

    it("should reject invalid filters", async () => {
      await store.addDigest(makeDigest());

      const { EQUAL_TO, IN, LESS_THAN_OR_EQUAL_TO, LIKE, INCLUDES, SOME, ALL } =
        MEMORY_FILTER_COMPARATOR;
      const invalidOptions = [
        ["digestIds is an array", { digestIds: ["id"] }],
        ["digestIds is null", { digestIds: null }],
        ["attributeFilters is an object", { attributeFilters: {} }],
        ["attributeFilters is null", { attributeFilters: null }],
        ["filter is null", { attributeFilters: [null] }],
        ["filter is a string", { attributeFilters: ["status"] }],
        [
          "semantic comparator LIKE",
          {
            attributeFilters: [
              { field: "title", comparator: LIKE, value: "Tourist news" },
            ],
          },
        ],
        [
          "made-up comparator",
          {
            attributeFilters: [
              {
                field: "status",
                comparator: "NOT_A_COMPARATOR",
                value: "enabled",
              },
            ],
          },
        ],
        [
          "missing comparator",
          { attributeFilters: [{ field: "status", value: "enabled" }] },
        ],
        [
          "list comparator INCLUDES",
          {
            attributeFilters: [
              { field: "status", comparator: INCLUDES, value: "enabled" },
            ],
          },
        ],
        [
          "list comparator SOME",
          {
            attributeFilters: [
              { field: "status", comparator: SOME, value: ["enabled"] },
            ],
          },
        ],
        [
          "list comparator ALL",
          {
            attributeFilters: [
              { field: "status", comparator: ALL, value: ["enabled"] },
            ],
          },
        ],
        [
          "EQUAL_TO on an unsupported field",
          {
            attributeFilters: [
              {
                field: "title",
                comparator: EQUAL_TO,
                value: "Tourist news in Lisbon",
              },
            ],
          },
        ],
        [
          "EQUAL_TO on ai_tab_slug",
          {
            attributeFilters: [
              { field: "ai_tab_slug", comparator: EQUAL_TO, value: null },
            ],
          },
        ],
        [
          "IN on ai_tab_slug",
          {
            attributeFilters: [
              { field: "ai_tab_slug", comparator: IN, value: ["lisbon-news"] },
            ],
          },
        ],
        [
          "EQUAL_TO on a nested field other than schedule.type",
          {
            attributeFilters: [
              { field: "schedule.hour", comparator: EQUAL_TO, value: 9 },
            ],
          },
        ],
        [
          "EQUAL_TO on a missing field",
          {
            attributeFilters: [{ comparator: EQUAL_TO, value: "enabled" }],
          },
        ],
        [
          "aggregate field",
          {
            attributeFilters: [
              {
                field: "recent_accessed_counts.[0-2]",
                comparator: EQUAL_TO,
                value: 1,
              },
            ],
          },
        ],
        [
          "IN on a time field",
          {
            attributeFilters: [
              { field: "next_run_time", comparator: IN, value: [1000] },
            ],
          },
        ],
        [
          "ordering comparator on a non-time field",
          {
            attributeFilters: [
              {
                field: "status",
                comparator: LESS_THAN_OR_EQUAL_TO,
                value: 1000,
              },
            ],
          },
        ],
        [
          "EQUAL_TO with an object value",
          {
            attributeFilters: [
              { field: "status", comparator: EQUAL_TO, value: { status: 1 } },
            ],
          },
        ],
        [
          "EQUAL_TO with an array value",
          {
            attributeFilters: [
              { field: "status", comparator: EQUAL_TO, value: ["enabled"] },
            ],
          },
        ],
        [
          "EQUAL_TO with a missing value",
          { attributeFilters: [{ field: "status", comparator: EQUAL_TO }] },
        ],
        [
          "IN with a non-array value",
          {
            attributeFilters: [
              { field: "status", comparator: IN, value: "enabled" },
            ],
          },
        ],
        [
          "ordering comparator with a string value",
          {
            attributeFilters: [
              {
                field: "next_run_time",
                comparator: LESS_THAN_OR_EQUAL_TO,
                value: "1000",
              },
            ],
          },
        ],
        [
          "ordering comparator with a null value",
          {
            attributeFilters: [
              {
                field: "next_run_time",
                comparator: LESS_THAN_OR_EQUAL_TO,
                value: null,
              },
            ],
          },
        ],
        [
          "ordering comparator with NaN",
          {
            attributeFilters: [
              {
                field: "next_run_time",
                comparator: LESS_THAN_OR_EQUAL_TO,
                value: NaN,
              },
            ],
          },
        ],
        [
          "one invalid filter among valid ones",
          {
            attributeFilters: [
              { field: "status", comparator: EQUAL_TO, value: "enabled" },
              {
                field: "title",
                comparator: EQUAL_TO,
                value: "Tourist news in Lisbon",
              },
            ],
          },
        ],
      ];
      for (const [name, options] of invalidOptions) {
        await Assert.rejects(
          store.getDigests(options),
          /TypeError/,
          `Reject ${name}`
        );
      }
    });

    it("should apply multiple attribute filters in the same call", async () => {
      const now = 2000;
      const dueEnabledWeekly = makeDigest({
        id: "due-enabled-weekly",
        status: DIGEST_STATUS.ENABLED,
        unread: false,
        memory_id: "mem.lisbon",
        last_run_time: 500,
        next_run_time: 1000,
      });
      const upcomingEnabledDailyUnread = makeDigest({
        id: "upcoming-enabled-daily-unread",
        status: DIGEST_STATUS.ENABLED,
        unread: true,
        memory_id: "mem.lisbon",
        schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 8, minute: 0 },
        last_run_time: 1500,
        next_run_time: 5000,
      });
      const suggestedForLisbon = makeDigest({
        id: "suggested-for-lisbon",
        status: DIGEST_STATUS.SUGGESTED,
        unread: false,
        memory_id: "mem.lisbon",
        schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
        last_run_time: null,
        next_run_time: null,
      });
      const disabledPorto = makeDigest({
        id: "disabled-porto",
        status: DIGEST_STATUS.DISABLED,
        unread: false,
        memory_id: "mem.porto",
        schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
        last_run_time: 800,
        next_run_time: null,
      });
      for (const digest of [
        dueEnabledWeekly,
        upcomingEnabledDailyUnread,
        suggestedForLisbon,
        disabledPorto,
      ]) {
        await store.addDigest(digest);
      }

      const { EQUAL_TO, GREATER_THAN, LESS_THAN, LESS_THAN_OR_EQUAL_TO } =
        MEMORY_FILTER_COMPARATOR;
      const enabled = {
        field: "status",
        comparator: EQUAL_TO,
        value: DIGEST_STATUS.ENABLED,
      };
      const cases = [
        [
          "Due to run",
          {
            attributeFilters: [
              enabled,
              {
                field: "next_run_time",
                comparator: LESS_THAN_OR_EQUAL_TO,
                value: now,
              },
            ],
          },
          [dueEnabledWeekly],
        ],
        [
          "Enabled digests for a memory",
          {
            attributeFilters: [
              enabled,
              { field: "memory_id", comparator: EQUAL_TO, value: "mem.lisbon" },
            ],
          },
          [dueEnabledWeekly, upcomingEnabledDailyUnread],
        ],
        [
          "Unread enabled digests",
          {
            attributeFilters: [
              enabled,
              { field: "unread", comparator: EQUAL_TO, value: true },
            ],
          },
          [upcomingEnabledDailyUnread],
        ],
        [
          "Next run between two times",
          {
            attributeFilters: [
              { field: "next_run_time", comparator: GREATER_THAN, value: 1000 },
              { field: "next_run_time", comparator: LESS_THAN, value: 6000 },
            ],
          },
          [upcomingEnabledDailyUnread],
        ],
        [
          "digestIds and a filter",
          {
            digestIds: new Set(["due-enabled-weekly", "suggested-for-lisbon"]),
            attributeFilters: [enabled],
          },
          [dueEnabledWeekly],
        ],
        [
          "Contradictory filters",
          {
            attributeFilters: [
              enabled,
              {
                field: "status",
                comparator: EQUAL_TO,
                value: DIGEST_STATUS.DISABLED,
              },
            ],
          },
          [],
        ],
      ];
      for (const [name, options, expected] of cases) {
        Assert.deepEqual(
          (await store.getDigests(options)).map(digest => digest.id),
          expected.map(digest => digest.id),
          name
        );
      }
    });

    it("should return copies rather than the stored digests", async () => {
      const digest = makeDigest();
      await store.addDigest(digest);

      const digests = await store.getDigests();
      digests[0].title = "Changed outside the store";
      digests[0].schedule.hour = 23;
      digests[0].domains.push("changed.example");
      digests[0].ai_tab_slug.push({ slug: "changed", ran_at: 1 });
      digests.length = 0;
      Assert.deepEqual(
        await store.getDigests(),
        [digest],
        "Changing getDigests results, nested objects, or the array does not change stored digests"
      );
    });
  });

  describe("when loading invalid files", () => {
    it("should drop digests of the wrong data type", async () => {
      await assertLoadDropsInvalidDigests(
        [null, "digest", 42, true, []],
        "Non-object digests"
      );
    });

    it("should drop digests missing required fields", async () => {
      const fields = Object.keys(makeDigest()).filter(
        field => !["length", "best_suggestion", "enabled_at"].includes(field)
      );
      const invalidDigests = fields.map(field => {
        const digest = makeDigest({ id: `missing-${field}` });
        delete digest[field];
        return digest;
      });
      await assertLoadDropsInvalidDigests(
        invalidDigests,
        "Digests missing a field"
      );
    });

    it("should drop digests with invalid field values", async () => {
      const invalidFields = [
        { id: "" },
        { status: "paused" },
        { unread: "true" },
        { memory_id: "   " },
        { ai_tab_slug: [{ slug: "lisbon-news" }] },
        { title: 42 },
        { description: null },
        { domains: [42] },
        { length: "long" },
        { last_run_time: -1 },
        { last_read_time: "1000" },
        { next_run_time: "1000" },
        { enabled_at: "1000" },
        { created_at: 1.5 },
        { updated_at: null },
      ];
      const invalidDigests = invalidFields.map(invalid => {
        const [field] = Object.keys(invalid);
        return makeDigest({ id: `invalid-${field}`, ...invalid });
      });
      await assertLoadDropsInvalidDigests(
        invalidDigests,
        "Digests with an invalid field"
      );
    });

    it("should drop digests with invalid schedules", async () => {
      const { WEEKLY, DAILY, ON_DEMAND } = DIGEST_SCHEDULE_TYPE;
      const invalidSchedules = [
        "weekly",
        { type: "interval", hours: 4 },
        { type: WEEKLY, hour: 9, minute: 30 },
        { type: WEEKLY, weekday: 7, hour: 9, minute: 30 },
        { type: DAILY, hour: 9 },
        { type: DAILY, hour: 24, minute: 0 },
        { type: DAILY, weekday: 1, hour: 9, minute: 0 },
        { type: ON_DEMAND, hour: 9, minute: 0 },
      ];
      const invalidDigests = invalidSchedules.map(schedule =>
        makeDigest({
          id: `invalid-schedule-${JSON.stringify(schedule)}`,
          schedule,
        })
      );
      await assertLoadDropsInvalidDigests(
        invalidDigests,
        "Digests with an invalid schedule"
      );
    });

    it("should keep digests but drop their unknown fields", async () => {
      const expected = makeDigest();
      await IOUtils.writeJSON(
        path,
        {
          version: 1,
          digests: [{ ...expected, unknown: true, nested: { value: 1 } }],
        },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        [expected],
        "Loading keeps the digest and removes unknown fields"
      );

      await store.requestSave();
      store = await stores.restart();
      Assert.deepEqual(
        await IOUtils.readJSON(path, { decompress: true }),
        { version: 1, digests: [expected] },
        "The next save writes the digest without unknown fields"
      );
    });

    it("should keep only the first digest with an id", async () => {
      const first = makeDigest({ id: "duplicate", title: "First" });
      const other = makeDigest({ id: "other" });
      const duplicate = makeDigest({ id: "duplicate", title: "Duplicate" });
      await IOUtils.writeJSON(
        path,
        { version: 1, digests: [first, other, duplicate] },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        [first, other],
        "Loading keeps the first digest with an id and drops later duplicates"
      );

      Assert.strictEqual(
        await store.deleteDigest("duplicate"),
        true,
        "Deleting the duplicated id returns true"
      );
      Assert.deepEqual(
        await store.getDigests(),
        [other],
        "Deleting the duplicated id leaves no copy behind"
      );
      store = await stores.restart();
      Assert.deepEqual(
        await store.getDigests(),
        [other],
        "No copy of the duplicated id comes back after reopening"
      );
    });

    it("should not let an invalid digest block a valid one with the same id", async () => {
      const invalid = makeDigest({ id: "duplicate", status: "paused" });
      const valid = makeDigest({ id: "duplicate" });
      await IOUtils.writeJSON(
        path,
        { version: 1, digests: [invalid, valid] },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        [valid],
        "An invalid digest does not count as the first digest with its id"
      );
    });

    it("should keep only the valid, unique digests from a mix", async () => {
      const valid = makeDigest();
      await IOUtils.writeJSON(
        path,
        {
          version: 1,
          digests: [
            valid,
            null,
            makeDigest({ id: "invalid", status: "paused" }),
            makeDigest({ title: "Duplicate" }),
          ],
        },
        { compress: true }
      );
      Assert.deepEqual(
        await store.getDigests(),
        [valid],
        "Loading a mix of invalid and duplicate digests keeps only the valid digest"
      );
    });

    it("should load unsupported store shapes as an empty store", async () => {
      const cases = [
        {
          name: "Unsupported version",
          contents: { version: 2, digests: [makeDigest()] },
        },
        {
          name: "Digests are an object instead of an array",
          contents: { version: 1, digests: {} },
        },
        { name: "Missing digests", contents: { version: 1 } },
        { name: "Top-level array", contents: [makeDigest()] },
        { name: "Top-level string", contents: "not an object" },
      ];
      for (const { name, contents } of cases) {
        store = await stores.reset();
        await IOUtils.writeJSON(path, contents, { compress: true });
        Assert.deepEqual(
          await store.getDigests(),
          [],
          `${name} loads as an empty store`
        );
      }
    });

    it("should load a corrupted file as an empty store", async () => {
      const memoriesDir = PathUtils.parent(path);
      const removeCorruptBackups = async () => {
        for (const child of await IOUtils.getChildren(memoriesDir)) {
          if (
            PathUtils.filename(child).startsWith(
              `${PathUtils.filename(path)}.corrupt`
            )
          ) {
            await IOUtils.remove(child);
          }
        }
      };
      try {
        await IOUtils.writeUTF8(path, "not lz4 compressed json");
        Assert.deepEqual(
          await store.getDigests(),
          [],
          "An unreadable file loads as an empty store"
        );
      } finally {
        await stores.reset();
        await removeCorruptBackups();
      }
    });
  });
});

/**
 * Builds a valid digest using defaults with optional overrides.
 *
 * @param {object} overrides - Optional digest attribute overrides
 * @returns {object} Digest with every field set
 */
function makeDigest(overrides = {}) {
  return {
    id: "3b241101-e2bb-4255-8caf-4136c566a962",
    status: DIGEST_STATUS.ENABLED,
    unread: true,
    memory_id: "mem.0000abcd",
    ai_tab_slug: [],
    title: "Tourist news in Lisbon",
    description: "Give me general tourism news from Lisbon.",
    domains: ["visitlisboa.com", "timeout.com"],
    schedule: {
      type: DIGEST_SCHEDULE_TYPE.WEEKLY,
      weekday: 1,
      hour: 9,
      minute: 30,
    },
    length: DIGEST_LENGTH.STANDARD,
    best_suggestion: false,
    last_run_time: null,
    last_read_time: null,
    next_run_time: 1000,
    enabled_at: 500,
    created_at: 500,
    updated_at: 500,
    ...overrides,
  };
}

/**
 * Writes the given invalid digests between two valid digests, then checks that
 * loading keeps only the valid digests, unchanged.
 *
 * @param {Array} invalidDigests
 * @param {string} message
 */
async function assertLoadDropsInvalidDigests(invalidDigests, message) {
  // Create 2 valid digests to sandwich the invalid ones between
  const first = makeDigest({ id: "valid-first" });
  const last = makeDigest({
    id: "valid-last",
    schedule: { type: DIGEST_SCHEDULE_TYPE.DAILY, hour: 7, minute: 0 },
  });

  // Write the valid and invalid ones
  await IOUtils.writeJSON(
    path,
    { version: 1, digests: [first, ...invalidDigests, last] },
    { compress: true }
  );

  // Load the store and check only the valid ones exist
  const loaded = await stores.store.getDigests();
  Assert.deepEqual(
    loaded.map(digest => digest.id),
    [first.id, last.id],
    `${message}: only the valid digests load`
  );
  Assert.deepEqual(
    loaded,
    [first, last],
    `${message}: the valid digests load unchanged`
  );
}
