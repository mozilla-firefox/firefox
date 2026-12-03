/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { TelemetryQueue } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/TelemetryQueue.sys.mjs"
);
const { TelemetryPromptEngine } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/TelemetryUtils.sys.mjs"
);

const PREF_BRANCH = "browser.smartwindow.llmTelemetry.";
const COOLDOWN_UNTIL_PREF = PREF_BRANCH + "rateLimitCooldownUntil";

function make429Error() {
  const error = new Error("429 status code");
  error.status = 429;
  return error;
}

function makeJob(telemetry_name) {
  return {
    messages: [],
    judge: {},
    gleanMetadata: {
      telemetry_name,
      chat_id: "c1",
      turn_number: 0,
      model: "inference",
      triggers: [],
    },
  };
}

/**
 * Runs a task against a fresh queue whose judge engine is stubbed.
 *
 * @param {object} prefs - Queue prefs to set, keyed without the branch prefix
 * @param {Function} taskFn - Called with (queue, run), where run is the judge stub
 */
async function withQueue(prefs, taskFn) {
  await SpecialPowers.pushPrefEnv({
    set: Object.entries({
      requestGapMs: 0,
      rateLimitBackoffMs: 10,
      ...prefs,
    }).map(([name, value]) => [PREF_BRANCH + name, value]),
  });
  Services.prefs.clearUserPref(COOLDOWN_UNTIL_PREF);
  Services.fog.testResetFOG();
  const sb = sinon.createSandbox();
  const run = sb.stub().resolves({ wasSuccessful: "yes" });
  sb.stub(TelemetryPromptEngine, "build").resolves({ run });
  const queue = TelemetryQueue.get();
  try {
    await taskFn(queue, run);
  } finally {
    queue.destroy();
    sb.restore();
    Services.prefs.clearUserPref(COOLDOWN_UNTIL_PREF);
    await SpecialPowers.popPrefEnv();
  }
}

add_task(async function test_enqueue_nothing_resolves_empty() {
  await withQueue({}, async (queue, run) => {
    const { unqueued, sent } = queue.enqueue([]);
    Assert.deepEqual(unqueued, [], "Nothing is left unqueued");
    Assert.deepEqual(await sent, [], "An empty batch sends nothing");
    Assert.ok(run.notCalled, "Nothing is sent");
  });
});

add_task(async function test_queue_sends_in_order_and_records_results() {
  await withQueue({}, async queue => {
    const { unqueued, sent } = queue.enqueue(["a", "b", "c"].map(makeJob));

    Assert.deepEqual(unqueued, [], "Every job is queued");
    Assert.deepEqual(
      await sent,
      ["a", "b", "c"],
      "The batch resolves with every job's name once all are sent"
    );
    const events = Glean.smartWindow.llmajBasedTelemetry.testGetValue();
    Assert.deepEqual(
      events.map(e => e.extra.telemetry_name),
      ["a", "b", "c"],
      "One result is recorded per job, in the order they were enqueued"
    );
  });
});

add_task(async function test_queue_spaces_requests() {
  const GAP_MS = 200;
  await withQueue({ requestGapMs: GAP_MS }, async (queue, run) => {
    const sendTimes = [];
    run.callsFake(async () => {
      sendTimes.push(Date.now());
      return {};
    });

    await queue.enqueue(["a", "b", "c"].map(makeJob)).sent;

    Assert.equal(sendTimes.length, 3, "Every job is sent");
    for (let i = 1; i < sendTimes.length; i++) {
      Assert.greaterOrEqual(
        sendTimes[i] - sendTimes[i - 1],
        GAP_MS,
        `Request ${i} waits for the gap after the previous one`
      );
    }
  });
});

add_task(async function test_queue_non_429_failure_counts_as_sent() {
  await withQueue({}, async (queue, run) => {
    run.onFirstCall().rejects(new Error("bad output"));

    const sent = await queue.enqueue(["a", "b"].map(makeJob)).sent;

    Assert.deepEqual(
      sent,
      ["a", "b"],
      "A job that fails for another reason isn't dropped"
    );
    Assert.equal(run.callCount, 2, "The failed job is not retried");
  });
});

