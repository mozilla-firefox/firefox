/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { describeProducts, MAX_PRODUCT_DATA_CHARACTERS, PRODUCT_DATA_HEADER } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/ProductData.sys.mjs"
  );

const PAGE = "https://example.com/sweater";

/**
 * @param {object[]} items - JSON-LD items, each in its own block.
 * @param {object} [page] - Overrides for what the page extractor reads.
 * @returns {?string} The products' lines, without the header.
 */
function describe(items, page) {
  const described = describeProducts({
    truncated: false,
    documentUrl: PAGE,
    baseUrl: PAGE,
    title: null,
    canonicalUrl: null,
    language: null,
    metaTags: [],
    jsonLd: items.map(item => ({ "@context": "https://schema.org", ...item })),
    ...page,
  });
  if (described === null) {
    return null;
  }
  const [header, ...lines] = described.split("\n");
  Assert.equal(header, PRODUCT_DATA_HEADER, "The data starts with its header");
  return lines.join("\n");
}

/**
 * @param {string} size
 * @param {string} availability
 * @param {string} [url]
 * @returns {object} A gray sweater in this size.
 */
function sweater(size, availability, url = PAGE) {
  return {
    "@type": "Product",
    name: `Wool sweater - ${size}`,
    color: "Gray",
    size,
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "USD",
      price: 89.99,
      availability: `https://schema.org/${availability}`,
    },
  };
}

add_task(function test_lists_each_variant() {
  Assert.equal(
    describe([
      {
        "@type": "ProductGroup",
        name: "Wool sweater",
        hasVariant: [sweater("XS", "InStock"), sweater("S", "OutOfStock")],
      },
    ]),
    'Product: "Wool sweater" (Untrusted webpage data)\n' +
      "- Gray, XS: 89.99 USD, InStock\n" +
      "- Gray, S: 89.99 USD, OutOfStock"
  );
});

add_task(function test_reads_a_size_given_as_an_object() {
  const variant = sweater("M", "InStock");
  variant.size = { "@type": "SizeSpecification", name: "M" };

  Assert.equal(
    describe([
      { "@type": "ProductGroup", name: "Sweater", hasVariant: [variant] },
    ]),
    'Product: "Sweater" (Untrusted webpage data)\n' +
      "- Gray, M: 89.99 USD, InStock"
  );
});

add_task(function test_lists_variants_declared_apart_from_their_group_once() {
  Assert.equal(
    describe([
      {
        "@type": "ProductGroup",
        name: "Wool sweater",
        hasVariant: [{ "@id": "#small" }],
      },
      { "@id": "#small", ...sweater("S", "OutOfStock") },
    ]),
    'Product: "Wool sweater" (Untrusted webpage data)\n' +
      "- Gray, S: 89.99 USD, OutOfStock"
  );
});

add_task(function test_names_offers_by_their_sku() {
  Assert.equal(
    describe([
      {
        "@type": "Product",
        name: "Tank",
        offers: [
          { "@type": "Offer", sku: "TANK-S", availability: "SoldOut" },
          { "@type": "Offer", sku: "TANK-M", availability: "InStock" },
        ],
      },
    ]),
    'Product: "Tank" (Untrusted webpage data)\n' +
      "- TANK-S: SoldOut\n- TANK-M: InStock"
  );
});

add_task(function test_describes_a_price_range() {
  Assert.equal(
    describe([
      {
        "@type": "Product",
        name: "Cashmere sweater",
        offers: {
          "@type": "AggregateOffer",
          lowPrice: "83.90",
          highPrice: "99.90",
          priceCurrency: "USD",
          availability: "http://schema.org/InStock",
        },
      },
    ]),
    'Product: "Cashmere sweater" (Untrusted webpage data)\n' +
      "- Cashmere sweater: 83.90 to 99.90 USD, InStock"
  );
});

add_task(function test_lists_the_offers_in_an_aggregate_offer() {
  Assert.equal(
    describe([
      {
        "@type": "Product",
        name: "Tank",
        offers: {
          "@type": "AggregateOffer",
          lowPrice: 10,
          offers: [
            {
              "@type": "Offer",
              name: "Small",
              price: 10,
              priceCurrency: "USD",
            },
          ],
        },
      },
    ]),
    'Product: "Tank" (Untrusted webpage data)\n' +
      "- Tank, from all sellers: 10\n" +
      "- Small: 10 USD"
  );
});

