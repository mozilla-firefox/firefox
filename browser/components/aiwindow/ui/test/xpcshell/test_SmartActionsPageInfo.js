/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { declaredInfo } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs"
);

const PAGE = "https://example.com/chili";

/**
 * @param {object[]} items - JSON-LD items, each in its own block.
 * @param {Array<{name: string, value: string}>} [metaTags]
 * @returns {object} Metadata as the page extractor reads it from PAGE.
 */
function metadata(items, metaTags = []) {
  return {
    truncated: false,
    documentUrl: PAGE,
    baseUrl: PAGE,
    title: null,
    canonicalUrl: null,
    language: null,
    metaTags,
    jsonLd: items.map(item => ({ "@context": "https://schema.org", ...item })),
  };
}

/**
 * @param {object[]} items
 * @param {Array<{name: string, value: string}>} [metaTags]
 * @returns {object} What PAGE declares it is about.
 */
function info(items, metaTags) {
  return declaredInfo(metadata(items, metaTags), PAGE);
}

add_task(function test_recipe_steps_anchor() {
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        recipeIngredient: ["2 cups dried pinto beans"],
        recipeInstructions: [
          { "@type": "HowToStep", text: "Soak.", url: `${PAGE}#step-1` },
        ],
      },
    ]).steps,
    "#step-1",
    "Jumps to the first step's anchor"
  );
});

add_task(function test_recipe_steps_in_sections() {
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        recipeInstructions: [
          {
            "@type": "HowToSection",
            itemListElement: [
              { "@type": "HowToStep", text: "Soak.", url: "#soak" },
            ],
          },
        ],
      },
    ]).steps,
    "#soak",
    "Finds a relative anchor inside a section"
  );
});

add_task(function test_recipe_without_anchor() {
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        recipeIngredient: ["2 cups dried pinto beans", "1 onion"],
        recipeInstructions: [
          {
            "@type": "HowToStep",
            text: "Soak.",
            url: "https://example.org/chili#step-1",
          },
        ],
      },
    ]).steps,
    "2 cups dried pinto beans",
    "Jumps to the first ingredient when no step is on this page"
  );
});

add_task(function test_live() {
  Assert.deepEqual(
    info([{ "@type": "LiveBlogPosting", headline: "Election night" }]),
    { kind: "live" },
    "Reads live coverage"
  );
});

add_task(function test_main_entity() {
  Assert.deepEqual(
    info([
      {
        "@type": "WebPage",
        mainEntity: { "@type": "LiveBlogPosting", headline: "Election" },
      },
    ]),
    { kind: "live" },
    "Reads what the page says it's about"
  );
});

add_task(function test_several_items() {
  Assert.deepEqual(
    info([
      { "@type": "Recipe", name: "Chili" },
      { "@type": "Recipe", name: "Stew" },
    ]),
    { kind: null },
    "A page listing several recipes is about none of them"
  );
});

add_task(function test_item_about_another_page() {
  Assert.strictEqual(
    info([
      { "@type": "Recipe", name: "Stew", url: "https://example.com/stew" },
    ]),
    null,
    "A page still declaring the site's page before is out of date"
  );
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        name: "Chili",
        url: `${PAGE}?servings=4`,
        offers: { "@type": "Offer", url: "https://example.net/chili-kit" },
      },
    ]).kind,
    "recipe",
    "An item at this page's address is about it, whatever other sites it names"
  );
  Assert.equal(
    info([{ "@type": "Recipe", name: "Chili", url: `${PAGE}/` }]).kind,
    "recipe",
    "An item at this page's address with a trailing slash is about it"
  );
  Assert.equal(
    declaredInfo(
      {
        ...metadata([
          { "@type": "Recipe", name: "Chili", url: "https://example.com/c/1" },
        ]),
        canonicalUrl: "https://example.com/c/1",
      },
      PAGE
    ).kind,
    "recipe",
    "An item at the page's canonical address is about it"
  );
});

add_task(function test_nothing_declared() {
  Assert.deepEqual(
    info([{ "@type": "Organization", name: "Example" }]),
    { kind: null },
    "A page about something without actions has no kind"
  );
});

add_task(function test_recipe_time_and_servings() {
  const recipe = info([
    {
      "@type": "Recipe",
      totalTime: "PT1H30M",
      recipeYield: "Serves 12",
      recipeIngredient: ["2 cups dried pinto beans"],
    },
  ]);
  Assert.equal(recipe.minutes, 90, "Reads the total time in minutes");
  Assert.equal(recipe.servings, 12, "Reads how many it serves");
});

add_task(function test_product_price_and_names() {
  Assert.deepEqual(
    info([
      {
        "@type": "Product",
        name: "Example Turbo Vado 4.0",
        brand: { "@type": "Brand", name: "Example®" },
        offers: { "@type": "Offer", price: "129.00", priceCurrency: "USD" },
      },
    ]),
    {
      kind: "product",
      price: "$129",
      soldOut: false,
      brand: "Example",
      line: "Turbo",
    },
    "Formats the price and names the brand and the product's first word"
  );
});

add_task(function test_price_decimal_comma() {
  Assert.equal(
    price({ "@type": "Offer", price: "1.299,00", priceCurrency: "EUR" }),
    "€1,299",
    "Reads a decimal comma"
  );
});

add_task(function test_price_with_regional_symbol() {
  Assert.equal(
    price({ "@type": "Offer", price: "US$129", priceCurrency: "USD" }),
    "$129",
    "Reads an amount with a regional currency symbol"
  );
});

add_task(function test_price_with_leading_text() {
  Assert.equal(
    price({ "@type": "Offer", price: "From $10", priceCurrency: "USD" }),
    "$10",
    "Reads a starting price"
  );
});

