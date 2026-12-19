/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { GENERATION_ERRORS, OUTPUT_DIRECTORY, WidgetGenerator } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
  );
const { CREATION_ERRORS, WidgetCreator } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetCreator.sys.mjs"
);
const { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
);
const { WidgetManager } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
);
const { PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);

const ZipReader = Components.Constructor(
  "@mozilla.org/libjar/zip-reader;1",
  "nsIZipReader",
  "open"
);

const LOCAL_PROMPT_PREF = "browser.widgets.generated.localPrompt";
const PARAMETERS_PREF = "browser.widgets.generated.parameters";

const NEW_TAB_BRANCH = "browser.newtabpage.activity-stream.";

const ORDER_PREF = `${NEW_TAB_BRANCH}widgets.order`;

const PROMPT = "weather in Paris";

const FILES = {
  "manifest.json": JSON.stringify({
    manifest_version: 3,
    name: "Test weather",
    description: PROMPT,
  }),
  "widget.html": `<!doctype html>
<script type="module" src="widget.js"></script>`,
  "widget.js": `import { formatTemperature } from "./lib/units.js";

document.body.textContent = formatTemperature(21.5, "°C");`,
  "lib/units.js": `export function formatTemperature(temperature, unit) {
  return \`\${temperature}\${unit}\`;
}`,
};

let mockEngine;
let build;

async function answer(...responses) {
  for (let response of responses) {
    await mockEngine.respondTo({
      purpose: PURPOSES.WIDGET_GENERATION,
      response,
    });
  }
}

function cleanup(path) {
  registerCleanupFunction(() => IOUtils.remove(path, { ignoreAbsent: true }));
}

async function generate(
  { generator = WidgetGenerator, ...options },
  ...responses
) {
  let [{ path }] = await Promise.all([
    generator.generate(options),
    answer(...responses),
  ]);
  cleanup(path);
  return path;
}

function readZip(path) {
  let reader = new ZipReader(new FileUtils.File(path));
  try {
    return new Map(
      [...reader.findEntries(null)]
        .filter(name => !reader.getEntry(name).isDirectory)
        .map(name => {
          let stream = reader.getInputStream(name);
          let count = stream.available();
          return [
            name,
            count
              ? NetUtil.readInputStreamToString(stream, count, {
                  charset: "UTF-8",
                })
              : "",
          ];
        })
    );
  } finally {
    reader.close();
  }
}

async function sentSystemPrompt() {
  let generating = WidgetGenerator.generate({ prompt: PROMPT });
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  respond("Done.");
  await generating.catch(() => {});
  return withoutDate(
    request.args.find(message => message.role == "system").content
  );
}

function withoutDate(prompt) {
  let match = prompt.match(/^([\s\S]*)\n\nToday is \d{4}-\d{2}-\d{2}\.$/);
  Assert.ok(match, "Prompt ends with the date");
  return match?.[1];
}

async function localPrompt() {
  let response = await fetch("chrome://browser/content/widgets/prompt.md");
  return response.text();
}

function simulateEditFileResponse(...edits) {
  return {
    text: "",
    toolCalls: edits.map((edit, index) => ({
      id: `call-edit-${index}`,
      type: "function",
      function: { name: "edit_file", arguments: JSON.stringify(edit) },
    })),
  };
}

function simulateReadFileResponse(...paths) {
  return {
    text: "",
    toolCalls: paths.map((path, index) => ({
      id: `call-read-${index}`,
      type: "function",
      function: {
        name: "read_file",
        arguments: JSON.stringify({ file_path: path }),
      },
    })),
  };
}

function simulateListFilesResponse() {
  return {
    text: "",
    toolCalls: [
      {
        id: "call-list",
        type: "function",
        function: { name: "list_files", arguments: "{}" },
      },
    ],
  };
}

function simulateDeleteFileResponse(...paths) {
  return {
    text: "",
    toolCalls: paths.map((path, index) => ({
      id: `call-delete-${index}`,
      type: "function",
      function: {
        name: "delete_file",
        arguments: JSON.stringify({ file_path: path }),
      },
    })),
  };
}

function simulateDeclineRequestResponse(args) {
  return {
    text: "",
    toolCalls: [
      {
        id: "call-decline",
        type: "function",
        function: { name: "decline_request", arguments: JSON.stringify(args) },
      },
    ],
  };
}

function widgetOrder() {
  return Services.prefs
    .getStringPref(ORDER_PREF, "")
    .split(",")
    .filter(Boolean);
}

async function openNewTab() {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:newtab",
    false
  );
  let browser = tab.linkedBrowser;
  if (
    browser.webProgress.isLoadingDocument ||
    browser.currentURI?.spec == "about:blank"
  ) {
    await BrowserTestUtils.browserStopped(browser, null, true);
  }
  return tab;
}

add_setup(async function () {
  ({ mockEngine, build } = await mockWidgetCreation());
  await SpecialPowers.pushPrefEnv({
    set: [
      [`${NEW_TAB_BRANCH}feeds.discoverystreamfeed`, true],
      [`${NEW_TAB_BRANCH}discoverystream.endpoints`, "data:"],
      [
        `${NEW_TAB_BRANCH}discoverystream.config`,
        JSON.stringify({ collapsible: true, enabled: true }),
      ],
      [`${NEW_TAB_BRANCH}nova.enabled`, true],
      [`${NEW_TAB_BRANCH}widgets.system.enabled`, true],
      [`${NEW_TAB_BRANCH}widgets.enabled`, true],
      [`${NEW_TAB_BRANCH}widgets.generated.enabled`, true],
      [ORDER_PREF, ""],
      // A preloaded New Tab can outlive a run and keep stale widgets.
      ["browser.newtab.preload", false],
    ],
  });
  BrowserTestUtils.removePreloadedBrowser(gBrowser);
});

