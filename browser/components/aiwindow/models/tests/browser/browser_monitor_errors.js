/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * @type {import("../AIWindowTestUtils.sys.mjs")}
 */
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const { MonitorAgent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/MonitorAgent.sys.mjs"
);

const { Monitor, MONITOR_ERROR_CODES, RETRY_PAGE_LOAD_TIMEOUT_MS } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/agents/Monitor.sys.mjs"
  );

const { GetPageContent } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/PageContent.sys.mjs"
);

const { PageExtractorParent } = ChromeUtils.importESModule(
  "resource://gre/actors/PageExtractorParent.sys.mjs"
);

const { IntervalSchedule } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/Schedule.sys.mjs"
);

const { MonitorStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/MonitorStore.sys.mjs"
);

const { PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);

const MONITOR_STORE_REMOVE_DATABASE_ON_STARTUP_PREF =
  "browser.smartwindow.monitorStore.removeDatabaseOnStartup";

async function resetMonitorAgentForTesting() {
  await MonitorAgent._resetForTesting();
  if (
    Services.prefs.prefHasUserValue(
      MONITOR_STORE_REMOVE_DATABASE_ON_STARTUP_PREF
    )
  ) {
    Services.prefs.clearUserPref(MONITOR_STORE_REMOVE_DATABASE_ON_STARTUP_PREF);
  }
}

function makeStandaloneMonitor(watchUrls, options = {}) {
  return new Monitor({
    title: "Error handling test",
    monitorPrompt: "Tell me when the price drops below $300.",
    watchUrls,
    schedule: new IntervalSchedule(1),
    ...options,
  });
}

// A baseline already in place keeps the run on the usual path, where it reads
// the pages itself rather than through a backfill of the baseline.
const INITIAL_SNAPSHOT = {
  capturedAt: "2026-06-23T12:00:00.000Z",
  pageContent: "The price is $310",
};

/**
 * Serve a page that holds its first `stalledLoads` requests open, so their
 * loads time out, and answers every request after that. A load of this page
 * that sets no load timeout of its own gets `loadTimeoutMs`, so it times out
 * quickly while every other page keeps the default and can load on a slow
 * build.
 *
 * @param {string} html
 * @param {object} options
 * @param {number} options.stalledLoads
 * @param {number} options.loadTimeoutMs
 * @param {number} [options.retryLoadTimeoutMs] - Replaces the longer timeout a
 *   retry asks for.
 * @returns {{url: string, cleanup: () => Promise<void>}}
 */
function serveSlowPage(
  html,
  { stalledLoads, loadTimeoutMs, retryLoadTimeoutMs }
) {
  const server = new HttpServer();
  const heldResponses = [];
  let requests = 0;

  server.registerPathHandler("/slow-page.html", (_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    if (++requests <= stalledLoads) {
      response.processAsync();
      heldResponses.push(response);
      return;
    }
    response.write(html);
  });
  server.start(-1);

  const { primaryHost, primaryPort } = server.identity;
  // eslint-disable-next-line sdl/no-insecure-url
  const url = `http://${primaryHost}:${primaryPort}/slow-page.html`;

  const getHeadlessExtractor = PageExtractorParent.getHeadlessExtractor;
  const headlessExtractorStub = sinon
    .stub(PageExtractorParent, "getHeadlessExtractor")
    .callsFake(options =>
      getHeadlessExtractor.call(
        PageExtractorParent,
        options.urlString === url
          ? {
              ...options,
              loadTimeoutMs: options.loadTimeoutMs
                ? (retryLoadTimeoutMs ?? options.loadTimeoutMs)
                : loadTimeoutMs,
            }
          : options
      )
    );

  return {
    url,
    async cleanup() {
      headlessExtractorStub.restore();
      for (const response of heldResponses) {
        response.finish();
      }
      await new Promise(resolve => server.stop(resolve));
    },
  };
}

