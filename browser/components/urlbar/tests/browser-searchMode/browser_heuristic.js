/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests heuristic results in search mode.
 */

"use strict";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.unifiedSearchButton.always", false],
      ["browser.urlbar.unifiedSearchButton.historyInSearchMode", false],
    ],
  });
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.scotchBonnet.enableOverride", false]],
  });
  await PlacesUtils.history.clear();
  await PlacesUtils.bookmarks.eraseEverything();

  // Add a new mock default engine so we don't hit the network.
  await SearchTestUtils.installSearchExtension(
    { name: "Test" },
    { setAsDefault: true }
  );

  // Add one bookmark we'll use below.
  await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.unfiledGuid,
    url: "https://example.com/bookmark",
  });
  registerCleanupFunction(async () => {
    await PlacesUtils.bookmarks.eraseEverything();
  });
});

// Enters a local search mode (bookmarks) with a search string that doesn't
// match any bookmark. A default engine search heuristic should be present.
add_task(async function noResults() {
  await BrowserTestUtils.withNewTab("about:blank", async () => {
    // Do a search that doesn't match our bookmark and enter bookmark search
    // mode.
    let value = "doesn't match anything";
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value,
    });
    await UrlbarTestUtils.enterSearchMode(window, {
      source: UrlbarShared.RESULT_SOURCE.BOOKMARKS,
    });

    Assert.equal(
      UrlbarTestUtils.getResultCount(window),
      1,
      "Only the heuristic since no bookmark matches"
    );
    await assertSearchHeuristic(0, value);

    // Press enter. The default engine's SERP should load.
    await assertEnterLoadsSERP(value);
  });
});

// Enters a local search mode (bookmarks) with a matching result. A default
// engine search heuristic should be present before the bookmark.
add_task(async function localSearchHeuristic() {
  await BrowserTestUtils.withNewTab("about:blank", async () => {
    // Do a search that matches our bookmark and enter bookmarks search mode.
    let value = "bookmark";
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value,
    });
    await UrlbarTestUtils.enterSearchMode(window, {
      source: UrlbarShared.RESULT_SOURCE.BOOKMARKS,
    });

    Assert.equal(
      UrlbarTestUtils.getResultCount(window),
      2,
      "There should be two results"
    );
    await assertSearchHeuristic(0, value);

    let result = await UrlbarTestUtils.getDetailsOfResultAt(window, 1);
    Assert.equal(
      result.source,
      UrlbarShared.RESULT_SOURCE.BOOKMARKS,
      "Result source should be BOOKMARKS"
    );
    Assert.equal(
      result.type,
      UrlbarShared.RESULT_TYPE.URL,
      "Result type should be URL"
    );
    Assert.equal(
      result.url,
      "https://example.com/bookmark",
      "Result URL is our bookmark URL"
    );
    Assert.ok(!result.heuristic, "Result should not be heuristic");

    // Press enter. The default engine's SERP should load.
    await assertEnterLoadsSERP(value);
  });
});

// Enters a local search mode (bookmarks) with a URL that doesn't match any
// bookmark, like an edited bookmark URL. The heuristic should visit it.
add_task(async function localUrlHeuristic() {
  for (let closeView of [false, true]) {
    info(`Pressing Enter with the view ${closeView ? "closed" : "open"}`);
    await BrowserTestUtils.withNewTab("about:blank", async () => {
      await UrlbarTestUtils.promiseAutocompleteResultPopup({
        window,
        value: "example.com/edited",
      });
      await UrlbarTestUtils.enterSearchMode(window, {
        source: UrlbarShared.RESULT_SOURCE.BOOKMARKS,
      });

      Assert.equal(
        UrlbarTestUtils.getResultCount(window),
        1,
        "Only the heuristic since no bookmark matches"
      );
      let result = await UrlbarTestUtils.getDetailsOfResultAt(window, 0);
      Assert.equal(
        result.type,
        UrlbarShared.RESULT_TYPE.URL,
        "Result type should be URL"
      );
      Assert.equal(
        result.url,
        // eslint-disable-next-line sdl/no-insecure-url
        "http://example.com/edited",
        "Result URL is the typed URL"
      );
      Assert.ok(result.heuristic, "Result should be heuristic");

      if (closeView) {
        await UrlbarTestUtils.promisePopupClose(window);
      }

      // Schemeless HTTPS-First may upgrade the load, so don't check the scheme.
      let loadPromise = BrowserTestUtils.browserLoaded(
        gBrowser.selectedBrowser
      );
      EventUtils.synthesizeKey("KEY_Enter");
      await loadPromise;
      Assert.equal(
        gBrowser.currentURI.host,
        "example.com",
        "The typed URL's host should have loaded"
      );
      Assert.equal(
        gBrowser.currentURI.filePath,
        "/edited",
        "The typed URL's path should have loaded"
      );
    });
  }
});

