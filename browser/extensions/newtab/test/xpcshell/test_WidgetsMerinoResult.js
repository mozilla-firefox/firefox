/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  merinoClientResult:
    "resource://newtab/lib/Widgets/WidgetsMerinoResult.sys.mjs",
  recordWidgetsMerinoResult:
    "resource://newtab/lib/Widgets/WidgetsMerinoResult.sys.mjs",
});

function getCounts(key) {
  let { [key]: counts = {}, ...others } = getWidgetsMerinoResults([key]);
  Assert.deepEqual(others, {}, `${key} is one of the metric's keys`);
  return counts;
}

add_setup(() => {
  do_get_profile();
  Services.fog.initializeFOG();
});

add_task(function test_recordWidgetsMerinoResult_categories() {
  const cases = [
    { result: { status: "timeout", httpStatus: null }, expected: "timeout" },
    { result: { status: "http_error", httpStatus: 404 }, expected: "http_4xx" },
    { result: { status: "http_error", httpStatus: 503 }, expected: "http_5xx" },
    {
      result: { status: "http_error", httpStatus: 302 },
      expected: "network_error",
    },
    { result: { status: "http_error" }, expected: "network_error" },
  ];

  for (let { result, expected } of cases) {
    Services.fog.testResetFOG();

    recordWidgetsMerinoResult("weather_report", result);

    Assert.deepEqual(
      getCounts("weather_report"),
      { [expected]: 1 },
      `${JSON.stringify(result)} counts as ${expected}`
    );
  }
});

add_task(function test_recordWidgetsMerinoResult_usable() {
  Services.fog.testResetFOG();
  recordWidgetsMerinoResult("picture_of_the_day", { status: "success" }, false);
  recordWidgetsMerinoResult("picture_of_the_day", { status: "timeout" }, false);
  Assert.deepEqual(
    getCounts("picture_of_the_day"),
    { no_suggestion: 1, timeout: 1 },
    "A success the widget couldn't use counts as no_suggestion, a failure as what it is"
  );

  Services.fog.testResetFOG();
  recordWidgetsMerinoResult("picture_of_the_day", { status: null });
  recordWidgetsMerinoResult("picture_of_the_day", {});
  Assert.deepEqual(
    getCounts("picture_of_the_day"),
    {},
    "Nothing is counted when no request was sent"
  );
});

add_task(function test_merinoClientResult() {
  Assert.deepEqual(
    merinoClientResult({
      lastFetchStatus: "success",
      lastFetchHttpStatus: 200,
    }),
    { status: "success", httpStatus: 200 }
  );
  Assert.deepEqual(
    merinoClientResult({ lastFetchStatus: "success" }),
    {},
    "A client from before 164 isn't read"
  );
});