add_task(async function test_the_model_writes_the_files() {
  let making = WidgetGenerator.generate({ prompt: PROMPT });
  let asked = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  Assert.deepEqual(
    asked.request.tools.map(tool => tool.function.name),
    [
      "write_file",
      "edit_file",
      "read_file",
      "list_files",
      "delete_file",
      "decline_request",
    ],
    "Tools"
  );
  let content = asked.request.args.findLast(
    message => message.role == "user"
  ).content;
  Assert.equal(content, PROMPT, "Request");
  Assert.equal(asked.request.token, "mock-fxa-token", "Account token");
  Assert.ok(asked.request.streamOptions?.enabled, "Streamed");
  Assert.ok(asked.request.chatId, "Chat id");
  let written = simulateWriteFileResponse(FILES);
  asked.respond(written);
  let replayed = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  Assert.deepEqual(
    replayed.request.args.filter(message => message.role !== "system"),
    [
      { role: "user", content },
      { role: "assistant", content: "", tool_calls: written.toolCalls },
      ...written.toolCalls.map(call => ({
        role: "tool",
        content: JSON.stringify(
          `Wrote ${JSON.parse(call.function.arguments).file_path}.`
        ),
        tool_call_id: call.id,
        name: "write_file",
      })),
    ],
    "Writes replayed"
  );
  Assert.equal(replayed.request.chatId, asked.request.chatId, "Same chat id");
  replayed.respond("Done.");
  cleanup((await making).path);
});

add_task(async function test_the_zip_file_goes_to_the_generator_directory() {
  let path = await generate(
    { prompt: PROMPT },
    simulateWriteFileResponse(FILES),
    "Done."
  );
  Assert.equal(
    PathUtils.parent(path),
    PathUtils.join(PathUtils.profileDir, OUTPUT_DIRECTORY),
    "Directory"
  );
  Assert.equal(readZip(path).get("widget.js"), FILES["widget.js"], "Files");
});

add_task(async function test_the_first_zip_clears_the_generator_directory() {
  let generator = new WidgetGenerator.constructor();
  let directory = PathUtils.join(PathUtils.profileDir, OUTPUT_DIRECTORY);
  let leftover = PathUtils.join(directory, "leftover.zip");
  await IOUtils.makeDirectory(directory);
  await IOUtils.writeUTF8(leftover, "");
  cleanup(leftover);
  await generate(
    { prompt: PROMPT, generator },
    simulateWriteFileResponse(FILES),
    "Done."
  );
  Assert.ok(!(await IOUtils.exists(leftover)), "Leftover removed");
});

add_task(async function test_later_zips_keep_the_earlier_ones() {
  let generator = new WidgetGenerator.constructor();
  let first = await generate(
    { prompt: PROMPT, generator },
    simulateWriteFileResponse(FILES),
    "Done."
  );
  let second = await generate(
    { prompt: PROMPT, generator },
    simulateWriteFileResponse(FILES),
    "Done."
  );
  let directory = PathUtils.join(PathUtils.profileDir, OUTPUT_DIRECTORY);
  Assert.deepEqual(
    (await IOUtils.getChildren(directory)).sort(),
    [first, second].sort(),
    "Both zips"
  );
});

add_task(async function test_a_reply_without_files_is_rejected() {
  await Assert.rejects(
    generate({ prompt: PROMPT }, "That widget would harass others."),
    error =>
      error.code == GENERATION_ERRORS.NO_FILES &&
      /no files/.test(error.message),
    "Reply without files"
  );
});

add_task(async function test_an_unknown_tool_is_answered_with_the_error() {
  let making = generate({ prompt: PROMPT });
  await answer({
    text: "",
    toolCalls: [
      {
        id: "call-rename",
        type: "function",
        function: {
          name: "rename_file",
          arguments: JSON.stringify({ file_path: "widget.js" }),
        },
      },
    ],
  });
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  Assert.deepEqual(
    request.args.at(-1),
    {
      role: "tool",
      content: JSON.stringify("Unknown tool rename_file."),
      tool_call_id: "call-rename",
      name: "rename_file",
    },
    "Error answer"
  );
  respond(simulateWriteFileResponse(FILES));
  await answer("Done.");
  await making;
});

add_task(async function test_stopping_after_a_tool_error_is_a_tool_error() {
  let making = generate({ prompt: PROMPT });
  await answer(
    {
      text: "",
      toolCalls: [
        {
          id: "call-rename",
          type: "function",
          function: {
            name: "rename_file",
            arguments: JSON.stringify({ file_path: "widget.js" }),
          },
        },
      ],
    },
    "Done."
  );
  await Assert.rejects(
    making,
    error => error.code == GENERATION_ERRORS.TOOL_ERROR,
    "Tool error"
  );
});

add_task(
  async function test_calling_tools_past_the_last_turn_is_a_turn_limit() {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.widgets.generated.maxTurns", 1]],
    });
    let making = generate({ prompt: PROMPT });
    await answer(simulateWriteFileResponse(FILES));
    await Assert.rejects(
      making,
      error => error.code == GENERATION_ERRORS.TURN_LIMIT,
      "Turn limit"
    );
    await SpecialPowers.popPrefEnv();
  }
);

