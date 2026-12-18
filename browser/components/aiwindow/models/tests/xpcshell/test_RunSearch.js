/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

do_get_profile();

const { RunSearch } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/search/RunSearch.sys.mjs"
);

add_task(async function test_run_search_is_callable() {
  Assert.strictEqual(
    typeof RunSearch.runSearch,
    "function",
    "RunSearch.runSearch should be a function"
  );
});

add_task(async function test_run_search_empty_query_returns_error() {
  const result = await RunSearch.runSearch({ query: "" });
  Assert.ok(
    result.includes("Error"),
    "Empty query should return an error string"
  );
});

add_task(async function test_run_search_null_query_returns_error() {
  const result = await RunSearch.runSearch({ query: null });
  Assert.ok(
    result.includes("Error"),
    "Null query should return an error string"
  );
});

add_task(async function test_run_search_whitespace_query_returns_error() {
  const result = await RunSearch.runSearch({ query: "   " });
  Assert.ok(
    result.includes("Error"),
    "Whitespace-only query should return an error string"
  );
});

add_task(async function test_run_search_no_browsingContext_returns_error() {
  const result = await RunSearch.runSearch({ query: "test query" });
  Assert.ok(
    result.includes("Error"),
    "No browsingContext should return an error string"
  );
  Assert.ok(
    result.includes("no browsingContext provided"),
    "Error should mention no browsingContext provided"
  );
});

function createFakeSearchContext() {
  const fakeTab = { selected: true };
  const fakeWin = {
    closed: false,
    document: { getElementById: () => null },
    gBrowser: {
      getTabForBrowser: () => fakeTab,
      addProgressListener(listener) {
        listener.onStateChange(
          null,
          null,
          Ci.nsIWebProgressListener.STATE_STOP |
            Ci.nsIWebProgressListener.STATE_IS_NETWORK
        );
      },
      removeProgressListener() {},
    },
  };
  return {
    browsingContext: {
      topChromeWindow: fakeWin,
      embedderElement: {
        currentURI: Services.io.newURI("https://example.com"),
      },
    },
  };
}

add_task(async function test_runSearch_sets_security_flags() {
  const fakeContext = createFakeSearchContext();
  const conversation = makeConversation();
  const result = await RunSearch.runSearch(
    { query: "test query" },
    fakeContext.browsingContext,
    conversation
  );
  conversation.securityProperties.commit();

  Assert.ok(result.includes("Error"), "Expected an error result from the mock");
  Assert.equal(
    conversation.securityProperties.privateData,
    true,
    "private_data flag set"
  );
  Assert.equal(
    conversation.securityProperties.untrustedInput,
    true,
    "untrusted_input flag set"
  );
});

add_task(async function test_runSearch_allowed_when_flags_set() {
  const fakeContext = createFakeSearchContext();
  const conversation = makeConversation({
    privateData: true,
    untrustedInput: true,
  });
  const result = await RunSearch.runSearch(
    { query: "test query" },
    fakeContext.browsingContext,
    conversation
  );

  Assert.ok(result.includes("Error"), "no security refusal");
});

add_task(async function test_runSearch_no_security_flags_on_early_exit() {
  const conversation = makeConversation();
  await RunSearch.runSearch({ query: "" }, {}, conversation);
  conversation.securityProperties.commit();
  Assert.equal(
    conversation.securityProperties.untrustedInput,
    false,
    "flag not set early"
  );
});

add_task(async function test_run_search_closed_window_returns_error() {
  const result = await RunSearch.runSearch(
    { query: "test query" },
    { browsingContext: { topChromeWindow: { closed: true } } }
  );
  Assert.ok(
    result.includes("Error"),
    "Closed window should return an error string"
  );
  Assert.ok(
    result.includes("not available or closed"),
    "Error should mention window not available or closed"
  );
});

add_task(
  async function test_run_search_uses_context_browsingContext_when_provided() {
    const result = await RunSearch.runSearch(
      { query: "test query" },
      { browsingContext: { topChromeWindow: { closed: true } } }
    );
    Assert.ok(
      result.includes("Error"),
      "Closed window from browsingContext should return an error string"
    );
  }
);
