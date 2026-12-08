/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* global NetUtil */

const BLOCK_MS = 2000;

let shouldQuit = false;

function run_test() {
  do_timeout(100, function keepAlive() {
    if (!shouldQuit) {
      do_timeout(100, keepAlive);
    }
  });
}

function makeRequest(uri) {
  let channel = NetUtil.newChannel({
    uri,
    loadUsingSystemPrincipal: true,
  });
  let received = 0;
  channel.asyncOpen({
    QueryInterface: ChromeUtils.generateQI(["nsIStreamListener"]),
    onStartRequest() {},
    onDataAvailable(request, stream, offset, count) {
      if (!received) {
        let start = Date.now();
        while (Date.now() - start < BLOCK_MS) {
          // Block the main thread so the child credits nothing back to the
          // parent while the parent keeps receiving data.
        }
      }
      NetUtil.readInputStreamToString(stream, count);
      received += count;
    },
    onStopRequest(request, status) {
      Assert.equal(status, Cr.NS_OK);
      do_send_remote_message("done", received);
    },
  });
}

function finish() {
  shouldQuit = true;
}