add_task(async function test_timed_out_run_records_timeout_code() {
  const mockEngineManager = new MockEngineManager();

  const { url, server } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `);

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([url]);

    // The mock engine never responds on its own, so the run times out. Don't
    // wait for the model request here: on slow platforms the 500ms budget can
    // expire during page extraction, before any model request exists, and the
    // run still has to record a timeout.
    await monitor.run({ manual: true, timeoutMs: 500 });

    const entry = monitor.history.at(-1);
    Assert.equal(entry.status, "error", "The timed out run is an error");
    Assert.equal(
      entry.errorCode,
      MONITOR_ERROR_CODES.TIMEOUT,
      "The timed out run records the timeout error code"
    );
  } finally {
    await new Promise(resolve => server.stop(resolve));
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

add_task(async function test_canceled_run_records_canceled_code() {
  const mockEngineManager = new MockEngineManager();

  const { url, server } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `);

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([url]);

    const runPromise = monitor.run({ manual: true });
    await mockEngineManager.captureRequest({ purpose: PURPOSES.MONITOR });
    monitor.dispose(MONITOR_ERROR_CODES.CANCELED);
    await runPromise;

    const entry = monitor.history.at(-1);
    Assert.equal(entry.status, "error", "The canceled run is an error");
    Assert.equal(
      entry.errorCode,
      MONITOR_ERROR_CODES.CANCELED,
      "A user-canceled run records the canceled error code"
    );
    Assert.ok(
      entry.resultExplanation.includes("canceled"),
      "The explanation says the check was canceled"
    );
  } finally {
    await new Promise(resolve => server.stop(resolve));
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

add_task(async function test_disposed_run_records_interrupted_code() {
  const mockEngineManager = new MockEngineManager();

  const { url, server } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `);

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([url]);

    const runPromise = monitor.run({ manual: true });
    await mockEngineManager.captureRequest({ purpose: PURPOSES.MONITOR });
    monitor.dispose();
    await runPromise;

    const entry = monitor.history.at(-1);
    Assert.equal(entry.status, "error", "The disposed run is an error");
    Assert.equal(
      entry.errorCode,
      MONITOR_ERROR_CODES.INTERRUPTED,
      "A run torn down without a cancel records the interrupted error code"
    );
  } finally {
    await new Promise(resolve => server.stop(resolve));
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

add_task(async function test_empty_extraction_records_content_error() {
  const mockEngineManager = new MockEngineManager();

  const { url, server } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Empty Page</title>
      </head>
      <body></body>
    </html>
  `);

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([url]);

    await monitor.run({ manual: true });

    const entry = monitor.history.at(-1);
    Assert.equal(entry.status, "error", "The empty extraction run is an error");
    Assert.equal(
      entry.errorCode,
      MONITOR_ERROR_CODES.CONTENT_EXTRACTION,
      "A page that extracts to no content records the extraction error code"
    );
  } finally {
    await new Promise(resolve => server.stop(resolve));
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

add_task(async function test_partial_extraction_failure_still_runs() {
  const mockEngineManager = new MockEngineManager();

  const { url: emptyUrl, server: emptyServer } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Empty Page</title>
      </head>
      <body></body>
    </html>
  `);
  const { url: aliveUrl, server: aliveServer } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `);

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([emptyUrl, aliveUrl]);

    const runPromise = monitor.run({ manual: true });
    const { respond } = await mockEngineManager.captureRequest({
      purpose: PURPOSES.MONITOR,
    });
    respond(
      JSON.stringify({
        explanation: "The price is still $299.",
        conditionMet: false,
      })
    );
    await runPromise;

    const entry = monitor.history.at(-1);
    Assert.equal(
      entry.status,
      "success",
      "A run with at least one readable page completes"
    );
    Assert.equal(
      entry.errorCode,
      undefined,
      "Successful runs carry no error code"
    );
  } finally {
    await new Promise(resolve => emptyServer.stop(resolve));
    await new Promise(resolve => aliveServer.stop(resolve));
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

/**
 * A page that times out gets one more, longer try before the model is asked,
 * and only the pages that timed out are read again.
 */
add_task(async function test_timed_out_page_is_retried() {
  const mockEngineManager = new MockEngineManager();
  const { url: aliveUrl, server: aliveServer } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `);
  const slowPage = serveSlowPage(
    `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Slow Product Page</title>
      </head>
      <body>
        <div>The other price is $289</div>
      </body>
    </html>
  `,
    { stalledLoads: 1, loadTimeoutMs: 500 }
  );
  const getPageContentSpy = sinon.spy(GetPageContent, "getPageContent");

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([aliveUrl, slowPage.url], {
      initialSnapshot: INITIAL_SNAPSHOT,
    });

    const runPromise = monitor.run({ manual: true });
    const { request, respond } = await mockEngineManager.captureRequest({
      purpose: PURPOSES.MONITOR,
    });
    respond(
      JSON.stringify({
        explanation: "Both prices are below $300.",
        conditionMet: true,
      })
    );
    await runPromise;

    Assert.equal(
      monitor.history.at(-1).status,
      "success",
      "The run completes once the slow page loads"
    );
    const serializedRequest = JSON.stringify(request.args);
    Assert.ok(
      serializedRequest.includes("The price is $299"),
      "The page that loaded the first time reaches the model"
    );
    Assert.ok(
      serializedRequest.includes("The other price is $289"),
      "The page that loaded on its retry reaches the model"
    );

    Assert.equal(
      getPageContentSpy.callCount,
      2,
      "The pages are read once, then the one that timed out again"
    );
    const [[firstRead], [retry]] = getPageContentSpy.args;
    Assert.deepEqual(
      firstRead.url_list,
      [aliveUrl, slowPage.url],
      "The first read covers every watched page"
    );
    Assert.equal(
      firstRead.loadTimeoutMs,
      undefined,
      "The first read uses the default load timeout"
    );
    Assert.deepEqual(
      retry.url_list,
      [slowPage.url],
      "Only the page that timed out is read again"
    );
    Assert.equal(
      retry.loadTimeoutMs,
      RETRY_PAGE_LOAD_TIMEOUT_MS,
      "The retry gets the longer load timeout"
    );
  } finally {
    getPageContentSpy.restore();
    await new Promise(resolve => aliveServer.stop(resolve));
    await slowPage.cleanup();
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

/**
 * A page gets a single retry: when that times out too, the run fails as a
 * page timeout, after waiting out the longer timeout.
 */
add_task(async function test_page_timing_out_twice_fails_the_run() {
  const LOAD_TIMEOUT_MS = 300;
  const RETRY_LOAD_TIMEOUT_MS = 1500;
  const mockEngineManager = new MockEngineManager();
  const slowPage = serveSlowPage(
    `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `,
    {
      stalledLoads: Infinity,
      loadTimeoutMs: LOAD_TIMEOUT_MS,
      retryLoadTimeoutMs: RETRY_LOAD_TIMEOUT_MS,
    }
  );
  const getPageContentSpy = sinon.spy(GetPageContent, "getPageContent");

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([slowPage.url], {
      initialSnapshot: INITIAL_SNAPSHOT,
    });

    const start = ChromeUtils.now();
    await monitor.run({ manual: true });
    const elapsedMs = ChromeUtils.now() - start;

    const entry = monitor.history.at(-1);
    Assert.equal(entry.status, "error", "The run fails");
    Assert.equal(
      entry.errorCode,
      MONITOR_ERROR_CODES.PAGE_TIMEOUT,
      "A page that never loads records the page timeout error code"
    );
    Assert.equal(
      getPageContentSpy.callCount,
      2,
      "The page is retried only once"
    );
    Assert.greater(
      elapsedMs,
      LOAD_TIMEOUT_MS + RETRY_LOAD_TIMEOUT_MS,
      "The retry waited out the longer load timeout"
    );
  } finally {
    getPageContentSpy.restore();
    await slowPage.cleanup();
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

/**
 * A run is a page timeout only when every page timed out. Once one of them
 * loaded with nothing to read, the run fails as an extraction error.
 */
add_task(
  async function test_timeout_and_unreadable_page_record_content_error() {
    const mockEngineManager = new MockEngineManager();
    const { url: emptyUrl, server: emptyServer } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Empty Page</title>
      </head>
      <body></body>
    </html>
  `);
    const slowPage = serveSlowPage(
      `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `,
      { stalledLoads: Infinity, loadTimeoutMs: 300, retryLoadTimeoutMs: 300 }
    );

    try {
      await resetMonitorAgentForTesting();
      const monitor = makeStandaloneMonitor([emptyUrl, slowPage.url], {
        initialSnapshot: INITIAL_SNAPSHOT,
      });

      await monitor.run({ manual: true });

      Assert.equal(
        monitor.history.at(-1).errorCode,
        MONITOR_ERROR_CODES.CONTENT_EXTRACTION,
        "A run where not every page timed out records the extraction error code"
      );
    } finally {
      await new Promise(resolve => emptyServer.stop(resolve));
      await slowPage.cleanup();
      await mockEngineManager.cleanupMocks();
      await resetMonitorAgentForTesting();
    }
  }
);

/**
 * Only a timeout is retried: a page that loaded with nothing to read would
 * read the same way again.
 */
add_task(async function test_unreadable_page_is_not_retried() {
  const mockEngineManager = new MockEngineManager();
  const { url, server } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Empty Page</title>
      </head>
      <body></body>
    </html>
  `);
  const getPageContentSpy = sinon.spy(GetPageContent, "getPageContent");

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([url], {
      initialSnapshot: INITIAL_SNAPSHOT,
    });

    await monitor.run({ manual: true });

    Assert.equal(
      monitor.history.at(-1).errorCode,
      MONITOR_ERROR_CODES.CONTENT_EXTRACTION,
      "The unreadable page fails the run"
    );
    Assert.equal(
      getPageContentSpy.callCount,
      1,
      "A page that loaded is not read again"
    );
  } finally {
    getPageContentSpy.restore();
    await new Promise(resolve => server.stop(resolve));
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

/**
 * The retry never gets less time than the first attempt, even when the
 * headless timeout pref is longer than the retry's own timeout.
 */
add_task(async function test_retry_keeps_a_longer_pref_timeout() {
  const prefTimeoutMs = RETRY_PAGE_LOAD_TIMEOUT_MS + 20 * 1000;
  await SpecialPowers.pushPrefEnv({
    set: [["browser.ml.pageExtractor.headlessTimeoutMs", prefTimeoutMs]],
  });
  const mockEngineManager = new MockEngineManager();
  const slowPage = serveSlowPage(
    `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `,
    { stalledLoads: 1, loadTimeoutMs: 300 }
  );
  const getPageContentSpy = sinon.spy(GetPageContent, "getPageContent");

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([slowPage.url], {
      initialSnapshot: INITIAL_SNAPSHOT,
    });

    const runPromise = monitor.run({ manual: true });
    const { respond } = await mockEngineManager.captureRequest({
      purpose: PURPOSES.MONITOR,
    });
    respond(
      JSON.stringify({
        explanation: "The price is below $300.",
        conditionMet: true,
      })
    );
    await runPromise;

    Assert.equal(
      getPageContentSpy.callCount,
      2,
      "The page is read, then retried once"
    );
    Assert.equal(
      getPageContentSpy.args[1][0].loadTimeoutMs,
      prefTimeoutMs,
      "The retry gets the longer pref timeout"
    );
  } finally {
    getPageContentSpy.restore();
    await slowPage.cleanup();
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
    await SpecialPowers.popPrefEnv();
  }
});

/**
 * A monitor without a baseline captures one from the run's own read of the
 * pages, so a page that never loads is read once and retried once, not read
 * again for the check after the baseline failed.
 */
add_task(async function test_run_without_baseline_reads_pages_once() {
  const mockEngineManager = new MockEngineManager();
  const slowPage = serveSlowPage(
    `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `,
    { stalledLoads: Infinity, loadTimeoutMs: 300, retryLoadTimeoutMs: 300 }
  );
  const getPageContentSpy = sinon.spy(GetPageContent, "getPageContent");

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([slowPage.url]);

    await monitor.run({ manual: true });

    Assert.equal(
      monitor.history.at(-1).errorCode,
      MONITOR_ERROR_CODES.PAGE_TIMEOUT,
      "The baseline's failed read fails the run as a page timeout"
    );
    Assert.equal(
      getPageContentSpy.callCount,
      2,
      "The pages are read once and retried once"
    );
  } finally {
    getPageContentSpy.restore();
    await slowPage.cleanup();
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

/**
 * MLPA subcodes must reach history and storage so the UI can explain why a
 * check failed, even when different failures share the same HTTP status.
 */
add_task(async function test_mlpa_error_codes_reach_history() {
  const mockEngineManager = new MockEngineManager();

  const { url, server } = serveHTML(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Product Page</title>
      </head>
      <body>
        <div>The price is $299</div>
      </body>
    </html>
  `);

  try {
    await resetMonitorAgentForTesting();
    const monitor = makeStandaloneMonitor([url]);
    const cases = [
      [429, 1, MONITOR_ERROR_CODES.BUDGET_EXCEEDED],
      [429, 2, MONITOR_ERROR_CODES.RATE_LIMIT],
      [413, 3, MONITOR_ERROR_CODES.REQUEST_TOO_LARGE],
      [403, 4, MONITOR_ERROR_CODES.MAX_USERS],
      [429, 5, MONITOR_ERROR_CODES.UPSTREAM_RATE_LIMIT],
      [429, 6, MONITOR_ERROR_CODES.FASTLY_RATE_LIMIT],
      [406, 7, MONITOR_ERROR_CODES.REQUEST_BLOCKED],
      [400, 8, MONITOR_ERROR_CODES.INVALID_MODEL],
      [400, 9, MONITOR_ERROR_CODES.INVALID_REQUEST],
      [429, 10, MONITOR_ERROR_CODES.GLOBAL_BUDGET_EXCEEDED],
      [500, 10, MONITOR_ERROR_CODES.GLOBAL_BUDGET_EXCEEDED],
      [429, 11, MONITOR_ERROR_CODES.GUEST_BUDGET_EXCEEDED],
      [403, 12, MONITOR_ERROR_CODES.MAX_GUESTS],
      [429, 99, MONITOR_ERROR_CODES.MODEL],
      [406, undefined, MONITOR_ERROR_CODES.REQUEST_BLOCKED],
      [403, 1, MONITOR_ERROR_CODES.AUTH],
      [429, 8, MONITOR_ERROR_CODES.MODEL],
      [undefined, undefined, MONITOR_ERROR_CODES.MODEL],
    ];

    for (const [status, code, expected] of cases) {
      const runPromise = monitor.run({ manual: true });
      const { reject } = await mockEngineManager.captureRequest({
        purpose: PURPOSES.MONITOR,
      });
      reject(
        Object.assign(new Error(`${status ?? 429} status code`), {
          status,
          error: code,
        })
      );
      await runPromise;

      const entry = monitor.history.at(-1);
      Assert.equal(entry.status, "error", "The rejected run is an error");
      Assert.equal(
        entry.errorCode,
        expected,
        `HTTP ${status} with subcode ${code} records ${expected}`
      );
      await MonitorStore.saveMonitor(monitor.toSerializable());
      const saved = (await MonitorStore.listMonitors()).find(
        item => item.id === monitor.id
      );
      Assert.equal(
        Monitor.fromJSON(saved).history.at(-1).errorCode,
        expected,
        "The error code survives saving and restoring the monitor"
      );
    }
  } finally {
    await new Promise(resolve => server.stop(resolve));
    await mockEngineManager.cleanupMocks();
    await resetMonitorAgentForTesting();
  }
});

add_task(async function test_error_code_persists_and_validates() {
  await resetMonitorAgentForTesting();

  const monitor = {
    id: "monitor-error-code",
    title: "Price check",
    monitorPrompt: "Tell me when the price drops",
    watchUrls: ["https://example.com/product"],
    schedule: { type: "interval", hours: 6 },
    enabled: true,
    runCount: 0,
    createdAt: "2026-06-23T12:00:00.000Z",
    updatedAt: "2026-06-23T12:00:00.000Z",
    lastRunTime: "2026-06-23T12:00:00.000Z",
    nextRunTime: "2026-06-23T18:00:00.000Z",
    activeSince: "2026-06-23T12:00:00.000Z",
    lastMatchAt: null,
    expiry: null,
    history: [
      {
        id: "history-error",
        checkedAt: "2026-06-23T13:00:00.000Z",
        status: "error",
        resultExplanation: "The page did not load in time.",
        conditionMet: false,
        errorCode: "timeout",
      },
    ],
    initialSnapshot: null,
  };
  await MonitorStore.saveMonitor(monitor);

  Assert.deepEqual(
    await MonitorStore.listMonitors(),
    [monitor],
    "The history error code round-trips through the store"
  );

  await Assert.rejects(
    MonitorStore.saveMonitor({
      ...monitor,
      id: "monitor-bogus-code",
      history: [{ ...monitor.history[0], errorCode: "made_up_code" }],
    }),
    /Monitor history error code is invalid/,
    "Unknown error codes are rejected on save"
  );

  await resetMonitorAgentForTesting();
});

add_task(async function test_interrupted_run_normalized_with_code_on_load() {
  await resetMonitorAgentForTesting();

  await MonitorStore.saveMonitor({
    id: "monitor-interrupted",
    title: "Price check",
    monitorPrompt: "Tell me when the price drops",
    watchUrls: ["https://example.com/product"],
    schedule: { type: "interval", hours: 6 },
    enabled: true,
    createdAt: "2026-06-23T12:00:00.000Z",
    updatedAt: "2026-06-23T12:00:00.000Z",
    lastRunTime: "2026-06-23T12:00:00.000Z",
    nextRunTime: "2026-06-23T18:00:00.000Z",
    history: [
      {
        id: "history-running",
        checkedAt: "2026-06-23T13:00:00.000Z",
        status: "running",
        resultExplanation: "",
        conditionMet: false,
      },
    ],
  });
  MonitorAgent._unloadForTesting();

  const [loaded] = await MonitorAgent.listMonitors();
  Assert.equal(
    loaded.history[0].status,
    "error",
    "A stale running entry is reconciled to an error on load"
  );
  Assert.equal(
    loaded.history[0].errorCode,
    MONITOR_ERROR_CODES.INTERRUPTED,
    "The reconciled entry records the interrupted error code"
  );

  await resetMonitorAgentForTesting();
});
