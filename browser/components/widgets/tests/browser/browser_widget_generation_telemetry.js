/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { WidgetCreator } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetCreator.sys.mjs"
);
const { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
);
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { openAIEngine } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs"
);

const PROMPT = "weather in Paris";

const FILES = {
  "manifest.json": JSON.stringify({
    manifest_version: 3,
    name: "Test weather",
  }),
  "widget.html": "<!doctype html>",
};

const FIRST_USAGE = {
  prompt_tokens: 100,
  completion_tokens: 40,
  prompt_tokens_details: { cached_tokens: 10 },
};

const SECOND_USAGE = {
  prompt_tokens: 200,
  completion_tokens: 5,
  prompt_tokens_details: { cached_tokens: 90 },
};

const RECORD_EXTRA = {
  model: GENERATOR_RECORD.model,
  prompt_version: GENERATOR_RECORD.version,
  effort: "high",
};

let mockEngine;

add_setup(async function () {
  mockEngine = new MockEngineManager();
  let build = sinon.stub(openAIEngine, "build").callsFake(options =>
    build.wrappedMethod.call(openAIEngine, {
      ...options,
      purpose: PURPOSES.WIDGET_GENERATION,
    })
  );
  await setGeneratorRecords();

  registerCleanupFunction(async () => {
    for (let addon of await GeneratedWidgetsProvider.getAddonsByTypes([
      "generatedwidget",
    ])) {
      await GeneratedWidgetsProvider.uninstall(addon.id);
    }
    build.restore();
    await mockEngine.cleanupMocks();
  });
});

async function answer(...responses) {
  for (let response of responses) {
    await mockEngine.respondTo({
      purpose: PURPOSES.WIDGET_GENERATION,
      response,
    });
  }
}

function captureRequest() {
  return mockEngine.captureRequest({ purpose: PURPOSES.WIDGET_GENERATION });
}

function writeFiles(usage, files = FILES) {
  return { ...simulateWriteFileResponse(files), usage };
}

function done(usage) {
  return { text: "Done.", toolCalls: [], usage };
}

function decline(usage) {
  return {
    text: "",
    toolCalls: [
      {
        id: "call-decline",
        type: "function",
        function: {
          name: "decline_request",
          arguments: JSON.stringify({ kind: "policy", reason: "Test reason" }),
        },
      },
    ],
    usage,
  };
}

function requestError(status, error) {
  return Object.assign(new Error(`${status} status code`), { status, error });
}

/**
 * @returns {object} created event fields other than duration
 */
function createdExtra() {
  let events = Glean.widgetGeneration.created.testGetValue();
  Assert.equal(events?.length, 1, "One created event");
  let { duration, ...extra } = events[0].extra;
  Assert.greaterOrEqual(Number(duration), 0, "Duration is nonnegative");
  return extra;
}

/**
 * @returns {object} failed event fields
 */
function failedExtra() {
  let events = Glean.widgetGeneration.failed.testGetValue();
  Assert.equal(events?.length, 1, "One failed event");
  return events[0].extra;
}

function assertNoCreated() {
  Assert.equal(
    Glean.widgetGeneration.created.testGetValue(),
    null,
    "No created event"
  );
}

add_task(async function test_success_records_created() {
  Services.fog.testResetFOG();
  let creating = WidgetCreator.create({ prompt: PROMPT });
  await answer(writeFiles(FIRST_USAGE), done(SECOND_USAGE));
  await creating;
  Assert.deepEqual(
    createdExtra(),
    {
      turns: "2",
      prompt_tokens: "300",
      completion_tokens: "45",
      cached_tokens: "100",
      ...RECORD_EXTRA,
    },
    "A new widget records totals from both replies"
  );
  Assert.equal(
    Glean.widgetGeneration.failed.testGetValue(),
    null,
    "No failed event"
  );
});

