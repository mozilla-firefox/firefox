/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const EMPTY_METADATA = {
  truncated: false,
  documentUrl: null,
  baseUrl: null,
  title: null,
  canonicalUrl: null,
  language: null,
  metaTags: [],
  jsonLd: [],
};

add_task(async function test_structured_metadata_reader_mode() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { getPageExtractor, cleanup } = await html`
    <meta name="description" content="Original description" />
    <article>
      <h1>Structured metadata in reader mode</h1>
      <p>
        ${"Reader mode presents an article without the original page metadata. ".repeat(
          100
        )}
      </p>
    </article>
  `;
  try {
    Assert.deepEqual(
      (await getPageExtractor().getStructuredMetadata()).metaTags,
      [{ name: "description", value: "Original description" }],
      "The original page exposes its metadata."
    );
    await toggleReaderMode();
    Assert.deepEqual(
      await getPageExtractor().getStructuredMetadata(),
      EMPTY_METADATA,
      "Reader mode does not expose metadata from the replaced page."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_structured_metadata_headless() {
  const { PageExtractorParent } = ChromeUtils.importESModule(
    "resource://gre/actors/PageExtractorParent.sys.mjs"
  );
  const page = MLTestUtils.serveHTML().html`
    <meta name="description" content="Headless description" />
    <script type="application/ld+json">{ "@type": "Recipe" }</script>
    <p>Headless page.</p>
  `;
  try {
    const result = await PageExtractorParent.getHeadlessExtractor({
      urlString: page.url,
      callback: (actor, traceId) => actor.getStructuredMetadata(traceId),
    });
    Assert.deepEqual(
      result,
      {
        truncated: false,
        documentUrl: page.url,
        baseUrl: page.url,
        title: null,
        canonicalUrl: null,
        language: null,
        metaTags: [{ name: "description", value: "Headless description" }],
        jsonLd: [{ "@type": "Recipe" }],
      },
      "A page loaded in a hidden browser gives the same metadata as a tab."
    );
  } finally {
    await page.cleanup();
  }
});

add_task(async function test_meta_tags_keep_order_and_conflicts() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { getPageExtractor, cleanup } = await html`
    <meta name="viewport" content="width=device-width" />
    <meta name="csrf-token" content="secret-token" />
    <meta name="description" content="HTML description" />
    <meta name="Keywords" content="soup, winter" />
    <meta property="og:description" content="Open Graph description" />
    <meta property="og:image" content="https://example.com/first.jpg" />
    <meta property="og:image" content="https://example.com/second.jpg" />
    <meta property="article:published_time" content="2026-10-05" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta property="twitter:description" content="Twitter description" />
    <meta property="og:title" content="" />
    <meta property="og:site_name" name="twitter:site" content="@example" />
    <meta property="og:title&#10;og:forged" content="Forged" />
    <meta property="og:${"n".repeat(1000)}" content="Long name" />
    <p>Soup.</p>
  `;
  try {
    Assert.deepEqual(
      (await getPageExtractor().getStructuredMetadata()).metaTags,
      [
        { name: "description", value: "HTML description" },
        { name: "keywords", value: "soup, winter" },
        { name: "og:description", value: "Open Graph description" },
        { name: "og:image", value: "https://example.com/first.jpg" },
        { name: "og:image", value: "https://example.com/second.jpg" },
        { name: "article:published_time", value: "2026-10-05" },
        { name: "twitter:card", value: "summary_large_image" },
        { name: "twitter:description", value: "Twitter description" },
        { name: "og:site_name", value: "@example" },
        { name: "twitter:site", value: "@example" },
      ],
      "SEO and social tags keep their order, repeats and conflicts, while " +
        "unrelated and empty tags, and names with whitespace or over the " +
        "length limit, are left out."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_no_metadata() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { tab, getPageExtractor, cleanup } = await html`
    <p>A page with no metadata.</p>
  `;
  try {
    const metadata = await getPageExtractor().getStructuredMetadata();
    Assert.equal(
      metadata.documentUrl,
      tab.linkedBrowser.currentURI.spec,
      "The document's address is given."
    );
    Assert.equal(
      metadata.baseUrl,
      tab.linkedBrowser.currentURI.spec,
      "Without a <base>, the base URL is the document's own."
    );
    Assert.deepEqual(
      { ...metadata, documentUrl: null, baseUrl: null },
      EMPTY_METADATA,
      "A page without metadata produces empty collections."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_json_ld_blocks_are_kept_as_written() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": "#org", name: "Example Co" },
      {
        "@type": "Product",
        "@id": "https://example.com/p",
        name: "First name",
        brand: { "@id": "#org" },
      },
    ],
  };
  const conflicting = [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      "@id": "https://example.com/p",
      name: "Second name",
    },
  ];
  const { getPageExtractor, cleanup } = await html`
    <script type="application/ld+json">
      ${JSON.stringify(graph)}
    </script>
    <script type="application/ld+json">
      ${JSON.stringify(conflicting)}
    </script>
  `;
  try {
    Assert.deepEqual(
      (await getPageExtractor().getStructuredMetadata()).jsonLd,
      [graph, conflicting],
      "Each block is returned as written, and conflicting blocks stay separate."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_json_ld_invalid_blocks_do_not_block_others() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { getPageExtractor, cleanup } = await html`
    <script type="application/ld+json">
      { this is not valid json }
    </script>
    <script type="application/ld+json">
      "just a string"
    </script>
    <script type="application/ld+json"></script>
    <script type="APPLICATION/LD+JSON">
      { "@context": "https://schema.org/", "@type": "Product" }
    </script>
    <p>one two three</p>
  `;
  try {
    const { jsonLd, truncated } =
      await getPageExtractor().getStructuredMetadata();
    const { structuredDataTypes, wordCount } =
      await getPageExtractor().getPageMetadata();
    Assert.deepEqual(
      jsonLd,
      [{ "@context": "https://schema.org/", "@type": "Product" }],
      "Valid blocks are read after invalid ones."
    );
    Assert.strictEqual(
      truncated,
      false,
      "Skipping blocks the page wrote wrong is not truncation."
    );
    Assert.deepEqual(
      structuredDataTypes,
      ["Product"],
      "getPageMetadata reads the same blocks."
    );
    Assert.equal(wordCount, 3, "The rest of the page metadata is unaffected.");
  } finally {
    await cleanup();
  }
});

add_task(async function test_hostile_metadata_is_bounded() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const depth = 15_000;
  const deep = '{"a":'.repeat(depth) + "{}" + "}".repeat(depth);
  const huge = JSON.stringify({ "@type": "Thing", name: "x".repeat(200_000) });
  const { getPageExtractor, cleanup } = await html`
    <meta name="description" content=${"d".repeat(100_000)} />
    ${'<meta name="keywords" content="k" />'.repeat(100)}
    <script type="application/ld+json">
      ${huge}
    </script>
    <script type="application/ld+json">
      ${deep}
    </script>
    <script type="application/ld+json">
      { "@type": "Recipe" }
    </script>
  `;
  try {
    const { metaTags, jsonLd, truncated } =
      await getPageExtractor().getStructuredMetadata();
    Assert.ok(truncated, "The limits are visible to callers.");
    Assert.ok(
      metaTags.every(tag => tag.name == "keywords"),
      "A meta value too long to keep is left out whole in the content process."
    );
    Assert.equal(metaTags.length, 50, "The number of meta tags is capped.");
    Assert.deepEqual(
      jsonLd,
      [{ "@type": "Recipe" }],
      "Blocks too large or too deeply nested are left out, and later blocks " +
        "are still read."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_truncated_only_reports_values_callers_receive() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const ignored = await html`
    <meta name="description" content="Short description" />
    <meta name="csrf-token" content=${"c".repeat(2000)} />
    <p>Page.</p>
  `;
  try {
    const metadata = await ignored.getPageExtractor().getStructuredMetadata();
    Assert.deepEqual(
      metadata.metaTags,
      [{ name: "description", value: "Short description" }],
      "The tag outside the allowlist is not returned."
    );
    Assert.strictEqual(
      metadata.truncated,
      false,
      "A long value on a tag that is left out does not count as truncation."
    );
  } finally {
    await ignored.cleanup();
  }

  const tooLong = await html`
    <title>${"t".repeat(2000)}</title>
    <link rel="canonical" href=${"/" + "p".repeat(2000)} />
    <meta
      property="og:image"
      content=${"https://example.com/" + "i".repeat(2000)}
    />
    <meta name="description" content="Short description" />
    <p>Page.</p>
  `;
  try {
    const metadata = await tooLong.getPageExtractor().getStructuredMetadata();
    Assert.strictEqual(
      metadata.title,
      null,
      "A title too long to keep is left out whole."
    );
    Assert.strictEqual(
      metadata.canonicalUrl,
      null,
      "A canonical URL too long to keep is left out, not cut into another URL."
    );
    Assert.deepEqual(
      metadata.metaTags,
      [{ name: "description", value: "Short description" }],
      "An allowlisted value too long to keep is left out whole."
    );
    Assert.strictEqual(
      metadata.truncated,
      true,
      "Leaving out a value the caller would receive counts as truncation."
    );
  } finally {
    await tooLong.cleanup();
  }
});

add_task(async function test_oversized_json_ld_block_is_skipped() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const huge = JSON.stringify({ "@type": "Thing", name: "x".repeat(150_000) });
  const { getPageExtractor, cleanup } = await html`
    <script type="application/ld+json">
      ${huge}
    </script>
    <script type="application/ld+json">
      { "@type": "Recipe" }
    </script>
  `;
  try {
    const { jsonLd, truncated } =
      await getPageExtractor().getStructuredMetadata();
    Assert.deepEqual(
      jsonLd,
      [{ "@type": "Recipe" }],
      "The oversized block is skipped and the later small block is extracted."
    );
    Assert.strictEqual(
      truncated,
      true,
      "Skipping a block is reported to callers."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_invalid_json_ld_counts_against_the_budget() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const invalid = `{ "@type": "Thing", "name": "${"x".repeat(60_000)}" `;
  const { getPageExtractor, cleanup } = await html`
    <script type="application/ld+json">
      ${invalid}
    </script>
    <script type="application/ld+json">
      ${invalid}
    </script>
    <script type="application/ld+json">
      { "@type": "Recipe" }
    </script>
  `;
  try {
    const { jsonLd, truncated } =
      await getPageExtractor().getStructuredMetadata();
    Assert.deepEqual(
      jsonLd,
      [{ "@type": "Recipe" }],
      "The small valid block after the invalid ones is still read."
    );
    Assert.strictEqual(
      truncated,
      true,
      "The first invalid block spent the budget the second one needed."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_too_deeply_nested_json_ld_is_reported() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const nested = depth =>
    '{"a":'.repeat(depth - 1) + "{}" + "}".repeat(depth - 1);
  const { getPageExtractor, cleanup } = await html`
    <script type="application/ld+json">
      ${nested(15_000)}
    </script>
    <script type="application/ld+json">
      ${nested(65)}
    </script>
    <script type="application/ld+json">
      "just a string"
    </script>
    <script type="application/ld+json">
      { "@type": "Recipe" }
    </script>
  `;
  try {
    const { jsonLd, truncated } =
      await getPageExtractor().getStructuredMetadata();
    Assert.deepEqual(
      jsonLd,
      [{ "@type": "Recipe" }],
      "The blocks nested past the limit and the string are left out."
    );
    Assert.strictEqual(
      truncated,
      true,
      "Dropping a valid block for its depth is reported to callers."
    );
  } finally {
    await cleanup();
  }

  const atLimit = await html`
    <script type="application/ld+json">
      ${nested(64)}
    </script>
  `;
  try {
    const { jsonLd, truncated } = await atLimit
      .getPageExtractor()
      .getStructuredMetadata();
    Assert.deepEqual(
      jsonLd,
      [JSON.parse(nested(64))],
      "A block at the limit is kept."
    );
    Assert.strictEqual(truncated, false, "Nothing was left out.");
  } finally {
    await atLimit.cleanup();
  }
});

add_task(async function test_url_is_null_for_non_http_documents() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    'data:text/html,<meta name="description" content="Inline page">',
    true
  );
  try {
    const metadata = await tab.linkedBrowser.browsingContext.currentWindowGlobal
      .getActor("PageExtractor")
      .getStructuredMetadata();
    Assert.strictEqual(
      metadata.baseUrl,
      null,
      "A data: document has no URL to resolve against."
    );
    Assert.strictEqual(
      metadata.documentUrl,
      null,
      "Its address is not http(s), so it is left out."
    );
    Assert.deepEqual(
      metadata.metaTags,
      [{ name: "description", value: "Inline page" }],
      "Its metadata is still read."
    );
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_url_over_the_length_limit_is_left_out() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { tab, getPageExtractor, cleanup } = await html`
    <meta name="description" content="Long address" />
    <p>Page.</p>
  `;
  const setBaseUrlLength = length =>
    SpecialPowers.spawn(tab.linkedBrowser, [length], targetLength => {
      const { document, location } = content;
      const base =
        document.querySelector("base") ??
        document.head.appendChild(document.createElement("base"));
      base.href =
        location.origin +
        "/" +
        "u".repeat(targetLength - location.origin.length - 1);
      return document.baseURI;
    });
  try {
    const atLimit = await setBaseUrlLength(1000);
    Assert.equal(atLimit.length, 1000, "The base URL is exactly at the limit.");
    let metadata = await getPageExtractor().getStructuredMetadata();
    Assert.strictEqual(
      metadata.baseUrl,
      atLimit,
      "A URL at the limit is kept."
    );
    Assert.strictEqual(metadata.truncated, false, "Nothing was left out.");

    const overLimit = await setBaseUrlLength(1001);
    Assert.equal(overLimit.length, 1001, "The base URL is one over the limit.");
    metadata = await getPageExtractor().getStructuredMetadata();
    Assert.strictEqual(
      metadata.baseUrl,
      null,
      "A URL over the limit is left out, not cut into another URL."
    );
    Assert.strictEqual(metadata.truncated, true, "Leaving it out is reported.");
    Assert.deepEqual(
      metadata.metaTags,
      [{ name: "description", value: "Long address" }],
      "The rest of the metadata is still read."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_document_fields() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { tab, getPageExtractor, cleanup } = await html`
    <title>Soupe aux tomates</title>
    <base href="/recettes/#haut" />
    <link rel="Canonical" href="soupe" />
    <p>Soupe.</p>
  `;
  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.document.documentElement.lang = "FR-ca";
    });
    const { documentUrl, baseUrl, title, canonicalUrl, language } =
      await getPageExtractor().getStructuredMetadata();
    Assert.equal(
      documentUrl,
      tab.linkedBrowser.currentURI.spec,
      "The document URL is the page's address, whatever its <base> says."
    );
    Assert.equal(
      baseUrl,
      new URL("/recettes/#haut", tab.linkedBrowser.currentURI.spec).href,
      "The base URL is the one the page set with <base>, hash included."
    );
    Assert.equal(
      title,
      "Soupe aux tomates",
      "The document title is returned as written."
    );
    Assert.equal(
      canonicalUrl,
      new URL("soupe", baseUrl).href,
      "The canonical link resolves against the same base URL."
    );
    Assert.equal(
      language,
      "fr-CA",
      "The root element's lang attribute is given as a normalized tag."
    );
  } finally {
    await cleanup();
  }
});

add_task(async function test_canonical_url_and_language_must_be_valid() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { tab, getPageExtractor, cleanup } = await html`
    <link rel="canonical" href="javascript:alert(1)" />
    <p>Page.</p>
  `;
  try {
    await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      content.document.documentElement.lang = "not a language";
    });
    const { canonicalUrl, language, truncated } =
      await getPageExtractor().getStructuredMetadata();
    Assert.strictEqual(
      canonicalUrl,
      null,
      "A canonical URL that is not http(s) is left out."
    );
    Assert.strictEqual(
      language,
      null,
      "A lang attribute that is not a language tag is left out."
    );
    Assert.strictEqual(truncated, false, "Neither counts as truncation.");
  } finally {
    await cleanup();
  }
});
