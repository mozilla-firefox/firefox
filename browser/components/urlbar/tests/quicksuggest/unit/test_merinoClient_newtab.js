/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Tests the New Tab APIs in merino client.

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  MerinoClient: "moz-src:///browser/components/urlbar/MerinoClient.sys.mjs",
});

// Set the `merino.timeoutMs` pref to a large value so that the client will not
// inadvertently time out during fetches, as in test_merinoClient.js. Tasks that
// specifically test timeouts set a shorter value for their duration.
const TEST_TIMEOUT_MS = 30000;

add_setup(async () => {
  // Start the server first: MerinoTestUtils sets its own timeout when it's
  // initialized, which happens on first use.
  await MerinoTestUtils.server.start();
  UrlbarPrefs.set("merino.timeoutMs", TEST_TIMEOUT_MS);
  registerCleanupFunction(() => {
    UrlbarPrefs.clear("merino.timeoutMs");
  });
});

add_task(async function fetchPictureOfTheDay() {
  MerinoTestUtils.server.reset();
  MerinoTestUtils.server.response.body = { title: "Picture" };

  let merino = new MerinoClient("test");
  let result = await merino.fetchPictureOfTheDay({
    source: "newtab",
    endpointUrl: MerinoTestUtils.server.url.toString(),
    acceptLanguage: "fr",
  });

  Assert.deepEqual(result, {
    data: { title: "Picture" },
    error: null,
    status: "success",
    httpStatus: 200,
  });
  let [request] = MerinoTestUtils.server.requests;
  let params = new URLSearchParams(request.queryString);
  Assert.equal(params.get("source"), "newtab");
  Assert.equal(request.getHeader("Accept-Language"), "fr");
});

add_task(async function fetchFramedWidgets() {
  MerinoTestUtils.server.reset();
  MerinoTestUtils.server.response.body = { widgets: [] };

  let merino = new MerinoClient("test");
  let result = await merino.fetchFramedWidgets({
    source: "newtab",
    endpointUrl: MerinoTestUtils.server.url.toString(),
    locale: "fr",
  });

  Assert.deepEqual(result, {
    data: { widgets: [] },
    error: null,
    status: "success",
    httpStatus: 200,
  });
  let [request] = MerinoTestUtils.server.requests;
  let params = new URLSearchParams(request.queryString);
  Assert.equal(params.get("source"), "newtab");
  Assert.equal(params.get("locale"), "fr");
  Assert.equal(request.getHeader("Accept-Language"), "fr");
});

add_task(async function errors() {
  let merino = new MerinoClient("test");
  let endpointUrl = MerinoTestUtils.server.url.toString();
  let noRequest = { data: null, status: null, httpStatus: null };

  for (let method of ["fetchPictureOfTheDay", "fetchFramedWidgets"]) {
    Assert.deepEqual(
      await merino[method]({ endpointUrl: "" }),
      { ...noRequest, error: null },
      `${method}: no endpoint`
    );
    Assert.deepEqual(
      await merino[method]({ endpointUrl: "not a url" }),
      { ...noRequest, error: "invalid_url" },
      `${method}: invalid endpoint`
    );

    MerinoTestUtils.server.response = { status: 500 };
    Assert.deepEqual(
      await merino[method]({ endpointUrl }),
      {
        data: null,
        error: "load_error",
        status: "http_error",
        httpStatus: 500,
      },
      `${method}: HTTP error`
    );

    MerinoTestUtils.server.response = {
      status: 200,
      contentType: "text/plain",
      body: "not json",
    };
    Assert.deepEqual(
      await merino[method]({ endpointUrl }),
      {
        data: null,
        error: "load_error",
        status: "no_suggestion",
        httpStatus: 200,
      },
      `${method}: unreadable response`
    );

    Assert.deepEqual(
      await merino[method]({
        endpointUrl: "http://localhost/valid-but-unreachable-url",
      }),
      {
        data: null,
        error: "load_error",
        status: "network_error",
        httpStatus: null,
      },
      `${method}: network error`
    );
  }

  MerinoTestUtils.server.reset();
});

// A request is aborted when the timeout the caller passes elapses.
add_task(async function timeout() {
  let merino = new MerinoClient("test");
  let endpointUrl = MerinoTestUtils.server.url.toString();

  for (let method of ["fetchPictureOfTheDay", "fetchFramedWidgets"]) {
    MerinoTestUtils.server.response = { body: { widgets: [] }, delay: 400 };

    Assert.deepEqual(
      await merino[method]({ endpointUrl, timeoutMs: 50 }),
      { data: null, error: "load_error", status: "timeout", httpStatus: null },
      `${method}: the request is aborted when the timeout elapses`
    );
  }

  MerinoTestUtils.server.reset();
});

// Without a timeout from the caller, the `merino.timeoutMs` pref is used, as in
// fetch().
add_task(async function timeout_default() {
  UrlbarPrefs.set("merino.timeoutMs", 50);
  let merino = new MerinoClient("test");
  let endpointUrl = MerinoTestUtils.server.url.toString();

  for (let method of ["fetchPictureOfTheDay", "fetchFramedWidgets"]) {
    MerinoTestUtils.server.response = { body: { widgets: [] }, delay: 400 };

    Assert.deepEqual(
      await merino[method]({ endpointUrl }),
      { data: null, error: "load_error", status: "timeout", httpStatus: null },
      `${method}: the request is aborted when the pref's timeout elapses`
    );
  }

  UrlbarPrefs.set("merino.timeoutMs", TEST_TIMEOUT_MS);
  MerinoTestUtils.server.reset();
});