add_task(async function test_a_decline_records_its_kind() {
  Services.fog.testResetFOG();
  let creating = WidgetCreator.create({ prompt: PROMPT });
  await answer(decline(FIRST_USAGE));
  await Assert.rejects(creating, error => error.code == "policy", "Declined");
  Assert.deepEqual(
    failedExtra(),
    {
      code: "policy",
      name: "WidgetGeneratorError",
    },
    "A declined request records the reason"
  );
});

add_task(async function test_a_missing_page_records_generation() {
  Services.fog.testResetFOG();
  let creating = WidgetCreator.create({ prompt: PROMPT });
  await answer(
    writeFiles(FIRST_USAGE, { "manifest.json": FILES["manifest.json"] }),
    done(SECOND_USAGE)
  );
  await Assert.rejects(
    creating,
    error => error.code == "generation",
    "No widget page"
  );
  Assert.equal(
    failedExtra().code,
    "generation",
    "A missing page is a generation error"
  );
});

add_task(async function test_a_failed_install_records_install() {
  let install = sinon
    .stub(GeneratedWidgetsProvider, "install")
    .rejects(new Error("Test"));
  Services.fog.testResetFOG();
  let creating = WidgetCreator.create({ prompt: PROMPT });
  await answer(writeFiles(FIRST_USAGE), done(SECOND_USAGE));
  await Assert.rejects(
    creating,
    error => error.code == "install",
    "Install failed"
  );
  install.restore();
  let extra = failedExtra();
  Assert.equal(extra.code, "install", "Install failure");
  assertNoCreated();
});

add_task(async function test_a_request_failure_records_failed() {
  Services.fog.testResetFOG();
  let creating = WidgetCreator.create({ prompt: PROMPT });
  let { reject } = await captureRequest();
  reject(requestError(429, 1));
  await Assert.rejects(creating, error => error.code == "budget", "Budget");
  Assert.deepEqual(
    failedExtra(),
    {
      code: "budget",
      name: "WidgetGeneratorError",
      http_status: "429",
    },
    "A request failure records the HTTP status"
  );
  assertNoCreated();
});

add_task(async function test_blocked_records_failed() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ai.control.generatedWidgets", "blocked"]],
  });
  Services.fog.testResetFOG();
  await Assert.rejects(
    WidgetCreator.create({ prompt: PROMPT }),
    error => error.code == "blocked",
    "Blocked"
  );
  await SpecialPowers.popPrefEnv();
  Assert.deepEqual(
    failedExtra(),
    {
      code: "blocked",
      name: "WidgetGeneratorError",
    },
    "A blocked request has no HTTP status code"
  );
});

add_task(async function test_an_error_without_a_code_records_its_name() {
  mockEngine.getToken.rejects(new TypeError("Test"));
  Services.fog.testResetFOG();
  await Assert.rejects(
    WidgetCreator.create({ prompt: PROMPT }),
    /Test/,
    "Failed"
  );
  mockEngine.getToken.resolves("mock-fxa-token");
  Assert.deepEqual(failedExtra(), { name: "TypeError" }, "Name only");
});

add_task(async function test_a_cancel_records_abort_error() {
  Services.fog.testResetFOG();
  let creating = WidgetCreator.create({ prompt: PROMPT });
  let pending = await captureRequest();
  WidgetCreator.cancel();
  await Assert.rejects(
    creating,
    error => error.name == "AbortError",
    "Canceled"
  );
  pending.respond("A late reply.");
  Assert.deepEqual(failedExtra(), { name: "AbortError" }, "Name only");
  assertNoCreated();
});

add_task(async function test_a_reply_without_cached_tokens_adds_none() {
  Services.fog.testResetFOG();
  let creating = WidgetCreator.create({ prompt: PROMPT });
  await answer(
    writeFiles(FIRST_USAGE),
    done({ prompt_tokens: 200, completion_tokens: 5 })
  );
  await creating;
  let extra = createdExtra();
  Assert.equal(extra.prompt_tokens, "300", "Prompt tokens");
  Assert.equal(extra.completion_tokens, "45", "Completion tokens");
  Assert.equal(extra.cached_tokens, "10", "Cached tokens");
});
