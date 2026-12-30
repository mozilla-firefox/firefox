/**
 * Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);
const { QuotaUtils } = ChromeUtils.importESModule(
  "resource://testing-common/dom/quota/test/modules/QuotaUtils.sys.mjs"
);

// This is a list of all extra keys that are exposed to telemetry. Please only
// add things to this list with great care and proper code review from relevant
// module owner/peers and proper data review from data stewards.
const allowedExtraKeys = [
  "context",
  "frame_id",
  "process_id",
  "result",
  "seq",
  "severity",
  "source_file",
  "source_line",
  "stack_id",
];

const originSchemes = [
  "http",
  "https",
  "ftp",
  "ws",
  "wss",
  "gopher",
  "blob",
  "file",
  "data",
];

const testcases = [
  // Test temporary storage initialization with and without a broken origin
  // directory.
  {
    async setup(expectedInitResult) {
      Services.prefs.setBoolPref("dom.quotaManager.loadQuotaFromCache", false);

      let request = init();
      await requestFinished(request);

      request = initTemporaryStorage();
      await requestFinished(request);

      request = initTemporaryOrigin(
        "default",
        getPrincipal("https://example.com")
      );
      await requestFinished(request);

      const usageFile = getRelativeFile(
        "storage/default/https+++example.com/ls/usage"
      );

      if (!expectedInitResult) {
        usageFile.create(Ci.nsIFile.DIRECTORY_TYPE, 0o755);
      } else {
        usageFile.create(Ci.nsIFile.NORMAL_FILE_TYPE, 0o666);
      }

      // XXX It would be nice to have a method which shuts down temporary
      // storage only. Now we have to shut down entire storage (including
      // temporary storage) and then initialize storage again.
      request = reset();
      await requestFinished(request);

      QuotaUtils.markCachedOriginsDirty();

      request = init();
      await requestFinished(request);
    },
    initFunction: initTemporaryStorage,
    getExpectedNumberOfEvents() {
      if (AppConstants.NIGHTLY_BUILD) {
        return {
          initFailure: 12,
          initSuccess: 0,
        };
      }

      if (AppConstants.DEBUG) {
        return {
          initFailure: 17,
          initSuccess: 0,
        };
      }

      return {
        initFailure: 0,
        initSuccess: 0,
      };
    },
    async cleanup() {
      const request = clear();
      await requestFinished(request);

      Services.prefs.setBoolPref("dom.quotaManager.loadQuotaFromCache", true);
    },
  },
];

function verifyEvents(expectedNumberOfEvents) {
  const events = Glean.domQuotaTry.errorStep.testGetValue() ?? [];

  is(
    events.length,
    expectedNumberOfEvents,
    "The number of events must match the expected number of events"
  );

  for (const event of events) {
    for (const extraKey in event.extra) {
      ok(
        allowedExtraKeys.includes(extraKey),
        `The extra key ${extraKey} must be in the allow list`
      );

      const extraValue = event.extra[extraKey];

      // These are extra paranoia checks to ensure extra values don't contain
      // origin like strings.
      for (const suffix of ["://", "+++"]) {
        ok(
          originSchemes.every(
            originScheme => !extraValue.includes(originScheme + suffix)
          ),
          `The extra value ${extraValue} must not contain origin like strings`
        );
      }
    }
  }
}

async function testSteps() {
  Services.fog.initializeFOG();

  for (const testcase of testcases) {
    for (const expectedInitResult of [false, true]) {
      // Clear all events.
      Services.fog.testResetFOG();

      info(
        `Verifying the events when the initialization ` +
          `${expectedInitResult ? "succeeds" : "fails"}`
      );

      await testcase.setup(expectedInitResult);

      const msg = `Should ${expectedInitResult ? "not " : ""} have thrown`;

      let request = testcase.initFunction();
      try {
        await requestFinished(request);
        ok(expectedInitResult, msg);
      } catch (ex) {
        ok(!expectedInitResult, msg);
      }

      const expectedNumberOfEventsObject = testcase.getExpectedNumberOfEvents
        ? testcase.getExpectedNumberOfEvents()
        : testcase.expectedNumberOfEvents;

      const expectedNumberOfEvents = expectedInitResult
        ? expectedNumberOfEventsObject.initSuccess
        : expectedNumberOfEventsObject.initFailure;

      verifyEvents(expectedNumberOfEvents);

      await testcase.cleanup();
    }
  }
}
