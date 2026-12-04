/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

const TEST_MERINO_SINGLE = [
  {
    provider: "polygon",
    is_sponsored: false,
    score: 0,
    custom_details: {
      polygon: {
        values: [
          {
            image_url: "https://example.com/aapl.svg",
            query: "AAPL stock",
            name: "Apple Inc",
            ticker: "AAPL",
            todays_change_perc: "-0.54",
            last_price: "$181.98 USD",
            last_price_details: {
              value: "181.98",
              currency: "USD",
            },
            exchange: "NYSE",
          },
        ],
      },
    },
  },
];

const TEST_MERINO_MULTI = [
  {
    provider: "polygon",
    is_sponsored: false,
    score: 0,
    custom_details: {
      polygon: {
        values: [
          {
            query: "US stock",
            name: "US stock",
            ticker: "USS",
            todays_change_perc: "-0.11",
            last_price: "$559.44 USD",
            last_price_details: {
              value: "559.44",
              currency: "USD",
            },
            index: "S&P 500",
            exchange: "NYSE",
          },
          {
            query: "US stock without last_price_details",
            name: "US stock without last_price_details",
            ticker: "USS",
            todays_change_perc: "-0.99",
            last_price: "$0.32 USD",
            index: "S&P 500",
            exchange: "NYSE",
          },
          {
            query: "US stock with NaN todays_change_perc",
            name: "US stock with NaN todays_change_perc",
            ticker: "USSNAN",
            todays_change_perc: "+foo",
            last_price: "$99999.99 USD",
            last_price_details: {
              value: "99999.99",
              currency: "USD",
            },
            index: "S&P 500",
            exchange: "NYSE",
          },
          {
            query: "CA stock",
            name: "CA Stock",
            ticker: "CAS",
            todays_change_perc: "+1.53",
            last_price: "$539.78 CAD",
            last_price_details: {
              value: "539.78",
              currency: "CAD",
            },
            index: "S&P/TSX Composite",
            exchange: "TMX",
          },
          {
            query: "JP stock",
            name: "JP stock",
            ticker: "JPS",
            todays_change_perc: "0",
            last_price: "12345 JPY",
            last_price_details: {
              value: "12345",
              currency: "JPY",
            },
            index: "Nikkei 225",
            exchange: "TSE",
          },
        ],
      },
    },
  },
];

// This array should be parallel to `TEST_MERINO_MULTI`. The object at index `i`
// contains the expected values that will be passed to `assertItemUI()` for
// `TEST_MERINO_MULTI[i]`.
const EXPECTED_MERINO_MULTI = [
  {
    changeDescription: "down",
    image: "chrome://browser/skin/urlbar/market-down.svg",
    isImageAnArrow: true,
    lastPrice: "$559.44",
    todaysChangePerc: "-0.11%",
  },
  {
    changeDescription: "down",
    image: "chrome://browser/skin/urlbar/market-down.svg",
    isImageAnArrow: true,
    lastPrice: "$0.32 USD",
    todaysChangePerc: "-0.99%",
  },
  {
    changeDescription: "unchanged",
    image: "chrome://browser/skin/urlbar/market-unchanged.svg",
    isImageAnArrow: true,
    lastPrice: "$99,999.99",
    todaysChangePerc: "+foo",
  },
  {
    changeDescription: "up",
    image: "chrome://browser/skin/urlbar/market-up.svg",
    isImageAnArrow: true,
    lastPrice: "CA$539.78",
    todaysChangePerc: "+1.53%",
  },
  {
    changeDescription: "unchanged",
    image: "chrome://browser/skin/urlbar/market-unchanged.svg",
    isImageAnArrow: true,
    lastPrice: "¥12,345",
    todaysChangePerc: "0.00%",
  },
];