add_task(async function test_arguments_that_are_not_an_object_are_answered() {
  let making = generate({ prompt: PROMPT });
  await answer({
    text: "",
    toolCalls: [
      {
        id: "call-write",
        type: "function",
        function: { name: "write_file", arguments: "null" },
      },
    ],
  });
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  is(
    JSON.parse(request.args.at(-1).content),
    "The write_file arguments are not a JSON object.",
    "Error answer"
  );
  respond(simulateWriteFileResponse(FILES));
  await answer("Done.");
  await making;
});

add_task(async function test_a_delete_removes_a_file() {
  let making = generate({ prompt: PROMPT });
  await answer(
    simulateWriteFileResponse(FILES),
    simulateDeleteFileResponse("./lib/units.js", "/widget.html", "widget.css"),
    simulateReadFileResponse("lib/units.js")
  );
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  Assert.deepEqual(
    request.args
      .filter(message => message.role == "tool")
      .slice(-4)
      .map(message => JSON.parse(message.content)),
    [
      "Deleted lib/units.js.",
      "Deleted widget.html.",
      "There is no file at widget.css.",
      "There is no file at lib/units.js.",
    ],
    "Delete and read answers"
  );
  respond(simulateWriteFileResponse({ "widget.html": FILES["widget.html"] }));
  await answer("Done.");
  let files = readZip(await making);
  ok(!files.has("lib/units.js"), "Deleted file");
});

add_task(async function test_a_path_outside_the_package_is_rejected() {
  let making = generate({ prompt: PROMPT });
  await answer(
    simulateWriteFileResponse({
      ...FILES,
      "../widget.js": "",
      "lib/../widget.js": "",
      "lib\\units.js": "",
      "lib/": "",
      "meta-inf/manifest.mf": "",
    })
  );
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  Assert.deepEqual(
    request.args
      .filter(message => message.role == "tool")
      .slice(-5)
      .map(message => JSON.parse(message.content)),
    [
      "../widget.js is not a valid file_path. Use a relative path with / between folders, such as lib/units.js.",
      "lib/../widget.js is not a valid file_path. Use a relative path with / between folders, such as lib/units.js.",
      "lib\\units.js is not a valid file_path. Use a relative path with / between folders, such as lib/units.js.",
      "lib/ is not a valid file_path. Use a relative path with / between folders, such as lib/units.js.",
      "meta-inf/manifest.mf is in META-INF, which is reserved for signatures.",
    ],
    "Path errors"
  );
  respond("Done.");
  Assert.deepEqual(
    [...readZip(await making).keys()].sort(),
    ["lib/units.js", "widget.html", "widget.js", "widget.json"],
    "Packaged files"
  );
});

add_task(async function test_an_edit_needs_a_passage_found_once() {
  let making = generate({ prompt: PROMPT });
  await answer(
    simulateWriteFileResponse(FILES),
    simulateEditFileResponse(
      { file_path: "widget.js", old_string: "°F", new_string: "°C" },
      {
        file_path: "widget.js",
        old_string: "formatTemperature",
        new_string: "format",
      }
    )
  );
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  Assert.deepEqual(
    request.args.slice(-2).map(message => JSON.parse(message.content)),
    [
      "The old_string is not in widget.js. Read it with read_file and copy the passage exactly, or use write_file with the whole file.",
      "The old_string appears 2 times in widget.js. Include more of the surrounding text so it matches once, or set replace_all to replace every match.",
    ],
    "Error answers"
  );
  respond("Done.");
  let kept = readZip(await making).get("widget.js");
  is(kept, FILES["widget.js"], "Unchanged file");
});

add_task(async function test_replace_all_edits_every_match() {
  let path = await generate(
    { prompt: PROMPT },
    simulateWriteFileResponse(FILES),
    simulateEditFileResponse({
      file_path: "widget.js",
      old_string: "formatTemperature",
      new_string: "$&Celsius",
      replace_all: true,
    }),
    "Done."
  );
  is(
    readZip(path).get("widget.js"),
    FILES["widget.js"].split("formatTemperature").join("$&Celsius"),
    "Every match replaced"
  );
});

add_task(async function test_a_read_is_answered_with_the_current_text() {
  let making = generate({ prompt: PROMPT });
  await answer(
    simulateWriteFileResponse(FILES),
    simulateEditFileResponse({
      file_path: "widget.js",
      old_string: '21.5, "°C"',
      new_string: '70.7, "°F"',
    }),
    simulateReadFileResponse("widget.js", "widget.css")
  );
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  Assert.deepEqual(
    request.args.slice(-2).map(message => JSON.parse(message.content)),
    [
      FILES["widget.js"].replace('21.5, "°C"', '70.7, "°F"'),
      "There is no file at widget.css.",
    ],
    "Read answers"
  );
  respond("Done.");
  await making;
});

add_task(async function test_list_files_names_the_current_files() {
  let making = generate({ prompt: PROMPT });
  await answer(simulateListFilesResponse());
  let empty = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  is(JSON.parse(empty.request.args.at(-1).content), "", "Empty list");
  empty.respond(simulateWriteFileResponse(FILES));
  await answer(simulateListFilesResponse());
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  is(
    JSON.parse(request.args.at(-1).content),
    Object.keys(FILES).sort().join("\n"),
    "Written files"
  );
  respond("Done.");
  await making;
});

add_task(async function test_a_declined_request_rejects_with_its_kind() {
  for (let [kind, code] of [
    ["unsupported", GENERATION_ERRORS.UNSUPPORTED],
    ["unclear", GENERATION_ERRORS.UNCLEAR],
    ["policy", GENERATION_ERRORS.POLICY],
  ]) {
    await Assert.rejects(
      generate(
        { prompt: PROMPT },
        simulateWriteFileResponse(FILES),
        simulateDeclineRequestResponse({ kind, reason: "Test reason" })
      ),
      error => error.code == code,
      kind
    );
  }
});