add_task(function test_price_with_local_currency_name() {
  Assert.stringMatches(
    price({ "@type": "Offer", price: "kr 99", priceCurrency: "SEK" }),
    /^SEK\s99$/,
    "Reads an amount in kronor"
  );
});

add_task(function test_price_range() {
  Assert.equal(
    price({ "@type": "Offer", price: "10-20", priceCurrency: "USD" }),
    undefined,
    "Leaves out a price range"
  );
});

add_task(function test_price_range_with_en_dash() {
  Assert.equal(
    price({ "@type": "Offer", price: "10–20", priceCurrency: "USD" }),
    undefined,
    "An en dash separates two prices"
  );
});

add_task(function test_price_with_slash() {
  Assert.equal(
    price({ "@type": "Offer", price: "10/20", priceCurrency: "USD" }),
    undefined,
    "A slash doesn't join two amounts"
  );
});

add_task(function test_unknown_availability() {
  const product = info([
    {
      "@type": "Product",
      offers: [
        { "@type": "Offer", availability: "https://schema.org/OutOfStock" },
        { "@type": "Offer" },
      ],
    },
  ]);
  Assert.ok(
    !product.soldOut,
    "An offer with unknown availability rules out a restock suggestion"
  );
});

add_task(function test_price_without_currency() {
  Assert.equal(
    price({ "@type": "Offer", price: "129.00" }),
    undefined,
    "Leaves out a price without a currency"
  );
});

add_task(function test_product_sold_out() {
  Assert.ok(
    info([
      {
        "@type": "ProductGroup",
        name: "Soup pot",
        hasVariant: [
          {
            "@type": "Product",
            offers: {
              "@type": "Offer",
              availability: "https://schema.org/OutOfStock",
            },
          },
        ],
      },
    ]).soldOut,
    "Every variant's offer is sold out"
  );
});

add_task(function test_open_graph_product() {
  Assert.deepEqual(
    info(
      [],
      [
        { name: "og:type", value: "product.item" },
        { name: "og:price:amount", value: "25" },
        { name: "og:price:currency", value: "USD" },
      ]
    ),
    { kind: "product", price: "$25", soldOut: false, brand: null, line: null },
    "Reads an Open Graph product subtype and its price"
  );
});

add_task(function test_open_graph_profile() {
  Assert.deepEqual(
    info([], [{ name: "og:type", value: "profile" }]),
    { kind: "profile" },
    "Reads an Open Graph profile"
  );
});

add_task(function test_how_to_steps() {
  Assert.equal(
    info([
      {
        "@type": "HowTo",
        step: [
          {
            "@type": "HowToSection",
            itemListElement: [
              { "@type": "HowToStep", text: "Dig." },
              { "@type": "HowToStep", text: "Fill." },
            ],
          },
          { "@type": "HowToStep", text: "Plant." },
        ],
      },
    ]).stepCount,
    3,
    "Counts the steps in sections"
  );
});

add_task(function test_trip() {
  Assert.deepEqual(
    info([
      {
        "@type": "TouristTrip",
        itinerary: {
          "@type": "ItemList",
          itemListElement: [
            { "@type": "Place", name: "Lisbon" },
            { "@type": "Place", name: "Porto" },
          ],
        },
        offers: { "@type": "Offer", price: "1234", priceCurrency: "USD" },
      },
      { "@type": "Product", name: "Portugal tour" },
    ]),
    { kind: "trip", price: "$1,234", soldOut: false, stops: 2 },
    "A trip sold as a product too is a trip, with its stops"
  );
});

add_task(function test_event_evening() {
  Assert.deepEqual(
    event("2099-06-01T19:30:00-06:00", "Red Rocks"),
    { kind: "event", evening: true, upcoming: true, venue: "Red Rocks" },
    "Reads an upcoming evening event and its venue"
  );
});

add_task(function test_event_past() {
  Assert.equal(
    event("2001-06-01T14:00:00Z", "Red Rocks").upcoming,
    false,
    "A past event isn't upcoming"
  );
});

add_task(function test_event_venue_sentence() {
  Assert.equal(
    event("2099-06-01", "Doors open at 7. Bring ID").venue,
    null,
    "Leaves out a venue that's a sentence"
  );
});

add_task(function test_job() {
  Assert.deepEqual(
    info([
      {
        "@type": "JobPosting",
        hiringOrganization: { "@type": "Organization", name: "Mozilla" },
      },
    ]),
    { kind: "job", org: "Mozilla" },
    "Reads who is hiring"
  );
});

add_task(function test_software_platform() {
  const { AppConstants } = ChromeUtils.importESModule(
    "resource://gre/modules/AppConstants.sys.mjs"
  );
  Assert.deepEqual(
    info([
      {
        "@type": "SoftwareApplication",
        operatingSystem: "macOS, Windows, Linux",
        softwareVersion: "2.4.1",
      },
    ]),
    { kind: "software", os: AppConstants.platform, version: "2.4.1" },
    "Reads this device's platform and the version"
  );
});

add_task(function test_software_other_platform() {
  Assert.equal(
    info([{ "@type": "SoftwareApplication", operatingSystem: "Android" }]).os,
    null,
    "An app for another platform has no setup here"
  );
});

/**
 * @param {object} offers - A soup pot's offers.
 * @returns {string|undefined} The price read from them.
 */
function price(offers) {
  return info([{ "@type": "Product", name: "Soup pot", offers }]).price;
}

/**
 * @param {string} startDate
 * @param {string} venue - The name of where it happens.
 * @returns {object} What a page about this concert declares.
 */
function event(startDate, venue) {
  return info([
    {
      "@type": "MusicEvent",
      startDate,
      location: { "@type": "Place", name: venue },
    },
  ]);
}