add_setup(async function () {
  await SearchTestUtils.installSearchExtension({}, { setAsDefault: true });
  registerCleanupFunction(async () => {
    await PlacesUtils.history.clear();
  });

  await QuickSuggestTestUtils.ensureQuickSuggestInit({
    merinoSuggestions: TEST_MERINO_SINGLE,
    prefs: [
      ["market.featureGate", true],
      ["suggest.market", true],
      ["suggest.quickactions", false],
      ["suggest.quicksuggest.all", true],
    ],
  });
});

add_task(async function ui_single() {
  MerinoTestUtils.server.response.body.suggestions = TEST_MERINO_SINGLE;

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "only match the Merino suggestion",
  });
  let { element, result } = await UrlbarTestUtils.getDetailsOfResultAt(
    window,
    1
  );
  Assert.ok(result.isBestMatch);

  Assert.ok(
    element.row.querySelector(".urlbarView-button-result-menu"),
    "The row should have a result menu button"
  );

  Assert.deepEqual(
    document.l10n.getAttributes(element.row._content),
    {
      id: null,
      args: null,
    },
    "ARIA group label should not be set on the row inner"
  );

  let items = element.row.querySelectorAll(".urlbarView-realtime-item");
  Assert.equal(items.length, 1);

  let target = TEST_MERINO_SINGLE[0].custom_details.polygon.values[0];
  assertItemUI(items[0], {
    changeDescription: "down",
    image: UrlbarTestUtils.makeMozRemoteImageUrl(target.image_url),
    isImageAnArrow: false,
    name: target.name,
    todaysChangePerc: `${target.todays_change_perc}%`,
    lastPrice: "$181.98",
    exchange: target.exchange,
  });

  // Arrow down to select the row.
  EventUtils.synthesizeKey("KEY_ArrowDown");
  let { query } = TEST_MERINO_SINGLE[0].custom_details.polygon.values[0];
  Assert.ok(query, "Sanity check: query is defined");
  Assert.equal(gURLBar.value, query, "Input value should be the query");

  Assert.equal(
    UrlbarTestUtils.getSelectedRow(window),
    element.row,
    "The row should be selected"
  );
  Assert.ok(
    element.row.hasAttribute("descendant-selected"),
    "The row should have descendant-selected attribute since the row inner is selected"
  );
  Assert.ok(
    BrowserTestUtils.isVisible(
      element.row.querySelector(".urlbarView-button-result-menu")
    ),
    "The result menu button should be visible"
  );

  // Arrow down again past the row.
  EventUtils.synthesizeKey("KEY_ArrowDown");
  Assert.notEqual(
    UrlbarTestUtils.getSelectedRow(window),
    element.row,
    "The row should not be selected after pressing Down"
  );
  Assert.ok(
    !element.row.hasAttribute("descendant-selected"),
    "The row should still not have descendant-selected attribute after pressing Down"
  );

  // Should assert the result menu button is not visible here, but that
  // intermittently fails in verify/TV mode. Because the row is intermittently
  // hovered?

  await UrlbarTestUtils.promisePopupClose(window);
  gURLBar.handleRevert();
});