add_task(async function test_an_unknown_decline_kind_is_answered() {
  let making = generate({ prompt: PROMPT });
  await answer(simulateDeclineRequestResponse({ kind: "other" }));
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  is(
    JSON.parse(request.args.at(-1).content),
    "The kind must be one of unsupported, unclear, policy.",
    "Error answer"
  );
  respond(simulateWriteFileResponse(FILES));
  await answer("Done.");
  await making;
});

add_task(async function test_a_signed_out_account_is_an_auth_error() {
  let { getToken } = mockEngine;
  getToken.resolves(null);
  await Assert.rejects(
    WidgetGenerator.generate({ prompt: PROMPT }),
    error => error.code == GENERATION_ERRORS.AUTH,
    "Signed out"
  );
  getToken.resolves("mock-fxa-token");
});

add_task(async function test_a_blocked_row_is_a_blocked_error() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ai.control.generatedWidgets", "blocked"]],
  });
  let { getToken } = mockEngine;
  getToken.resetHistory();
  try {
    await Assert.rejects(
      WidgetGenerator.generate({ prompt: PROMPT }),
      error => error.code == GENERATION_ERRORS.BLOCKED,
      "Custom widgets are blocked"
    );
    Assert.ok(getToken.notCalled, "No account token requested");
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_the_global_block_is_a_blocked_error() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.ai.control.generatedWidgets", "default"],
      ["browser.ai.control.default", "blocked"],
    ],
  });
  try {
    await Assert.rejects(
      WidgetGenerator.generate({ prompt: PROMPT }),
      error => error.code == GENERATION_ERRORS.BLOCKED,
      "Custom widgets inherit the global block"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_the_row_overrides_the_global_block() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.ai.control.generatedWidgets", "available"],
      ["browser.ai.control.default", "blocked"],
    ],
  });
  try {
    let files = readZip(
      await generate(
        { prompt: PROMPT },
        simulateWriteFileResponse(FILES),
        "Done."
      )
    );
    Assert.equal(files.get("widget.js"), FILES["widget.js"], "Files");
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_the_endpoint_pref_sets_the_engine_url() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.widgets.generated.endpoint", "http://localhost:2/"]],
  });
  build.resetHistory();
  try {
    await generate(
      { prompt: PROMPT },
      simulateWriteFileResponse(FILES),
      "Done."
    );
    Assert.equal(build.lastCall.args[0].baseURL, "http://localhost:2/", "URL");
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_the_custom_endpoint_needs_no_account() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.widgets.generated.customEndpoint", "http://localhost:1/"]],
  });
  let { getToken } = mockEngine;
  getToken.resetHistory();
  try {
    let files = readZip(
      await generate(
        { prompt: PROMPT },
        simulateWriteFileResponse(FILES),
        "Done."
      )
    );
    Assert.equal(files.get("widget.js"), FILES["widget.js"], "Files");
    Assert.ok(getToken.notCalled, "No account token requested");
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_the_custom_endpoint_is_still_blocked() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.widgets.generated.customEndpoint", "http://localhost:1/"],
      ["browser.ai.control.generatedWidgets", "blocked"],
    ],
  });
  try {
    await Assert.rejects(
      WidgetGenerator.generate({ prompt: PROMPT }),
      error => error.code == GENERATION_ERRORS.BLOCKED,
      "The custom endpoint respects the block"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_blocking_during_setup_sends_no_request() {
  let { getToken } = mockEngine;
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ai.control.generatedWidgets", "available"]],
  });
  try {
    getToken.callsFake(async () => {
      Services.prefs.setStringPref(
        "browser.ai.control.generatedWidgets",
        "blocked"
      );
      return "mock-fxa-token";
    });
    await Assert.rejects(
      WidgetGenerator.generate({ prompt: PROMPT }),
      error => error.code == GENERATION_ERRORS.BLOCKED,
      "Blocked before the first request"
    );
  } finally {
    getToken.resolves("mock-fxa-token");
    await SpecialPowers.popPrefEnv();
  }
});

add_task(
  async function test_blocking_mid_generation_stops_before_the_next_turn() {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.ai.control.generatedWidgets", "available"]],
    });
    try {
      let generating = WidgetGenerator.generate({ prompt: PROMPT });
      let { respond } = await mockEngine.captureRequest({
        purpose: PURPOSES.WIDGET_GENERATION,
      });
      Services.prefs.setStringPref(
        "browser.ai.control.generatedWidgets",
        "blocked"
      );
      respond(simulateWriteFileResponse(FILES));
      await Assert.rejects(
        generating,
        error => error.code == GENERATION_ERRORS.BLOCKED,
        "Blocked before the next turn"
      );
    } finally {
      await SpecialPowers.popPrefEnv();
    }
  }
);

