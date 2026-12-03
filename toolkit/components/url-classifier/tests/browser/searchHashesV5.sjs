"use strict";

const urlClassifierTestUtils = Cc[
  "@mozilla.org/url-classifier/test-utils;1"
].getService(Ci.nsIUrlClassifierTestUtils);

const STATE_KEY = "searchHashesV5";
const CACHE_DURATION_SEC = 300;
const DEFAULT_HOSTS = {
  "malware.example.com/": [1],
};

function loadState() {
  let saved = getState(STATE_KEY);
  return saved
    ? JSON.parse(saved)
    : { mode: "", count: 0, hosts: { ...DEFAULT_HOSTS } };
}

function fullHashOf(host) {
  return atob(
    urlClassifierTestUtils
      .generateFullHash(host)
      .replace(/-/g, "+")
      .replace(/_/g, "/")
  );
}

function searchResponse(state, prefixes) {
  let fullHashes = [];
  let threatTypes = [];
  for (let [host, types] of Object.entries(state.hosts)) {
    let fullHash = fullHashOf(host);
    if (!prefixes.includes(btoa(fullHash.substring(0, 4)))) {
      continue;
    }
    for (let type of types) {
      fullHashes.push(fullHash);
      threatTypes.push(type);
    }
  }
  return { fullHashes, threatTypes };
}

function handleControl(state, params, response) {
  switch (params.get("action")) {
    case "reset":
      setState(STATE_KEY, "");
      return;
    case "count":
      response.write(String(state.count));
      return;
    case "setMode":
      state.mode = params.get("mode");
      break;
    case "setHost":
      state.hosts[params.get("host")] = params
        .get("type")
        .split(",")
        .map(Number);
      break;
  }
  setState(STATE_KEY, JSON.stringify(state));
}

function handleRequest(request, response) {
  let params = new URLSearchParams(request.queryString);
  let state = loadState();

  if (params.has("action")) {
    handleControl(state, params, response);
    return;
  }

  let prefixes = params.getAll("hashPrefixes");
  let { fullHashes, threatTypes } = searchResponse(state, prefixes);
  let mode = state.mode;

  state.count++;
  state.mode = "";
  setState(STATE_KEY, JSON.stringify(state));

  response.setStatusLine(request.httpVersion, 200, "OK");
  if (mode == "empty-once") {
    return;
  }
  response.write(
    urlClassifierTestUtils.makeSearchHashesResponseV5(
      fullHashes,
      threatTypes,
      CACHE_DURATION_SEC
    )
  );
}