add_task(async function test_queue_retries_after_429_and_saves_cooldown() {
  await withQueue({ maxRateLimitAttempts: 3 }, async (queue, run) => {
    run.onFirstCall().rejects(make429Error());
    const before = Math.floor(Date.now() / 1000);

    const sent = await queue.enqueue([makeJob("a")]).sent;

    Assert.deepEqual(sent, ["a"], "The job is sent once the rate limit clears");
    Assert.equal(run.callCount, 2, "The rate-limited job is retried");
    Assert.greaterOrEqual(
      Services.prefs.getIntPref(COOLDOWN_UNTIL_PREF),
      before,
      "The cooldown is saved in a pref"
    );
  });
});

add_task(async function test_queue_waits_for_saved_cooldown() {
  await withQueue({}, async (queue, run) => {
    const cooldownUntil = Math.floor(Date.now() / 1000) + 1;
    Services.prefs.setIntPref(COOLDOWN_UNTIL_PREF, cooldownUntil);
    let sentAt;
    run.callsFake(async () => {
      sentAt = Date.now();
      return {};
    });

    await queue.enqueue([makeJob("a")]).sent;

    Assert.greaterOrEqual(
      sentAt,
      cooldownUntil * 1000,
      "A cooldown saved before the queue started is still honored"
    );
  });
});

add_task(async function test_queue_reports_jobs_sent_before_a_429_drop() {
  await withQueue({ maxRateLimitAttempts: 1 }, async (queue, run) => {
    run.onSecondCall().rejects(make429Error());

    const sent = await queue.enqueue(["a", "b"].map(makeJob)).sent;

    Assert.deepEqual(
      sent,
      ["a"],
      "Only the job sent before the rate limit is reported as sent"
    );
  });
});

add_task(async function test_queue_drops_everything_after_repeated_429s() {
  await withQueue({ maxRateLimitAttempts: 2 }, async (queue, run) => {
    run.rejects(make429Error());

    const results = await Promise.all([
      queue.enqueue([makeJob("a")]).sent,
      queue.enqueue([makeJob("b")]).sent,
    ]);

    Assert.deepEqual(results, [[], []], "Both batches are dropped");
    Assert.equal(
      run.callCount,
      2,
      "Only the head job is tried, up to the attempt limit"
    );
    Assert.ok(
      !Glean.smartWindow.llmajBasedTelemetry.testGetValue()?.length,
      "Nothing is recorded"
    );
  });
});

add_task(async function test_queue_returns_jobs_that_do_not_fit() {
  await withQueue({ maxQueueLength: 2 }, async (queue, run) => {
    const jobs = ["a", "b", "c"].map(makeJob);
    const { unqueued, sent } = queue.enqueue(jobs);

    Assert.deepEqual(
      unqueued,
      [jobs[2]],
      "The job that doesn't fit is returned"
    );
    Assert.deepEqual(await sent, ["a", "b"], "The jobs that fit are sent");
    Assert.equal(run.callCount, 2, "Only the queued jobs are sent");
  });
});

add_task(async function test_destroy_drops_pending_jobs() {
  await withQueue({ requestGapMs: 60000 }, async (queue, run) => {
    const pending = queue.enqueue([makeJob("a")]).sent;
    queue.destroy();

    Assert.deepEqual(await pending, [], "Pending jobs resolve as not sent");
    Assert.ok(run.notCalled, "Nothing is sent after destroy");
    const job = makeJob("b");
    const refused = queue.enqueue([job]);
    Assert.deepEqual(
      refused.unqueued,
      [job],
      "A destroyed queue queues nothing"
    );
    Assert.deepEqual(
      await refused.sent,
      [],
      "A destroyed queue never reports sent"
    );
    const fresh = TelemetryQueue.get();
    Assert.notEqual(fresh, queue, "The next get() returns a fresh queue");
    fresh.destroy();
  });
});