add_task(async function test_blocking_during_the_last_reply_discards_it() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ai.control.generatedWidgets", "available"]],
  });
  try {
    let generating = WidgetGenerator.generate({ prompt: PROMPT });
    await answer(simulateWriteFileResponse(FILES));
    let { respond } = await mockEngine.captureRequest({
      purpose: PURPOSES.WIDGET_GENERATION,
    });
    Services.prefs.setStringPref(
      "browser.ai.control.generatedWidgets",
      "blocked"
    );
    respond("Done.");
    await Assert.rejects(
      generating,
      error => error.code == GENERATION_ERRORS.BLOCKED,
      "The final reply is discarded when blocked"
    );
  } finally {
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_only_this_major_version_is_read() {
  await setGeneratorRecords([
    GENERATOR_RECORD,
    {
      ...GENERATOR_RECORD,
      id: "newer-minor",
      version: `${PROMPT_MAJOR_VERSION}.1`,
      prompt: "Newer",
    },
    {
      ...GENERATOR_RECORD,
      id: "next-major",
      version: `${PROMPT_MAJOR_VERSION + 1}.0`,
      prompt: "Next major",
    },
  ]);
  let generating = WidgetGenerator.generate({ prompt: PROMPT });
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  respond(simulateWriteFileResponse(FILES));
  await answer("Done.");
  cleanup((await generating).path);
  Assert.equal(
    withoutDate(request.args.find(message => message.role == "system").content),
    "Newer",
    "Selected highest minor generator record"
  );

  await setGeneratorRecords([
    { ...GENERATOR_RECORD, version: `${PROMPT_MAJOR_VERSION + 1}.0` },
  ]);
  Assert.equal(
    await sentSystemPrompt(),
    await localPrompt(),
    "Local prompt without a record"
  );
  await setGeneratorRecords();
});

add_task(async function test_the_default_model_runs_without_a_record() {
  await setGeneratorRecords([]);
  build.resetHistory();
  let generating = WidgetGenerator.generate({ prompt: PROMPT });
  await answer(simulateWriteFileResponse(FILES), "Done.");
  let { path, meta } = await generating;
  cleanup(path);
  is(build.lastCall.args[0].model, "deepseek-v4.1-flash-1017", "Engine model");
  is(meta.model, "deepseek-v4.1-flash-1017", "Recorded model");
  is(meta.effort, "medium", "Recorded effort");
  await setGeneratorRecords();
});

