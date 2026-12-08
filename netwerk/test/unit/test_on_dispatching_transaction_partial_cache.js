// Tests canceling from http-on-dispatching-transaction the range request a
// concurrent cache reader sends when the cache write was interrupted.
// Based on test_cache2-29c-concurrent_read_half-interrupted.js.
"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);

// need something bigger than 1024 bytes
const responseBody = "0123456789abcdef".repeat(128);

function contentHandler(metadata, response) {
  response.setHeader("Content-Type", "text/plain");
  response.setHeader("ETag", "Just testing");
  response.setHeader("Cache-Control", "max-age=99999");
  response.setHeader("Accept-Ranges", "bytes");
  response.setHeader("Content-Length", "" + responseBody.length);
  if (metadata.hasHeader("If-Range")) {
    response.setStatusLine(metadata.httpVersion, 206, "Partial Content");
    let len = responseBody.length;
    response.setHeader("Content-Range", "0-" + (len - 1) + "/" + len);
  }
  response.bodyOutputStream.write(responseBody, responseBody.length);
}

function makeChan(url) {
  return NetUtil.newChannel({ uri: url, loadUsingSystemPrincipal: true });
}

add_task(async function test_cancel_range_request() {
  Assert.greater(responseBody.length, 1024);
  do_get_profile();
  Services.prefs.setIntPref("browser.cache.disk.max_entry_size", 1);

  let httpServer = new HttpServer();
  httpServer.registerPathHandler("/content", contentHandler);
  httpServer.start(-1);
  registerCleanupFunction(async () => {
    Services.prefs.clearUserPref("browser.cache.disk.max_entry_size");
    await httpServer.stop();
  });

  await Cc["@mozilla.org/network/protocol;1?name=http"]
    .getService(Ci.nsIHttpProtocolHandler)
    .EnsureHSTSDataReady();

  const url = `http://localhost:${httpServer.identity.primaryPort}/content`;
  let chan1 = makeChan(url);
  let chan2 = makeChan(url);

  let notified = false;
  let observer = {
    observe(subject) {
      if (subject != chan2) {
        return;
      }
      let range = "";
      try {
        range = subject
          .QueryInterface(Ci.nsIHttpChannel)
          .getRequestHeader("Range");
      } catch (e) {}
      ok(range, "chan2 is dispatched as a range request");
      notified = true;
      subject.cancel(Cr.NS_ERROR_ABORT);
    },
  };
  Services.obs.addObserver(observer, "http-on-dispatching-transaction");

  let first = new Promise(resolve => {
    chan1.asyncOpen(new SimpleChannelListener((req, buf) => resolve(buf)));
  });
  let second = new Promise(resolve => {
    chan2.asyncOpen(new SimpleChannelListener(req => resolve(req.status)));
  });

  equal(await first, responseBody);
  let status = await second;
  Services.obs.removeObserver(observer, "http-on-dispatching-transaction");

  ok(notified, "range request reached http-on-dispatching-transaction");
  equal(status, Cr.NS_ERROR_ABORT);
});
