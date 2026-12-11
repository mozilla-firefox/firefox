/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests if copying a request's response works.
 */

add_task(async function () {
  const { tab, monitor } = await initNetMonitor(
    CONTENT_TYPE_WITHOUT_CACHE_URL,
    { requestCount: 1 }
  );
  info("Starting test... ");

  const EXPECTED_RESULT = '{ "greeting": "Hello JSON!" }';

  const { document } = monitor.panelWin;

  // Execute requests.
  await performRequests(monitor, tab, CONTENT_TYPE_WITHOUT_CACHE_REQUESTS);

  clickOnRequestRow(document.querySelectorAll(".request-list-item")[3]);
  EventUtils.sendMouseEvent(
    { type: "contextmenu" },
    document.querySelectorAll(".request-list-item")[3]
  );

  await waitForClipboardPromise(async function setup() {
    await selectContextMenuItem(
      monitor,
      "request-list-context-copy-response-text"
    );
  }, EXPECTED_RESULT);

  await waitForClipboardPromise(async function setup() {
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[3]
    );
    await selectContextMenuItem(
      monitor,
      "request-list-context-copy-response-b64"
    );
  }, "eyAiZ3JlZXRpbmciOiAiSGVsbG8gSlNPTiEiIH0=");

  await waitForClipboardPromise(async function setup() {
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[3]
    );
    await selectContextMenuItem(
      monitor,
      "request-list-context-copy-response-hex"
    );
  }, "7b20226772656574696e67223a202248656c6c6f204a534f4e2122207d");

  await teardown(monitor);
});
