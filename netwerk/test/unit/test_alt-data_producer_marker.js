/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// A parent load only accepts alt-data that is explicitly marked as written by
// the parent.  Alt-data with no producer binding at all is ignored.

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);

const responseContent = "response body";
const altContent = "!@#$%^&*()";
const altContentType = "text/binary";

let httpServer;
let gURL;

function contentHandler(metadata, response) {
  response.setHeader("Content-Type", "text/plain");
  response.setHeader("Cache-Control", "max-age=3600");
  response.bodyOutputStream.write(responseContent, responseContent.length);
}

function load() {
  let chan = NetUtil.newChannel({ uri: gURL, loadUsingSystemPrincipal: true });
  chan
    .QueryInterface(Ci.nsICacheInfoChannel)
    .preferAlternativeDataType(
      altContentType,
      "",
      Ci.nsICacheInfoChannel.ASYNC
    );
  return new Promise(resolve => {
    chan.asyncOpen(
      new ChannelListener((request, buffer) => {
        resolve({ cc: request.QueryInterface(Ci.nsICacheInfoChannel), buffer });
      }, null)
    );
  });
}

function openEntry() {
  return new Promise(resolve => {
    asyncOpenCacheEntry(
      gURL,
      "disk",
      Ci.nsICacheStorage.OPEN_NORMALLY,
      null,
      (status, entry) => {
        Assert.equal(status, Cr.NS_OK);
        resolve(entry);
      }
    );
  });
}

add_setup(function () {
  do_get_profile();
  httpServer = new HttpServer();
  httpServer.registerPathHandler("/content", contentHandler);
  httpServer.start(-1);
  gURL = "http://localhost:" + httpServer.identity.primaryPort + "/content";
  registerCleanupFunction(() => new Promise(r => httpServer.stop(r)));
});

add_task(async function test_unbound_alt_data_rejected() {
  let { cc, buffer } = await load();
  Assert.equal(buffer, responseContent);
  Assert.equal(cc.alternativeDataType, "");
  let os = cc.openAlternativeOutputStream(altContentType, altContent.length);
  os.write(altContent, altContent.length);
  os.close();

  ({ cc, buffer } = await load());
  Assert.equal(buffer, altContent, "parent-written alt-data is delivered");
  Assert.equal(cc.alternativeDataType, altContentType);

  let entry = await openEntry();
  Assert.equal(entry.getMetaDataElement("alt-data-from-parent"), "1");
  entry.setMetaDataElement("alt-data-from-parent", null);
  entry = null;

  ({ cc, buffer } = await load());
  Assert.equal(buffer, responseContent, "unbound alt-data is ignored");
  Assert.equal(cc.alternativeDataType, "");
});
