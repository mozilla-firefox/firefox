/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// @ts-check

/**
 * @import { JsonObject, JsonValue, StructuredMetadata } from './PageExtractor.d.ts'
 */

/**
 * The ways a page writes a schema.org type other than as a bare term.
 */
const SCHEMA_ORG_PREFIXES = [
  "https://schema.org/",
  "http://schema.org/",
  "schema:",
];

/**
 * @param {string} name - A type or an enumeration value as the page wrote it,
 *   e.g. "Recipe", "schema:Recipe" or "https://schema.org/InStock".
 * @returns {string} The name without its schema.org prefix.
 */
export function schemaOrgName(name) {
  const prefix = SCHEMA_ORG_PREFIXES.find(candidate =>
    name.startsWith(candidate)
  );
  return prefix ? name.slice(prefix.length) : name;
}

/**
 * @param {JsonValue | undefined} value
 * @returns {string | null} The `@id` of a reference, which is an object with
 *   an `@id` and nothing else but perhaps a `@type`.
 */
function referenceId(value) {
  if (!value || typeof value != "object" || Array.isArray(value)) {
    return null;
  }
  const id = value["@id"];
  return typeof id == "string" &&
    Object.keys(value).every(key => key == "@id" || key == "@type")
    ? id
    : null;
}

/**
 * Tools for reading PageExtractorParent#getStructuredMetadata: finds
 * schema.org items, follows their references, reads their properties and the
 * meta tags, and resolves URLs. Which item or tag a page is best described by is left to each
 * feature. Values come from the page and are untrusted.
 */
export class StructuredMetadataReader {
  /** @type {StructuredMetadata} */
  #metadata;
  /** @type {JsonObject[]} */
  #items = [];
  /** @type {Map<string, JsonObject>} */
  #itemsById = new Map();
  /** @type {Map<JsonObject, number>} */
  #depths = new Map();

  /**
   * @param {StructuredMetadata} structuredMetadata
   */
  constructor(structuredMetadata) {
    this.#metadata = structuredMetadata;
    for (const block of structuredMetadata.jsonLd) {
      this.#collect(block);
    }
    // A reference only repeats the type of the item it points to.
    this.#items = this.#items.filter(item => {
      const id = referenceId(item);
      return id === null || !this.#itemsById.has(id);
    });
  }

  /**
   * Walks a JSON-LD block without recursion, as a page can nest it deeply.
   *
   * @param {JsonValue} block
   */
  #collect(block) {
    /** @type {Array<[JsonValue, number]>} */
    const pending = [[block, 0]];
    while (pending.length) {
      const [value, depth] = pending.pop();
      if (!value || typeof value != "object") {
        continue;
      }
      const children = Array.isArray(value)
        ? value
        : Object.keys(value)
            .filter(key => key != "@context")
            .map(key => value[key]);
      const inside = value["@type"] !== undefined ? 1 : 0;
      for (let i = children.length - 1; i >= 0; i--) {
        // What a page says it is about isn't a part of the page.
        const part = children[i] !== value.mainEntity;
        pending.push([children[i], part ? depth + inside : depth]);
      }
      if (Array.isArray(value)) {
        continue;
      }
      if (value["@type"] !== undefined) {
        this.#items.push(value);
        this.#depths.set(value, depth);
      }
      const id = value["@id"];
      if (typeof id == "string" && referenceId(value) === null) {
        // An untyped object with an @id only repeats some of an item's
        // properties, so the typed item wins wherever it is on the page.
        const known = this.#itemsById.get(id);
        if (
          !known ||
          (known["@type"] === undefined && value["@type"] !== undefined)
        ) {
          this.#itemsById.set(id, value);
        }
      }
    }
  }

  /**
   * Every typed JSON-LD item, nested ones included, in document order. A
   * reference to an item the page has is not listed again.
   *
   * @returns {JsonObject[]}
   */
  get items() {
    return [...this.#items];
  }

  /**
   * Schema.org subtypes are not inferred, so list the ones the feature
   * handles, e.g. findItems("Event", "MusicEvent", "SportsEvent").
   *
   * @param {...string} types - Schema.org type names.
   * @returns {JsonObject[]} Items of any of these types in
   *   document order, written as a term, a compact IRI or an IRI.
   */
  findItems(...types) {
    return this.#items.filter(item =>
      [item["@type"]]
        .flat()
        .some(
          type => typeof type == "string" && types.includes(schemaOrgName(type))
        )
    );
  }

  /**
   * Items a block or its `@graph` declares are at depth 0, as is a page's
   * `mainEntity`. Deeper ones are parts of another item, such as variants.
   *
   * @param {JsonObject} item - One of `items`.
   * @returns {number} How many typed items it sits inside.
   */
  depthOf(item) {
    return this.#depths.get(item);
  }

  /**
   * @param {JsonValue | undefined} value - A property value.
   * @returns {JsonValue | undefined} The item a `{ "@id" }` reference points
   *   to, or the value itself when it is not a reference to an item on the
   *   page.
   */
  resolve(value) {
    const id = referenceId(value);
    return (id !== null && this.#itemsById.get(id)) || value;
  }

  /**
   * A property can hold one item, a list of them, or references to them.
   *
   * @param {JsonValue | undefined} value - A property value.
   * @returns {JsonObject[]} Its items, with references followed.
   */
  objects(value) {
    /** @type {JsonObject[]} */
    const objects = [];
    for (const entry of [value].flat()) {
      const resolved = this.resolve(entry);
      if (resolved && typeof resolved == "object" && !Array.isArray(resolved)) {
        objects.push(resolved);
      }
    }
    return objects;
  }

  /**
   * A property can hold text as a string, a number, a `{ "@value" }` object,
   * or a list of those.
   *
   * @param {JsonValue | undefined} value - A property value.
   * @returns {string | null} The first one as trimmed text, or null when it
   *   is blank or not text.
   */
  text(value) {
    const first = Array.isArray(value) ? value[0] : value;
    const plain =
      first && typeof first == "object" && !Array.isArray(first)
        ? first["@value"]
        : first;
    if (typeof plain == "number") {
      return String(plain);
    }
    return typeof plain == "string" && plain.trim() ? plain.trim() : null;
  }

  /**
   * @param {string} name - A meta name or property, in any case.
   * @returns {string[]} Its values in document order.
   */
  metaValues(name) {
    const lowercased = name.toLowerCase();
    return this.#metadata.metaTags
      .filter(tag => tag.name == lowercased)
      .map(tag => tag.value);
  }

  /**
   * Pages write URLs relative, or with schemes like javascript:, so resolve
   * one before loading or showing it.
   *
   * @param {JsonValue | undefined} value - A URL as the page wrote it.
   * @returns {string | null} An absolute http(s) URL, or null when the value
   *   is not one and cannot be resolved to one.
   */
  resolveUrl(value) {
    if (typeof value != "string" || !value.trim()) {
      return null;
    }
    const url = URL.parse(value, this.#metadata.baseUrl ?? undefined);
    return url?.protocol == "https:" || url?.protocol == "http:"
      ? url.href
      : null;
  }
}
