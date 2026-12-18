/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const { RunSearch } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/RunSearch.sys.mjs"
);
const { SEARCH_QUERY_ENDPOINT_PREF, SEARCH_QUERY_APIKEY_PREF } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/search/SearchProviders.sys.mjs"
  );
const { SEARCH_THE_WEB_FAST_PREF } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/SearchWorkflow.sys.mjs"
);

const { MockSearchManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

/**
 * Sends search_the_web requests to the mocked search provider for the rest of
 * the file.
 */
function useMockSearchProvider() {
  useFilePrefs([
    [SEARCH_QUERY_ENDPOINT_PREF, "https://search.example.test/v1/search"],
    [SEARCH_QUERY_APIKEY_PREF, "mock-search-api-key"],
    [SEARCH_THE_WEB_FAST_PREF, true],
  ]);
}

const SERP_URL = "https://example.org/";

/**
 * Runs the search tool in the browser's tab, with the search itself replaced
 * by a load of SERP_URL.
 *
 * @param {MozBrowser} browser
 * @param {string} query
 */
async function driveRunSearch(browser, query) {
  const sb = sinon.createSandbox();
  sb.stub(AIWindow, "performSearch").callsFake(async (_query, win) => {
    BrowserTestUtils.startLoadingURIString(
      win.gBrowser.selectedBrowser,
      SERP_URL
    );
  });
  try {
    await RunSearch.runSearch({ query }, browser.browsingContext, {
      securityProperties: {
        setPrivateData() {},
        setUntrustedInput() {},
      },
      addSeenUrls() {},
    });
  } finally {
    sb.restore();
  }
}
