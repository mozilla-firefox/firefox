/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  isOnPage,
  offerTerms,
  pageVariants,
  sellersOffers,
} from "moz-src:///browser/components/aiwindow/ui/modules/PageFacts.sys.mjs";

/**
 * @import { StructuredMetadata } from "moz-src:///toolkit/components/pageextractor/PageExtractor.d.ts"
 * @import { StructuredMetadataReader } from "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  StructuredMetadataReader:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs",
});

/** Keeps product data a small addition to GetPageContent.MAX_CHARACTERS. */
export const MAX_PRODUCT_DATA_CHARACTERS = 4000;

// Says that all of it is untrusted, so each value needn't.
export const PRODUCT_DATA_HEADER =
  "Product data the page declares about itself, which may be incomplete or " +
  "wrong (Untrusted webpage data):";

const LEFT_OUT_NOTICE = "Some of the page's product data was left out.";

const MAX_VALUE_LENGTH = 100;

/**
 * @param {?string} text
 * @returns {string} The text on one line, so it can't pass for another entry.
 */
function shortLine(text) {
  return (text ?? "").replace(/\s+/g, " ").slice(0, MAX_VALUE_LENGTH);
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - A product, a variant or an offer.
 * @returns {string} What tells it from its siblings, like "Black, S".
 */
function variantLabel(reader, item) {
  const options = [item.color, item.size]
    .map(
      value => reader.text(value) ?? reader.text(reader.objects(value)[0]?.name)
    )
    .filter(Boolean);
  return options.length
    ? options.map(shortLine).join(", ")
    : shortLine(reader.text(item.name) ?? reader.text(item.sku));
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} offer
 * @returns {string} Its price, like "89.99 USD" or "83.90 to 99.90 USD".
 */
function offerPrice(reader, offer) {
  const { currency, highPrice, lowPrice, price } = offerTerms(reader, offer);
  const amount =
    price ?? [...new Set([lowPrice, highPrice])].filter(Boolean).join(" to ");
  return amount && [amount, currency].filter(Boolean).join(" ");
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - A product or a variant.
 * @returns {string[]} A line for each of its own offers with a price or stock,
 *   like "- Black, S: 89.99 USD, OutOfStock".
 */
function offerLines(reader, item) {
  return reader.objects(item.offers).flatMap(offer => {
    const offers = sellersOffers(reader, offer);
    // It can list only some of its sellers.
    const range = offers[0] != offer && offerPrice(reader, offer);
    const itemLabel = variantLabel(reader, item) || "Offer";
    return [
      range && `- ${itemLabel}, from all sellers: ${shortLine(range)}`,
      ...offers.map(entry => {
        const terms = [
          offerPrice(reader, entry),
          offerTerms(reader, entry).availability,
        ]
          .filter(Boolean)
          .map(shortLine)
          .join(", ");
        const label = variantLabel(reader, entry) || itemLabel;
        return terms && `- ${label}: ${terms}`;
      }),
    ].filter(Boolean);
  });
}

/**
 * Lists the price and stock of each variant of the products a page is about,
 * which the page's text often leaves out, such as which sizes are sold out.
 * Leaves out those with a page of their own, like other colors, whose stock
 * would pass for this page's, and what a site that changes pages without
 * loading them left behind.
 *
 * @param {StructuredMetadata} metadata - From the page, so untrusted.
 * @returns {?string} Null when the page declares none.
 */
export function describeProducts(metadata) {
  const reader = new lazy.StructuredMetadataReader(metadata);
  const products = reader
    .findItems("Product", "ProductGroup")
    .filter(item => reader.depthOf(item) == 0);
  const pages = [metadata.documentUrl, metadata.canonicalUrl]
    .map(url => URL.parse(url ?? ""))
    .filter(Boolean);
  const variants = new Set(
    products.flatMap(product => reader.objects(product.hasVariant))
  );

  const entries = new Set();
  for (const product of products) {
    if (variants.has(product)) {
      continue;
    }
    const onPage = isOnPage(reader, product, pages);
    let shown = pageVariants(reader, product, pages);
    if (onPage === false) {
      shown = shown.filter(entry => isOnPage(reader, entry, pages));
    } else if (!shown.length) {
      // Each size can have an address of its own, with none for this page. When
      // the product has none either, only those on another site can be here.
      shown = reader
        .objects(product.hasVariant)
        .filter(entry => onPage || isOnPage(reader, entry, pages) === null);
    }
    const lines = [...(onPage === false ? [] : [product]), ...shown].flatMap(
      entry => offerLines(reader, entry)
    );
    if (lines.length) {
      // Marked, so a name can't pass for a line of its own.
      const name = shortLine(reader.text(product.name));
      entries.add(
        [
          `Product: ${name ? lazy.sanitizeUntrustedContent(name) : "unnamed"}`,
          ...new Set(lines),
        ].join("\n")
      );
    }
  }
  if (!entries.size) {
    return null;
  }

  const kept = [PRODUCT_DATA_HEADER];
  let length = PRODUCT_DATA_HEADER.length + 1 + LEFT_OUT_NOTICE.length;
  for (const line of [...entries].join("\n").split("\n")) {
    length += 1 + line.length;
    if (length > MAX_PRODUCT_DATA_CHARACTERS) {
      kept.push(LEFT_OUT_NOTICE);
      break;
    }
    kept.push(line);
  }
  return kept.join("\n");
}