add_task(async function test_the_pref_replaces_the_parameters() {
  for (let [value, effort, label] of [
    ['{"reasoning_effort":"low"}', "low", "Pref parameters"],
    ["{", "high", "Invalid JSON"],
    ["[]", "high", "Not an object"],
  ]) {
    await SpecialPowers.pushPrefEnv({ set: [[PARAMETERS_PREF, value]] });
    let generating = WidgetGenerator.generate({ prompt: PROMPT });
    await answer(simulateWriteFileResponse(FILES), "Done.");
    let { path, meta } = await generating;
    cleanup(path);
    is(meta.effort, effort, label);
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_the_pref_forces_the_local_prompt() {
  await SpecialPowers.pushPrefEnv({ set: [[LOCAL_PROMPT_PREF, true]] });
  Assert.equal(
    await sentSystemPrompt(),
    await localPrompt(),
    "Local prompt with a record"
  );
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_a_failed_request_is_a_service_error() {
  let generating = WidgetGenerator.generate({ prompt: PROMPT });
  const { reject } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  reject(new Error("Request failed"));
  await Assert.rejects(
    generating,
    error => error.code == GENERATION_ERRORS.SERVICE,
    "Request error"
  );
});

add_task(async function test_a_rejected_request_has_its_service_code() {
  for (let [status, mlpaCode, code] of [
    [401, undefined, GENERATION_ERRORS.AUTH],
    [403, 4, GENERATION_ERRORS.CAPACITY],
    [406, undefined, GENERATION_ERRORS.NETWORK],
    [413, 3, GENERATION_ERRORS.PROMPT_TOO_LONG],
    [429, 1, GENERATION_ERRORS.BUDGET],
    [429, 2, GENERATION_ERRORS.RATE_LIMIT],
    [429, 10, GENERATION_ERRORS.CAPACITY],
    [429, undefined, GENERATION_ERRORS.RATE_LIMIT],
    [500, 10, GENERATION_ERRORS.CAPACITY],
    [500, undefined, GENERATION_ERRORS.SERVICE],
    [undefined, 1, GENERATION_ERRORS.BUDGET],
    [undefined, 2, GENERATION_ERRORS.RATE_LIMIT],
    [undefined, 4, GENERATION_ERRORS.CAPACITY],
  ]) {
    let generating = WidgetGenerator.generate({ prompt: PROMPT });
    let { reject } = await mockEngine.captureRequest({
      purpose: PURPOSES.WIDGET_GENERATION,
    });
    reject(
      Object.assign(new Error(`${status} status code`), {
        status,
        error: mlpaCode,
      })
    );
    await Assert.rejects(
      generating,
      error => error.code == code,
      `${status} ${mlpaCode ?? ""}`
    );
  }
});

add_task(async function test_a_failed_stream_chunk_has_its_service_code() {
  for (let [status, mlpaCode, code] of [
    [undefined, 1, GENERATION_ERRORS.BUDGET],
    [429, 1, GENERATION_ERRORS.BUDGET],
    [429, undefined, GENERATION_ERRORS.RATE_LIMIT],
  ]) {
    let generating = WidgetGenerator.generate({ prompt: PROMPT });
    let { reject } = await mockEngine.captureRequest({
      purpose: PURPOSES.WIDGET_GENERATION,
    });
    reject({
      ok: false,
      metadata: { errorMessage: mlpaCode },
      ...(status && { status }),
    });
    await Assert.rejects(
      generating,
      error => error.code == code,
      `${status} ${mlpaCode ?? ""}`
    );
  }
});

add_task(async function test_an_aborted_signal_ends_generation() {
  let { createEngine, getToken } = mockEngine;
  createEngine.resetHistory();
  let controller = new AbortController();
  getToken.callsFake(async () => {
    controller.abort();
    return "mock-fxa-token";
  });
  await Assert.rejects(
    WidgetGenerator.generate({ prompt: PROMPT, signal: controller.signal }),
    error => error.name == "AbortError",
    "Aborted while setting up"
  );
  Assert.ok(createEngine.notCalled, "No engine");
  getToken.resolves("mock-fxa-token");

  controller = new AbortController();
  let generating = WidgetGenerator.generate({
    prompt: PROMPT,
    signal: controller.signal,
  });
  let pending = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  controller.abort();
  await Assert.rejects(
    generating,
    error => error.name == "AbortError",
    "Aborted while generating"
  );
  pending.respond("A late reply.");
});

add_task(async function test_one_creation_is_pending_at_a_time() {
  let started = BrowserTestUtils.waitForEvent(
    WidgetCreator,
    "WidgetCreator:Creating"
  );
  let creating = WidgetCreator.create({ prompt: PROMPT });
  let { detail } = await started;
  is(detail.pending, creating, "Event promise");
  is(WidgetCreator.pending, creating, "Pending");
  is(WidgetCreator.prompt, PROMPT, "Prompt");

  let listener = sinon.spy();
  WidgetCreator.addEventListener("WidgetCreator:Creating", listener);
  await Assert.rejects(
    WidgetCreator.create({ prompt: PROMPT }),
    error => error.code == CREATION_ERRORS.BUSY,
    "Second creation"
  );
  WidgetCreator.removeEventListener("WidgetCreator:Creating", listener);
  ok(listener.notCalled, "No event");

  let install = sinon
    .stub(GeneratedWidgetsProvider, "install")
    .callsFake(path => {
      cleanup(path);
      WidgetCreator.cancel();
      is(WidgetCreator.pending, creating, "Cancel ignored while installing");
      return install.wrappedMethod.call(GeneratedWidgetsProvider, path);
    });
  try {
    await answer(simulateWriteFileResponse(FILES), "Done.");
    let { id } = await creating;
    registerCleanupFunction(() => GeneratedWidgetsProvider.uninstall(id));
  } finally {
    install.restore();
  }
  is(WidgetCreator.pending, null, "Cleared");
  is(WidgetCreator.prompt, null, "Prompt cleared");
});

add_task(async function test_a_failed_creation_is_cleared() {
  let failed = BrowserTestUtils.waitForEvent(
    WidgetCreator,
    "WidgetCreator:Error"
  );
  let creating = WidgetCreator.create({ prompt: PROMPT });
  await answer("Done.");
  await Assert.rejects(
    creating,
    error => error.code == GENERATION_ERRORS.NO_FILES,
    "No files"
  );
  let { detail } = await failed;
  is(detail.error.code, GENERATION_ERRORS.NO_FILES, "Event error");
  is(detail.prompt, PROMPT, "Event prompt");
  is(WidgetCreator.pending, null, "Cleared");
  is(WidgetCreator.prompt, null, "Prompt cleared");
});

add_task(async function test_cancel_rejects_during_a_turn() {
  let creating = WidgetCreator.create({ prompt: PROMPT });
  let pending = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  let listener = sinon.spy();
  WidgetCreator.addEventListener("WidgetCreator:Error", listener);
  WidgetCreator.cancel();
  await Assert.rejects(
    creating,
    error => error.name == "AbortError",
    "Canceled"
  );
  pending.respond("A late reply.");
  WidgetCreator.removeEventListener("WidgetCreator:Error", listener);
  ok(listener.notCalled, "No error event");
  is(WidgetCreator.pending, null, "Cleared");
  is(WidgetCreator.prompt, null, "Prompt cleared");
});

add_task(async function test_cancel_after_generating_skips_the_install() {
  let generating = sinon
    .stub(WidgetGenerator, "generate")
    .callsFake(async () => {
      await TestUtils.waitForTick();
      WidgetCreator.cancel();
      return { path: "widget.zip" };
    });
  let install = sinon.spy(GeneratedWidgetsProvider, "install");
  try {
    await Assert.rejects(
      WidgetCreator.create({ prompt: PROMPT }),
      error => error.name == "AbortError",
      "Canceled"
    );
    await TestUtils.waitForTick();
    ok(install.notCalled, "Not installed");
  } finally {
    generating.restore();
    install.restore();
  }
});

/**
 * Stubs IOUtils.createUniqueFile in the generator's global to run a callback
 * once the zip file is created.
 *
 * @param {Function} onCreated - called with the new zip file's path
 */
function onZipCreated(onCreated) {
  let { IOUtils: moduleIOUtils } = Cu.getGlobalForObject(WidgetGenerator);
  let stub = sinon
    .stub(moduleIOUtils, "createUniqueFile")
    .callsFake(async (...args) => {
      let path = await stub.wrappedMethod.apply(moduleIOUtils, args);
      onCreated(path);
      return path;
    });
  return stub;
}

add_task(async function test_aborting_while_packaging_removes_the_zip() {
  let controller = new AbortController();
  let path;
  let stub = onZipCreated(created => {
    path = created;
    controller.abort();
  });
  try {
    await Assert.rejects(
      generate(
        { prompt: PROMPT, signal: controller.signal },
        simulateWriteFileResponse(FILES),
        "Done."
      ),
      error => error.name == "AbortError",
      "Aborted while packaging"
    );
  } finally {
    stub.restore();
  }
  ok(!(await IOUtils.exists(path)), "Zip removed");
});

add_task(async function test_blocking_while_packaging_removes_the_zip() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ai.control.generatedWidgets", "available"]],
  });
  let path;
  let stub = onZipCreated(created => {
    path = created;
    Services.prefs.setStringPref(
      "browser.ai.control.generatedWidgets",
      "blocked"
    );
  });
  try {
    await Assert.rejects(
      generate({ prompt: PROMPT }, simulateWriteFileResponse(FILES), "Done."),
      error => error.code == GENERATION_ERRORS.BLOCKED,
      "Blocked while packaging"
    );
  } finally {
    stub.restore();
    await SpecialPowers.popPrefEnv();
  }
  ok(!(await IOUtils.exists(path)), "Zip removed");
});

