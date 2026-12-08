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
const CHUNK_COUNT = 64;

let httpserver;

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
  do_get_profile();
  Services.fog.initializeFOG();
  Services.fog.testResetFOG();

  httpserver = new HttpServer();
  httpserver.registerPathHandler("/stream", handler);
  httpserver.start(-1);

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
    sendCommand(
      `makeRequest("http://localhost:${httpserver.identity.primaryPort}/stream");`
    );
  });
}