add_task(async function ui_multi() {
  MerinoTestUtils.server.response.body.suggestions = TEST_MERINO_MULTI;

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "only match the Merino suggestion",
  });
  let { element } = await UrlbarTestUtils.getDetailsOfResultAt(window, 1);

  Assert.deepEqual(
    document.l10n.getAttributes(element.row._content),
    {
      id: "urlbar-result-aria-group-market",
      args: null,
    },
    "ARIA group label should be set on the row inner"
  );

  let items = element.row.querySelectorAll(".urlbarView-realtime-item");
  Assert.equal(
    items.length,
    TEST_MERINO_MULTI[0].custom_details.polygon.values.length
  );

  // Check each item in the row, then select it and check the selection.
  for (let i = 0; i < items.length; i++) {
    info(`Check the item[${i}]`);
    let expected = EXPECTED_MERINO_MULTI[i];
    let target = TEST_MERINO_MULTI[0].custom_details.polygon.values[i];
    assertItemUI(items[i], {
      name: target.name,
      exchange: target.exchange,
      ...expected,
    });

    EventUtils.synthesizeKey("KEY_Tab");

    let { query } = TEST_MERINO_MULTI[0].custom_details.polygon.values[i];
    Assert.ok(query, "Sanity check: query is defined at index " + i);
    Assert.equal(
      gURLBar.value,
      query,
      "Input value should be the query at index " + i
    );

    Assert.equal(
      UrlbarTestUtils.getSelectedRow(window),
      element.row,
      "The selected row should be the expected row at index " + i
    );
    Assert.ok(
      element.row.hasAttribute("descendant-selected"),
      "Row should have descendant-selected attribute at index " + i
    );
    Assert.ok(
      BrowserTestUtils.isVisible(
        element.row.querySelector(".urlbarView-button-result-menu")
      ),
      "Result menu button should be visible at index " + i
    );
  }

  await UrlbarTestUtils.promisePopupClose(window);
  gURLBar.handleRevert();
});

add_task(async function activate() {
  MerinoTestUtils.server.response.body.suggestions = TEST_MERINO_MULTI;

  let values = TEST_MERINO_MULTI[0].custom_details.polygon.values;
  for (let i = 0; i < values.length; i++) {
    await UrlbarTestUtils.promiseAutocompleteResultPopup({
      window,
      value: "only match the Merino suggestion",
    });
    let { element } = await UrlbarTestUtils.getDetailsOfResultAt(window, 1);
    let items = element.row.querySelectorAll(".urlbarView-realtime-item");

    info("Activate the button");
    let target = TEST_MERINO_MULTI[0].custom_details.polygon.values[i];
    let urlParam = new URLSearchParams({ q: target.query });
    let expectedURL = `https://example.com/?${urlParam}`;
    let onLocationChange = BrowserTestUtils.waitForLocationChange(
      gBrowser,
      expectedURL
    );
    EventUtils.synthesizeMouseAtCenter(items[i], {}, items[i].documentGlobal);
    await onLocationChange;
    Assert.ok(true, `Expected URL is loaded [${expectedURL}]`);

    await UrlbarTestUtils.promisePopupClose(window);
    gURLBar.handleRevert();
  }
});

// The row's dynamic result carries an engine and a query, so activating an item
// resolves to an engine search, which records no input history.
add_task(async function noInputHistory() {
  MerinoTestUtils.server.response.body.suggestions = TEST_MERINO_SINGLE;

  let sandbox = sinon.createSandbox();
  let addToInputHistorySpy = sandbox.spy(UrlbarUtils, "addToInputHistory");

  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "only match the Merino suggestion",
  });
  let { element, result } = await UrlbarTestUtils.getDetailsOfResultAt(
    window,
    1
  );
  Assert.ok(result.payload.engine, "The result carries an engine");

  let { query } = TEST_MERINO_SINGLE[0].custom_details.polygon.values[0];
  let urlParam = new URLSearchParams({ q: query });
  let onLocationChange = BrowserTestUtils.waitForLocationChange(
    gBrowser,
    `https://example.com/?${urlParam}`
  );
  let item = element.row.querySelector(".urlbarView-realtime-item");
  EventUtils.synthesizeMouseAtCenter(item, {}, item.documentGlobal);
  await onLocationChange;

  Assert.equal(
    addToInputHistorySpy.getCalls().length,
    0,
    "UrlbarUtils.addToInputHistory() not called"
  );

  sandbox.restore();
  await UrlbarTestUtils.promisePopupClose(window);
  gURLBar.handleRevert();
});

add_task(async function localeChange_featureEnabled() {
  await doLocaleChangeTest({
    disableFeatureBeforeChangingLocale: false,
  });
});

add_task(async function localeChange_featureDisabled() {
  await doLocaleChangeTest({
    disableFeatureBeforeChangingLocale: true,
  });
});

