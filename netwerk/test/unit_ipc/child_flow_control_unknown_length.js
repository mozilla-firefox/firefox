/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* global NetUtil */

const SIGNAL_TIMEOUT_MS = 20000;

let shouldQuit = false;

function run_test() {
  do_timeout(100, function keepAlive() {
    if (!shouldQuit) {
      do_timeout(100, keepAlive);
    }
  });
}

// signalPath is created by the parent once it has sent a full send window.
function makeRequest(uri, signalPath) {
  let signalFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  signalFile.initWithPath(signalPath);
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
        while (!signalFile.exists() && Date.now() - start < SIGNAL_TIMEOUT_MS) {
          // Block the main thread so the child credits nothing back to the
          // parent until the parent has sent a full send window.
        }
        Assert.ok(signalFile.exists(), "Parent sent a full send window");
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