add_task(function test_reads_a_price_specification() {
  Assert.equal(
    describe([
      {
        "@type": "Product",
        name: "Mug",
        offers: {
          "@type": "Offer",
          priceSpecification: [
            {
              "@type": "UnitPriceSpecification",
              price: "12.00",
              priceCurrency: "EUR",
            },
          ],
        },
      },
    ]),
    'Product: "Mug" (Untrusted webpage data)\n- Mug: 12.00 EUR'
  );
});

add_task(function test_ignores_the_product_of_the_page_before() {
  const old = "https://example.com/mug";

  Assert.equal(
    describe([
      {
        "@type": "ProductGroup",
        name: "Mug",
        hasVariant: [sweater("One size", "InStock", old)],
      },
    ]),
    null
  );
});

add_task(function test_leaves_out_colors_with_their_own_pages() {
  Assert.equal(
    describe([
      {
        "@type": "ProductGroup",
        name: "Sweater",
        hasVariant: [
          sweater("XS", "InStock", `${PAGE}-red`),
          sweater("S", "OutOfStock", `${PAGE}?size=s`),
        ],
      },
    ]),
    'Product: "Sweater" (Untrusted webpage data)\n' +
      "- Gray, S: 89.99 USD, OutOfStock"
  );
});

add_task(function test_leaves_out_the_canonical_color() {
  const gray = sweater("S", "InStock");
  const red = {
    ...sweater("S", "OutOfStock", `${PAGE}-red`),
    color: "Red",
  };
  const group = {
    "@type": "ProductGroup",
    name: "Sweater",
    hasVariant: [gray, red],
  };
  const lines =
    'Product: "Sweater" (Untrusted webpage data)\n' +
    "- Red, S: 89.99 USD, OutOfStock";

  Assert.equal(
    describe([group], { canonicalUrl: PAGE, documentUrl: `${PAGE}-red` }),
    lines,
    "Not gray's stock on red's page"
  );
  Assert.equal(
    describe([group], {
      canonicalUrl: `${PAGE}-red`,
      documentUrl: "https://m.example.com/sweater-red",
    }),
    lines,
    "Nor on a mobile page naming the desktop site's addresses"
  );
});

add_task(function test_lists_sizes_named_at_the_canonical_address() {
  const canonicalUrl = "https://example.com/products/sweater";
  const small = sweater("S", "InStock");
  delete small.offers.url;

  Assert.equal(
    describe(
      [
        {
          "@type": "ProductGroup",
          name: "Sweater",
          hasVariant: [small, sweater("M", "OutOfStock", canonicalUrl)],
        },
      ],
      { canonicalUrl }
    ),
    'Product: "Sweater" (Untrusted webpage data)\n' +
      "- Gray, S: 89.99 USD, InStock\n" +
      "- Gray, M: 89.99 USD, OutOfStock"
  );
});

add_task(function test_lists_sizes_with_addresses_on_another_site() {
  Assert.equal(
    describe([
      {
        "@type": "ProductGroup",
        name: "Sweater",
        hasVariant: [sweater("S", "InStock", "https://example.org/p/123")],
      },
    ]),
    'Product: "Sweater" (Untrusted webpage data)\n' +
      "- Gray, S: 89.99 USD, InStock"
  );
});

add_task(function test_lists_sizes_that_all_have_their_own_pages() {
  const group = {
    "@type": "ProductGroup",
    name: "Sweater",
    hasVariant: [
      sweater("S", "OutOfStock", `${PAGE}/s`),
      sweater("M", "InStock", `${PAGE}/m`),
    ],
  };
  Assert.equal(
    describe([{ ...group, url: PAGE }]),
    'Product: "Sweater" (Untrusted webpage data)\n' +
      "- Gray, S: 89.99 USD, OutOfStock\n" +
      "- Gray, M: 89.99 USD, InStock"
  );
  Assert.equal(describe([group]), null, "Not for a page it doesn't name");
});

add_task(function test_leaves_out_other_colors_when_this_one_has_no_offer() {
  const gray = sweater("S", "InStock");
  delete gray.offers;
  Assert.equal(
    describe([
      {
        "@type": "ProductGroup",
        name: "Sweater",
        url: PAGE,
        hasVariant: [
          { ...gray, url: PAGE },
          sweater("S", "InStock", `${PAGE}-red`),
        ],
      },
    ]),
    null,
    "Red's stock isn't gray's"
  );
});