async function doLocaleChangeTest({ disableFeatureBeforeChangingLocale }) {
  MerinoTestUtils.server.response.body.suggestions = TEST_MERINO_SINGLE;

  // First do a search with the default locale, en-US, so that en-US formats are
  // cached.
  await UrlbarTestUtils.promiseAutocompleteResultPopup({
    window,
    value: "only match the Merino suggestion",
  });
  let { element } = await UrlbarTestUtils.getDetailsOfResultAt(window, 1);

  let items = element.row.querySelectorAll(".urlbarView-realtime-item");
  Assert.equal(items.length, 1);

  let target = TEST_MERINO_SINGLE[0].custom_details.polygon.values[0];
  let expected = {
    changeDescription: "down",
    image: UrlbarTestUtils.makeMozRemoteImageUrl(target.image_url),
    isImageAnArrow: false,
    name: target.name,
    exchange: target.exchange,
  };

  assertItemUI(items[0], {
    ...expected,
    todaysChangePerc: `${target.todays_change_perc}%`,
    lastPrice: "$181.98",
  });

  await UrlbarTestUtils.promisePopupClose(window);

  if (disableFeatureBeforeChangingLocale) {
    info("Disabling the feature");
    await SpecialPowers.pushPrefEnv({
      set: [["browser.urlbar.suggest.market", false]],
    });
    Assert.ok(
      !UrlbarPrefs.get("suggest.market"),
      "Market suggestions should be disabled"
    );
  }

  // Now change the locale to `fr` and do another search.
  await QuickSuggestTestUtils.withRegionAndLocale({
    region: "fr",
    locale: "fr",
    skipSuggestReset: true,
    callback: async () => {
      if (disableFeatureBeforeChangingLocale) {
        info("Re-enabling the feature");
        await SpecialPowers.popPrefEnv();
        Assert.ok(
          UrlbarPrefs.get("suggest.market"),
          "Market suggestions should be enabled again"
        );
      }

      await UrlbarTestUtils.promiseAutocompleteResultPopup({
        window,
        value: "only match the Merino suggestion",
      });
      ({ element } = await UrlbarTestUtils.getDetailsOfResultAt(window, 1));

      items = element.row.querySelectorAll(".urlbarView-realtime-item");
      Assert.equal(items.length, 1);

      // "\xa0" = no-break space
      assertItemUI(items[0], {
        ...expected,
        todaysChangePerc: `-0,54\xa0%`,
        lastPrice: "181,98\xa0$US",
      });

      await UrlbarTestUtils.promisePopupClose(window);
    },
  });
}

function assertItemUI(item, expected) {
  Assert.equal(
    item.getAttribute("change"),
    expected.changeDescription,
    "change attribute should be correct"
  );

  let imageContainer = item.querySelector(
    ".urlbarView-realtime-image-container"
  );
  Assert.equal(
    imageContainer.hasAttribute("is-arrow"),
    expected.isImageAnArrow,
    "is-arrow should be correct"
  );

  let image = item.querySelector(".urlbarView-realtime-image");
  UrlbarTestUtils.checkImageUrl(image.getAttribute("src"), expected.image);

  let name = item.querySelector(".urlbarView-market-name");
  Assert.equal(name.textContent, expected.name, "Name is correct");

  let todaysChangePerc = item.querySelector(
    ".urlbarView-market-todays-change-perc"
  );
  Assert.equal(
    todaysChangePerc.textContent,
    expected.todaysChangePerc,
    "Todays change percentage is correct"
  );

  let lastPrice = item.querySelector(".urlbarView-market-last-price");
  Assert.equal(
    lastPrice.textContent,
    expected.lastPrice,
    "Last price is correct"
  );

  let exchange = item.querySelector(".urlbarView-market-exchange");
  Assert.equal(exchange.textContent, expected.exchange, "Exchange is correct");
}