// Enters a local search mode (bookmarks) with a matching autofill result.  The
// result should be the heuristic.
add_task(async function localAutofill() {
  await BrowserTestUtils.withNewTab("about:blank", async () => {
    // Do a search that autofills our bookmark's origin and enter bookmarks
    // search mode.
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value: "example",
    });
    await UrlbarTestUtils.enterSearchMode(window, {
      source: UrlbarShared.RESULT_SOURCE.BOOKMARKS,
    });

    Assert.equal(
      UrlbarTestUtils.getResultCount(window),
      2,
      "There should be two results"
    );

    let result = await UrlbarTestUtils.getDetailsOfResultAt(window, 0);
    Assert.equal(
      result.source,
      UrlbarShared.RESULT_SOURCE.HISTORY,
      "Result source should be HISTORY"
    );
    Assert.equal(
      result.type,
      UrlbarShared.RESULT_TYPE.URL,
      "Result type should be URL"
    );
    Assert.equal(
      result.url,
      "https://example.com/",
      "Result URL is our bookmark's origin"
    );
    Assert.ok(result.heuristic, "Result should be heuristic");
    Assert.ok(result.autofill, "Result should be autofill");

    result = await UrlbarTestUtils.getDetailsOfResultAt(window, 1);
    Assert.equal(
      result.source,
      UrlbarShared.RESULT_SOURCE.BOOKMARKS,
      "Result source should be BOOKMARKS"
    );
    Assert.equal(
      result.type,
      UrlbarShared.RESULT_TYPE.URL,
      "Result type should be URL"
    );
    Assert.equal(
      result.url,
      "https://example.com/bookmark",
      "Result URL is our bookmark URL"
    );

    // Press enter.  Our bookmark's origin should be loaded.
    let loadPromise = BrowserTestUtils.browserLoaded(gBrowser.selectedBrowser);
    EventUtils.synthesizeKey("KEY_Enter");
    await loadPromise;
    Assert.equal(
      gBrowser.currentURI.spec,
      "https://example.com/",
      "Bookmark's origin should have loaded"
    );
  });
});

// Enters a remote engine search mode.  There should be a heuristic.
add_task(async function remote() {
  await BrowserTestUtils.withNewTab("about:blank", async () => {
    // Do a search and enter search mode with our test engine.
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value: "remote",
    });
    await UrlbarTestUtils.enterSearchMode(window, {
      engineName: "Test",
    });

    Assert.equal(
      UrlbarTestUtils.getResultCount(window),
      1,
      "There should be one result"
    );

    let result = await UrlbarTestUtils.getDetailsOfResultAt(window, 0);
    Assert.equal(
      result.source,
      UrlbarShared.RESULT_SOURCE.SEARCH,
      "Result source should be SEARCH"
    );
    Assert.equal(
      result.type,
      UrlbarShared.RESULT_TYPE.SEARCH,
      "Result type should be SEARCH"
    );
    Assert.ok(result.searchParams, "searchParams should be present");
    Assert.equal(
      result.searchParams.engine,
      "Test",
      "searchParams.engine should be our test engine"
    );
    Assert.equal(
      result.searchParams.query,
      "remote",
      "searchParams.query should be our query"
    );
    Assert.ok(result.heuristic, "Result should be heuristic");

    // Press enter.  The engine's SERP should load.
    let loadPromise = BrowserTestUtils.browserLoaded(gBrowser.selectedBrowser);
    EventUtils.synthesizeKey("KEY_Enter");
    await loadPromise;
    Assert.equal(
      gBrowser.currentURI.spec,
      "https://example.com/?q=remote",
      "Engine's SERP should have loaded"
    );
  });
});

// Presses Alt+Enter in a remote engine search mode.  The engine's SERP should
// open in a new tab, and the original tab should be reverted.
add_task(async function remoteAltEnter() {
  await BrowserTestUtils.withNewTab("about:robots", async () => {
    let originalTab = gBrowser.selectedTab;
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value: "remote",
      fireInputEvent: true,
    });
    await UrlbarTestUtils.enterSearchMode(window, {
      engineName: "Test",
    });

    let tabOpenPromise = BrowserTestUtils.waitForNewTab(
      gBrowser,
      "https://example.com/?q=remote",
      true
    );
    EventUtils.synthesizeKey("KEY_Enter", { altKey: true });
    let newTab = await tabOpenPromise;
    Assert.equal(gBrowser.selectedTab, newTab, "The SERP opened in a new tab");

    await BrowserTestUtils.switchTab(gBrowser, originalTab);
    await UrlbarTestUtils.assertSearchMode(window, null);
    Assert.equal(gURLBar.value, "about:robots", "The URL should be restored");
    Assert.ok(!gURLBar.view.isOpen, "The view should be closed");
    Assert.ok(!gURLBar.focused, "The input should not be focused");

    BrowserTestUtils.removeTab(newTab);
  });
});