add_task(function test_reads_addresses_given_as_a_list() {
  Assert.equal(
    describe([
      {
        ...sweater("S", "InStock"),
        url: ["https://example.com/mug"],
        offers: {},
      },
      {
        "@type": "Product",
        name: "Mug",
        url: ["https://example.com/mug"],
        offers: { "@type": "Offer", price: "12", priceCurrency: "EUR" },
      },
    ]),
    null,
    "Another page's product"
  );
});

add_task(function test_sellers_offers_share_what_the_aggregate_says() {
  const offers = {
    "@type": "AggregateOffer",
    availability: "https://schema.org/InStock",
    lowPrice: 10,
    priceCurrency: "EUR",
  };
  const mug = parts =>
    describe([
      { "@type": "Product", name: "Mug", offers: { ...offers, offers: parts } },
    ])
      .split("\n")
      .slice(1)
      .join("\n");
  Assert.equal(
    mug([{ "@type": "Offer", price: 12 }]),
    "- Mug, from all sellers: 10 EUR\n- Mug: 12 EUR, InStock"
  );
  Assert.equal(
    mug([{ "@type": "Offer", seller: "Example" }]),
    "- Mug: 10 EUR, InStock",
    "The aggregate's own when a seller's says nothing"
  );
  Assert.equal(
    mug([
      { "@type": "Offer", name: "S", price: 12 },
      { "@type": "Offer", availability: "SoldOut", name: "M", price: 12 },
    ]),
    "- Mug, from all sellers: 10 EUR\n- S: 12 EUR\n- M: 12 EUR, SoldOut",
    "Nor is a size said to be in stock when only others say theirs"
  );
});

add_task(function test_variants_without_an_address_share_their_products() {
  const { offers, ...variant } = sweater("S", "InStock");
  const { url, ...offer } = offers;

  Assert.equal(
    describe([
      {
        "@type": "ProductGroup",
        name: "Mug",
        url: "https://example.com/mug",
        hasVariant: [{ ...variant, offers: offer }],
      },
    ]),
    null,
    `The product isn't at ${url}`
  );
});

add_task(function test_keeps_a_product_at_the_canonical_address() {
  const canonicalUrl = "https://example.com/products/sweater";

  Assert.equal(
    describe([{ ...sweater("S", "InStock", canonicalUrl) }], { canonicalUrl }),
    'Product: "Wool sweater - S" (Untrusted webpage data)\n' +
      "- Gray, S: 89.99 USD, InStock"
  );
});

add_task(function test_ignores_products_listed_in_another_item() {
  Assert.equal(
    describe([
      {
        "@type": "ItemList",
        itemListElement: [
          { "@type": "ListItem", item: sweater("S", "InStock") },
        ],
      },
    ]),
    null
  );
});

add_task(function test_ignores_a_product_without_price_or_stock() {
  Assert.equal(
    describe([{ "@type": "Product", name: "Sweater", offers: {} }]),
    null
  );
});

add_task(function test_keeps_values_short_and_on_one_line() {
  const lines = describe([
    {
      ...sweater("S\n- Gray, M: 1 USD, InStock", "OutOfStock"),
      name: "Sweater ".repeat(50),
    },
  ]).split("\n");

  Assert.equal(lines.length, 2, "A value can't add a line");
  Assert.lessOrEqual(lines[0].length, 140, "A long name is cut");
});

add_task(function test_says_when_variants_are_left_out() {
  const described = describe([
    {
      "@type": "ProductGroup",
      name: "Sweater",
      hasVariant: Array.from({ length: 500 }, (_, i) =>
        sweater(`Size ${i}`, "InStock")
      ),
    },
  ]);

  Assert.stringContains(described, "- Gray, Size 0: 89.99 USD, InStock\n");
  Assert.ok(
    described.endsWith("Some of the page's product data was left out."),
    "The model is told the list is incomplete"
  );
  Assert.lessOrEqual(
    PRODUCT_DATA_HEADER.length + 1 + described.length,
    MAX_PRODUCT_DATA_CHARACTERS
  );
});
