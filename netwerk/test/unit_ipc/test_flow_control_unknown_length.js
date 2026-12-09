/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);

/*
 * Test that e10s flow control suspends the parent channel when the child is
 * slow to consume a response that has no Content-Length.
 */

const CHUNK_SIZE = 64 * 1024;
const CHUNK_COUNT = 32;

let httpserver;
let signalFile;

// Counts the bytes the parent channel delivers to HttpChannelParent, and
// creates signalFile once a full send window has gone to the child. With flow
// control the parent has suspended the channel by then.
const responseObserver = {
  observe(subject) {
    let channel = subject.QueryInterface(Ci.nsIHttpChannel);
    if (!channel.URI.spec.endsWith("/stream")) {
      return;
    }
    Services.obs.removeObserver(responseObserver, "http-on-examine-response");
    let windowBytes =
      Services.prefs.getIntPref("network.http.send_window_size") * 1024;
    let received = 0;
    let originalListener;
    originalListener = channel
      .QueryInterface(Ci.nsITraceableChannel)
      .setNewListener({
        QueryInterface: ChromeUtils.generateQI(["nsIStreamListener"]),
        onStartRequest(request) {
          originalListener.onStartRequest(request);
        },
        onDataAvailable(request, stream, offset, count) {
          originalListener.onDataAvailable(request, stream, offset, count);
          received += count;
          if (received >= windowBytes && !signalFile.exists()) {
            signalFile.create(Ci.nsIFile.NORMAL_FILE_TYPE, 0o644);
          }
        },
        onStopRequest(request, status) {
          originalListener.onStopRequest(request, status);
        },
      });
  },
};

function handler(metadata, response) {
  response.setStatusLine(metadata.httpVersion, 200, "OK");
  response.setHeader("Content-Type", "application/octet-stream", false);
  response.setHeader("Cache-Control", "no-store", false);
  response.processAsync();
  let chunk = "a".repeat(CHUNK_SIZE);
  for (let i = 0; i < CHUNK_COUNT; i++) {
    response.bodyOutputStream.write(chunk, chunk.length);
  }
  response.finish();
}

function run_test() {
  signalFile = do_get_profile();
  signalFile.append("flow_control_signal");
  Services.fog.initializeFOG();
  Services.fog.testResetFOG();

  httpserver = new HttpServer();
  httpserver.registerPathHandler("/stream", handler);
  httpserver.start(-1);

  Services.obs.addObserver(responseObserver, "http-on-examine-response");

  run_test_in_child("child_flow_control_unknown_length.js", () => {
    do_await_remote_message("done").then(bytes => {
      Assert.equal(
        Number(bytes),
        CHUNK_SIZE * CHUNK_COUNT,
        "Child received the whole response"
      );
      Assert.equal(
        Glean.network.backPressureSuspensionRate.SuspendedLocal.testGetValue(),
        1,
        "Parent channel was suspended by back pressure"
      );
      sendCommand("finish();", () => httpserver.stop(do_test_finished));
    });
    let uri = `http://localhost:${httpserver.identity.primaryPort}/stream`;
    sendCommand(
      `makeRequest(${JSON.stringify(uri)}, ${JSON.stringify(signalFile.path)});`
    );
  });
}