// Types a URL in a remote engine search mode.  The heuristic should search for
// it.
add_task(async function remoteUrl() {
  await BrowserTestUtils.withNewTab("about:blank", async () => {
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value: "example.org",
    });
    await UrlbarTestUtils.enterSearchMode(window, {
      engineName: "Test",
    });

    let result = await UrlbarTestUtils.getDetailsOfResultAt(window, 0);
    Assert.equal(
      result.type,
      UrlbarShared.RESULT_TYPE.SEARCH,
      "Result type should be SEARCH"
    );
    Assert.ok(result.heuristic, "Result should be heuristic");

    let loadPromise = BrowserTestUtils.browserLoaded(gBrowser.selectedBrowser);
    EventUtils.synthesizeKey("KEY_Enter");
    await loadPromise;
    Assert.equal(
      gBrowser.currentURI.spec,
      "https://example.com/?q=example.org",
      "Engine's SERP should have loaded"
    );
  });
});

// Types a URL in a remote engine search mode with navigation enabled in search
// mode.  The heuristic should search for it, and another result should visit
// it.
add_task(async function remoteUrlNavigationEnabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.unifiedSearchButton.always", true]],
  });

  // eslint-disable-next-line sdl/no-insecure-url
  const expectedUrl = "http://example.org/";
  // Visiting the URL adds it to history, which shouldn't make it the heuristic
  // with historyInSearchMode either.
  for (let { historyInSearchMode, visit, closeView } of [
    { historyInSearchMode: false, visit: false, closeView: false },
    { historyInSearchMode: false, visit: false, closeView: true },
    { historyInSearchMode: false, visit: true, closeView: false },
    { historyInSearchMode: true, visit: false, closeView: false },
    { historyInSearchMode: true, visit: true, closeView: false },
  ]) {
    info(
      `historyInSearchMode = ${historyInSearchMode}, ${visit ? "visiting" : "searching"}, view ${closeView ? "closed" : "open"}`
    );
    await SpecialPowers.pushPrefEnv({
      set: [
        [
          "browser.urlbar.unifiedSearchButton.historyInSearchMode",
          historyInSearchMode,
        ],
      ],
    });
    await BrowserTestUtils.withNewTab("about:blank", async () => {
      await UrlbarTestUtils.promiseAutocompleteResultPopup({
        window,
        value: "example.org",
      });
      await UrlbarTestUtils.enterSearchMode(window, {
        engineName: "Test",
      });

      let result = await UrlbarTestUtils.getDetailsOfResultAt(window, 0);
      Assert.equal(
        result.type,
        UrlbarShared.RESULT_TYPE.SEARCH,
        "Result type should be SEARCH"
      );
      Assert.ok(result.heuristic, "Result should be heuristic");

      let visitIndex = -1;
      for (let i = 1; i < UrlbarTestUtils.getResultCount(window); i++) {
        result = await UrlbarTestUtils.getDetailsOfResultAt(window, i);
        if (
          result.type == UrlbarShared.RESULT_TYPE.URL &&
          result.url == expectedUrl
        ) {
          visitIndex = i;
          break;
        }
      }
      Assert.greater(visitIndex, 0, "A result should visit the typed URL");
      Assert.equal(
        UrlbarTestUtils.getRowAt(window, visitIndex).getAttribute("type"),
        "url",
        "The visit row should be a typed URL, not history"
      );

      if (visit) {
        UrlbarTestUtils.setSelectedRowIndex(window, visitIndex);
      } else if (closeView) {
        await UrlbarTestUtils.promisePopupClose(window);
      }

      let loadPromise = BrowserTestUtils.browserLoaded(
        gBrowser.selectedBrowser
      );
      EventUtils.synthesizeKey("KEY_Enter");
      await loadPromise;
      if (visit) {
        // Schemeless HTTPS-First may upgrade the load, so check only the host.
        Assert.equal(
          gBrowser.currentURI.host,
          "example.org",
          "The typed URL should have loaded"
        );
      } else {
        Assert.equal(
          gBrowser.currentURI.spec,
          "https://example.com/?q=example.org",
          "Engine's SERP should have loaded"
        );
      }
    });
    await SpecialPowers.popPrefEnv();
  }

  await SpecialPowers.popPrefEnv();
});

async function assertSearchHeuristic(index, query) {
  let result = await UrlbarTestUtils.getDetailsOfResultAt(window, index);
  Assert.equal(
    result.type,
    UrlbarShared.RESULT_TYPE.SEARCH,
    "Result type should be SEARCH"
  );
  Assert.ok(result.heuristic, "Result should be heuristic");
  Assert.equal(
    result.searchParams.engine,
    "Test",
    "searchParams.engine should be the default engine"
  );
  Assert.equal(
    result.searchParams.query,
    query,
    "searchParams.query should be our query"
  );
}

async function assertEnterLoadsSERP(query) {
  let loadPromise = BrowserTestUtils.browserLoaded(gBrowser.selectedBrowser);
  EventUtils.synthesizeKey("KEY_Enter");
  await loadPromise;
  let url = new URL(gBrowser.currentURI.spec);
  Assert.equal(
    url.origin + url.pathname,
    "https://example.com/",
    "The default engine's SERP should have loaded"
  );
  Assert.equal(
    url.searchParams.get("q"),
    query,
    "The SERP should be for our query"
  );
}