add_task(async function test_an_incomplete_widget_fails_validation() {
  let unnamed = { ...FILES };
  delete unnamed["manifest.json"];
  let unwritten = { ...FILES };
  delete unwritten["widget.html"];
  for (let [files, code, message] of [
    [unnamed, GENERATION_ERRORS.INVALID_MANIFEST, "No manifest"],
    [
      { ...FILES, "manifest.json": JSON.stringify({ name: "  " }) },
      GENERATION_ERRORS.INVALID_MANIFEST,
      "Blank name",
    ],
    [
      { ...FILES, "manifest.json": JSON.stringify({ name: "Test weather" }) },
      GENERATION_ERRORS.INVALID_MANIFEST,
      "No description",
    ],
    [unwritten, GENERATION_ERRORS.MISSING_PAGE, "Page not written"],
  ]) {
    await Assert.rejects(
      generate({ prompt: PROMPT }, simulateWriteFileResponse(files), "Done."),
      error => error.code == code,
      message
    );
  }
});

add_task(async function test_a_long_prompt_is_rejected() {
  let { createEngine, getToken } = mockEngine;
  createEngine.resetHistory();
  getToken.resetHistory();
  await Assert.rejects(
    WidgetGenerator.generate({ prompt: "x".repeat(2001) }),
    error => error.code == GENERATION_ERRORS.PROMPT_TOO_LONG,
    "Long prompt"
  );
  Assert.ok(getToken.notCalled, "No token");
  Assert.ok(createEngine.notCalled, "No engine");
  await generate(
    { prompt: "x".repeat(2000) },
    simulateWriteFileResponse(FILES),
    "Done."
  );
});

add_task(async function test_an_update_starts_from_the_installed_files() {
  let installed = new Map([
    [
      "manifest.json",
      JSON.stringify({ name: "Test clock", description: PROMPT }),
    ],
    ["widget.html", `<!doctype html>\n<body class="red">`],
    ["app.js", `export let color = "red";`],
  ]);
  let making = generate({ prompt: "make it blue", files: installed });
  await answer(simulateListFilesResponse());
  let { request, respond } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  is(
    request.args.findLast(message => message.role == "user").content,
    "make it blue",
    "Request"
  );
  is(
    JSON.parse(request.args.at(-1).content),
    "app.js\nmanifest.json\nwidget.html",
    "Listed files"
  );
  respond(simulateReadFileResponse("widget.html"));
  await answer(
    simulateEditFileResponse({
      file_path: "widget.html",
      old_string: "red",
      new_string: "blue",
    }),
    "Done."
  );
  let files = readZip(await making);
  is(
    files.get("widget.html"),
    `<!doctype html>\n<body class="blue">`,
    "Edited page"
  );
  is(files.get("app.js"), installed.get("app.js"), "Unchanged file");
  Assert.deepEqual(
    JSON.parse(files.get("widget.json")),
    { name: "Test clock", prompt: PROMPT },
    "Name and prompt"
  );
  ok(!files.has("manifest.json"), "No manifest.json");
});

add_task(async function test_an_update_that_changes_nothing_is_rejected() {
  let files = new Map([
    ["manifest.json", FILES["manifest.json"]],
    ["widget.html", FILES["widget.html"]],
  ]);
  let making = WidgetGenerator.generate({ prompt: "make it blue", files });
  await answer(simulateReadFileResponse("widget.html"), "It is already blue.");
  await Assert.rejects(
    making,
    error => error.code == GENERATION_ERRORS.NO_FILES,
    "Unchanged update"
  );
});

add_task(async function test_an_unreadable_widget_is_not_updated() {
  let generating = sinon.spy(WidgetGenerator, "generate");
  try {
    await Assert.rejects(
      WidgetCreator.create({
        prompt: "make it blue",
        widgetId: "unknown@generated-widget.mozilla.org",
      }),
      error => error.code == CREATION_ERRORS.READ,
      "Read error"
    );
    ok(generating.notCalled, "Not generated");
  } finally {
    generating.restore();
  }
});

add_task(async function test_a_long_update_request_is_rejected() {
  let { createEngine, getToken } = mockEngine;
  createEngine.resetHistory();
  getToken.resetHistory();
  let files = new Map([
    ["manifest.json", FILES["manifest.json"]],
    ["widget.html", FILES["widget.html"]],
  ]);
  await Assert.rejects(
    WidgetGenerator.generate({ prompt: "x".repeat(2001), files }),
    error => error.code == GENERATION_ERRORS.PROMPT_TOO_LONG,
    "Long update request"
  );
  Assert.ok(getToken.notCalled, "No token");
  Assert.ok(createEngine.notCalled, "No engine");
});

add_task(async function test_a_long_description_is_cut() {
  for (let [description, expected, message] of [
    ["x".repeat(2001), "x".repeat(2000), "Cut to the limit"],
    [`${"x".repeat(1999)}🌧`, "x".repeat(1999), "Surrogate pair kept whole"],
  ]) {
    let files = {
      ...FILES,
      "manifest.json": JSON.stringify({ name: "Test weather", description }),
    };
    let path = await generate(
      { prompt: PROMPT },
      simulateWriteFileResponse(files),
      "Done."
    );
    is(JSON.parse(readZip(path).get("widget.json")).prompt, expected, message);
  }
});

