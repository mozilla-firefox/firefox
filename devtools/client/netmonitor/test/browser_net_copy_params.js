/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests whether copying a request item's parameters works.
 */

add_task(async function () {
  const { tab, monitor } = await initNetMonitor(PARAMS_URL, {
    requestCount: 1,
  });
  info("Starting test... ");

  const { document, store, windowRequire } = monitor.panelWin;
  const Actions = windowRequire("devtools/client/netmonitor/src/actions/index");

  store.dispatch(Actions.batchEnable(false));

  // Execute requests.
  await performRequests(monitor, tab, 14);

  await testCopyUrlParamsHidden(0, false);
  await testCopyUrlParams(0, "a");
  await testCopyPostDataHidden(0, false);
  await testCopyPostData(0, '{ "foo": "bar" }');
  await testCopyEncodedPostData(
    0,
    "request-list-context-copy-post-data-b64",
    "eyAiZm9vIjogImJhciIgfQ=="
  );
  await testCopyEncodedPostData(
    0,
    "request-list-context-copy-post-data-hex",
    "7b2022666f6f223a202262617222207d"
  );
  await testCopyEncodedPostData(
    13,
    "request-list-context-copy-post-data-b64",
    "Y2Fmw6k="
  );
  await testCopyPostData(13, "café");
  await testCopyEncodedPostData(
    13,
    "request-list-context-copy-post-data-hex",
    "636166c3a9"
  );

  await testCopyUrlParamsHidden(1, false);
  await testCopyUrlParams(1, "a=b");
  await testCopyPostDataHidden(1, false);
  await testCopyPostData(1, '{ "foo": "bar" }');

  await testCopyUrlParamsHidden(2, false);
  await testCopyUrlParams(2, "a=b");
  await testCopyPostDataHidden(2, false);
  await testCopyPostData(2, "foo=bar=123=xyz");

  await testCopyUrlParamsHidden(3, false);
  await testCopyUrlParams(3, "a");
  await testCopyPostDataHidden(3, false);
  await testCopyPostData(3, '{ "foo": "bar" }');

  await testCopyUrlParamsHidden(4, false);
  await testCopyUrlParams(4, "a=b");
  await testCopyPostDataHidden(4, false);
  await testCopyPostData(4, '{ "foo": "bar" }');

  await testCopyUrlParamsHidden(5, false);
  await testCopyUrlParams(5, "a=b");
  await testCopyPostDataHidden(5, false);
  await testCopyPostData(5, "?foo=bar");
  await testCopyRequestDataLabel(5, "POST");

  await testCopyUrlParamsHidden(6, true);
  await testCopyPostDataHidden(6, true);

  await testCopyPostDataHidden(7, false);
  await testCopyRequestDataLabel(7, "PATCH");

  await testCopyPostDataHidden(8, false);
  await testCopyRequestDataLabel(8, "PUT");

  return teardown(monitor);

  async function testCopyUrlParamsHidden(index, hidden) {
    clickOnRequestRow(document.querySelectorAll(".request-list-item")[index]);
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[index]
    );

    is(
      !!getContextMenuItem(monitor, "request-list-context-copy-url-params"),
      !hidden,
      'The "Copy URL Parameters" context menu item should' +
        (hidden ? " " : " not ") +
        "be hidden."
    );
  }

  async function testCopyUrlParams(index, queryString) {
    clickOnRequestRow(document.querySelectorAll(".request-list-item")[index]);
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[index]
    );
    await waitForClipboardPromise(async function setup() {
      await selectContextMenuItem(
        monitor,
        "request-list-context-copy-url-params"
      );
    }, queryString);
    ok(true, "The url query string copied from the selected item is correct.");
  }

  async function testCopyPostDataHidden(index, hidden) {
    clickOnRequestRow(document.querySelectorAll(".request-list-item")[index]);
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[index]
    );
    is(
      !!getContextMenuItem(monitor, "request-list-context-copy-post-data"),
      !hidden,
      'The "Copy POST Data" context menu item should' +
        (hidden ? " " : " not ") +
        "be hidden."
    );
  }

  async function testCopyRequestDataLabel(index, method) {
    clickOnRequestRow(document.querySelectorAll(".request-list-item")[index]);
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[index]
    );
    const copyPostDataNode = getContextMenuItem(
      monitor,
      "request-list-context-copy-post-data"
    );
    await waitFor(() => copyPostDataNode.hasAttribute("label"));
    is(
      copyPostDataNode.getAttribute("label"),
      "Copy " + method + " Data",
      'The "Copy Data" context menu item should have label - Copy ' +
        method +
        " Data"
    );
  }

  async function testCopyPostData(index, postData) {
    // Wait for formDataSections and requestPostData state are ready in redux store
    // since copyPostData API needs to read these state.
    await waitUntil(() => {
      const { requests } = store.getState().requests;
      const request = requests[index];
      return request && request.formDataSections && request.requestPostData;
    });
    clickOnRequestRow(document.querySelectorAll(".request-list-item")[index]);
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[index]
    );
    await waitForClipboardPromise(async function setup() {
      await selectContextMenuItem(
        monitor,
        "request-list-context-copy-post-data-text"
      );
    }, postData);
    ok(true, "The post data string copied from the selected item is correct.");
  }

  async function testCopyEncodedPostData(index, itemId, expected) {
    clickOnRequestRow(document.querySelectorAll(".request-list-item")[index]);
    EventUtils.sendMouseEvent(
      { type: "contextmenu" },
      document.querySelectorAll(".request-list-item")[index]
    );
    await waitForClipboardPromise(async function setup() {
      await selectContextMenuItem(monitor, itemId);
    }, expected);
    ok(true, "The encoded post data copied from the selected item is correct.");
  }
});
