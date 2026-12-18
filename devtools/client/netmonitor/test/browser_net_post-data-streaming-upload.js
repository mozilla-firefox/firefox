/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests that a fetch() streaming upload (ReadableStream body) reaches the
 * server whole while the network monitor is open, with and without throttling,
 * and that no request payload is shown for it, since it can't be read without
 * consuming it.
 */

const { NodeHTTP2Server } = ChromeUtils.importESModule(
  "resource://testing-common/NodeServer.sys.mjs"
);

const BODY_CHUNKS = ["a".repeat(4096), "b".repeat(4096), "c".repeat(4096)];

// With `prefilled`, the whole body is enqueued upfront, so it is already
// waiting in the upload pipe when the request starts. Otherwise each chunk is
// produced from pull() while the request is in flight.
function pageHandler(req, resp) {
  resp.writeHead(200, { "Content-Type": "text/html" });
  resp.end(`<!DOCTYPE html>
    <script>
      function upload(chunks, prefilled) {
        let i = 0;
        const encoder = new TextEncoder();
        const body = new ReadableStream(
          prefilled
            ? {
                start(controller) {
                  for (const chunk of chunks) {
                    controller.enqueue(encoder.encode(chunk));
                  }
                  controller.close();
                },
              }
            : {
                async pull(controller) {
                  await Promise.resolve();
                  if (i >= chunks.length) {
                    controller.close();
                    return;
                  }
                  controller.enqueue(encoder.encode(chunks[i++]));
                },
              }
        );
        return fetch("/echo", { method: "POST", body, duplex: "half" }).then(
          resp => resp.text()
        );
      }
    </script>`);
}

function echoHandler(req, resp) {
  const chunks = [];
  req.on("data", c => chunks.push(c));
  req.on("end", () => {
    resp.writeHead(200, { "Content-Type": "text/plain" });
    // eslint-disable-next-line no-undef
    resp.end(Buffer.concat(chunks));
  });
}

let gServer;

add_setup(async function () {
  await pushPref("dom.fetch.streaming_upload", true);
  await pushPref("network.proxy.allow_hijacking_localhost", false);

  gServer = new NodeHTTP2Server();
  await gServer.start();
  registerCleanupFunction(() => gServer.stop());
  await gServer.registerPathHandler("/", pageHandler);
  await gServer.registerPathHandler("/echo", echoHandler);
});

add_task(async function test_streaming_upload() {
  await checkStreamingUpload({ throttled: false, prefilled: false });
  await checkStreamingUpload({ throttled: false, prefilled: true });
});

add_task(async function test_streaming_upload_throttled() {
  await checkStreamingUpload({ throttled: true, prefilled: false });
  await checkStreamingUpload({ throttled: true, prefilled: true });
});

async function checkStreamingUpload({ throttled, prefilled }) {
  info(`Starting test... (throttled = ${throttled}, prefilled = ${prefilled})`);
  const { tab, monitor } = await initNetMonitor(`${gServer.origin()}/`, {
    requestCount: 1,
  });

  const { document, store, windowRequire, connector } = monitor.panelWin;
  const Actions = windowRequire("devtools/client/netmonitor/src/actions/index");
  store.dispatch(Actions.batchEnable(false));

  if (throttled) {
    await connector.updateNetworkThrottling(true, {
      latency: 0,
      download: 1024 * 1024,
      upload: 1024 * 1024,
    });
  }

  const wait = waitForNetworkEvents(monitor, 1);
  const received = await SpecialPowers.spawn(
    tab.linkedBrowser,
    [BODY_CHUNKS, prefilled],
    (chunks, _prefilled) => {
      const win = content.wrappedJSObject;
      return win.upload(Cu.cloneInto(chunks, win), _prefilled);
    }
  );
  await wait;

  is(received, BODY_CHUNKS.join(""), "The server received the whole body");

  const requestItem = document.querySelector(".request-list-item");
  is(
    requestItem.querySelector(".requests-list-method").textContent,
    "POST",
    "The upload is listed"
  );
  clickOnRequestRow(requestItem);

  const waitForEmptyNotice = waitForDOM(
    document,
    "#request-panel .empty-notice"
  );
  clickOnSidebarTab(document, "request");
  const [emptyNotice] = await waitForEmptyNotice;
  is(
    emptyNotice.textContent,
    L10N.getStr("paramsNoPayloadText"),
    "No request payload is shown for the streaming upload"
  );

  await teardown(monitor);
}