add_task(async function test_a_long_name_is_packaged() {
  let files = {
    ...FILES,
    "manifest.json": JSON.stringify({
      name: "x".repeat(76),
      description: PROMPT,
    }),
  };
  let path = await generate(
    { prompt: PROMPT },
    simulateWriteFileResponse(files),
    "Done."
  );
  let { name } = JSON.parse(readZip(path).get("widget.json"));
  Assert.equal(name.length, 76, "Long name");
});

add_task(async function test_an_installed_widget_loads_on_new_tab() {
  let path = await generate(
    { prompt: PROMPT },
    simulateWriteFileResponse(FILES),
    "Done."
  );
  let { id } = await GeneratedWidgetsProvider.install(path);
  registerCleanupFunction(() => GeneratedWidgetsProvider.uninstall(id));
  let widget = await TestUtils.waitForCondition(
    () => WidgetManager.getWidgetByID(id),
    "Widget registered"
  );
  widget.enabled = true;
  let base = WebExtensionPolicy.getByID(id).getURL();

  let tab = await openNewTab();
  await SpecialPowers.spawn(tab.linkedBrowser, [id], async widgetId => {
    await ContentTaskUtils.waitForCondition(
      () =>
        content.document.querySelector(
          `moz-widget[widget-id="${widgetId}"] > iframe[src]`
        ),
      "Waiting for the card"
    );
    let aboutItem = () =>
      content.document.querySelector(
        `moz-widget[widget-id="${widgetId}"] panel-item[data-l10n-id="newtab-widget-about-menu-item"]`
      );
    await ContentTaskUtils.waitForCondition(
      () => aboutItem()?.textContent,
      "Waiting for the About item to translate"
    );
    Assert.equal(
      aboutItem().textContent,
      "About This Widget",
      "The About item is translated"
    );
  });
  let frame = await TestUtils.waitForCondition(
    () =>
      tab.linkedBrowser.browsingContext
        .getAllBrowsingContextsInSubtree()
        .find(
          context =>
            context.currentURI?.spec.startsWith(base) &&
            !context.webProgress?.isLoadingDocument
        ),
    "Waiting for the widget"
  );
  let text = await SpecialPowers.spawn(frame, [], async () => {
    await ContentTaskUtils.waitForCondition(
      () => content.document.body?.textContent,
      "Waiting for the text"
    );
    return content.document.body.textContent;
  });
  Assert.equal(text, "21.5°C", "Widget text");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_an_uninstalled_widget_leaves_new_tab() {
  let removed = await installGeneratedWidget({ name: "Removed" });
  let kept = await installGeneratedWidget({ name: "Kept" });
  await TestUtils.waitForCondition(
    () => widgetOrder().includes(removed) && widgetOrder().includes(kept),
    "New widgets ordered"
  );
  let others = widgetOrder().filter(id => id != removed && id != kept);
  Services.prefs.setStringPref(
    ORDER_PREF,
    [removed, kept, ...others].join(",")
  );
  WidgetManager.getWidgetByID(removed).enabled = true;
  let widget = WidgetManager.getWidgetByID(kept);
  widget.enabled = true;
  widget.size = "medium";

  let tab = await openNewTab();
  // Uninstalling a widget while its frame still loads in the extension
  // process leaks that frame's docShell (bug 2098961), so wait for both
  // frames to load.
  let srcs = [removed, kept].map(id => WidgetManager.getWidgetByID(id).src);
  await TestUtils.waitForCondition(() => {
    let loaded = tab.linkedBrowser.browsingContext
      .getAllBrowsingContextsInSubtree()
      .map(bc => bc.currentWindowGlobal?.documentURI?.spec);
    return srcs.every(src => loaded.includes(src));
  }, "Waiting for both widget frames to load");

  await GeneratedWidgetsProvider.uninstall(removed);
  await TestUtils.waitForCondition(
    () => !widgetOrder().includes(removed),
    "Removed from the order"
  );
  Assert.deepEqual(widgetOrder(), [kept, ...others], "Order pref");

  await BrowserTestUtils.reloadTab(tab);
  await SpecialPowers.spawn(
    tab.linkedBrowser,
    [removed, kept],
    async (removedId, keptId) => {
      let card = await ContentTaskUtils.waitForCondition(
        () =>
          content.document.querySelector(`moz-widget[widget-id="${keptId}"]`),
        "Waiting for the kept card"
      );
      Assert.ok(
        !content.document.querySelector(`[data-widget-id="${removedId}"]`),
        "Card removed"
      );
      Assert.equal(
        content.document.querySelector("#widgets-container [data-widget-id]")
          .dataset.widgetId,
        keptId,
        "Order kept"
      );
      // moz-widget.mjs loads after the card renders, so wait for the it to be
      // defined.
      await content.customElements.whenDefined("moz-widget");
      Assert.equal(card.wrappedJSObject.size, "medium", "Size kept");
    }
  );
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_a_never_enabled_widget_leaves_the_order() {
  let id = await installGeneratedWidget({ name: "Never enabled" });
  await TestUtils.waitForCondition(
    () => widgetOrder().includes(id),
    "New widget ordered"
  );
  ok(!WidgetManager.getWidgetByID(id).enabled, "Never enabled");

  await GeneratedWidgetsProvider.uninstall(id);
  await TestUtils.waitForCondition(
    () => !widgetOrder().includes(id),
    "Removed from the order"
  );
});
