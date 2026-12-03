"use strict";

let urlClassifierTestUtils = Cc[
  "@mozilla.org/url-classifier/test-utils;1"
].getService(Ci.nsIUrlClassifierTestUtils);

const MALWARE_HOST = "malware.example.com/";
const MALWARE_HASH_BASE64 = "o9t8rw==";
const MALWARE_THREAT_TYPE = 1;
const CACHE_DURATION_SEC = 300;

function handleRequest(request, response) {
  let params = new URLSearchParams(request.queryString);
  let hash = params.get("hashPrefixes");

  // Ensure the "hashPrefixes" is expected.
  if (hash == MALWARE_HASH_BASE64) {
    response.setStatusLine(request.httpVersion, 200);
  } else {
    response.setStatusLine(request.httpVersion, 404);
    return;
  }

  // Generate a V5 Find Full Hash response for the malware host.
  let fullHashBase64 = urlClassifierTestUtils.generateFullHash(MALWARE_HOST);
  let fullHashBin = atob(fullHashBase64.replace(/-/g, "+").replace(/_/g, "/"));
  let body = urlClassifierTestUtils.makeSearchHashesResponseV5(
    [fullHashBin],
    [MALWARE_THREAT_TYPE],
    CACHE_DURATION_SEC
  );

  response.write(body);
}
