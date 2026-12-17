/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * What a page is and the facts it declares, read on the device for each
 * browser's document.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { KINDS } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsKinds.sys.mjs";

/**
 * @import { StructuredMetadata } from "moz-src:///toolkit/components/pageextractor/PageExtractor.d.ts"
 * @import { StructuredMetadataReader } from "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  AgentPageDetector:
    "moz-src:///browser/components/aiwindow/ui/modules/AgentPageDetector.sys.mjs",
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
  schemaOrgName:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  StructuredMetadataReader:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs",
  // How many times to read again a page that still declares the one before,
  // as a site that changes pages without loading them can.
  readRetries: { pref: "browser.smartwindow.actionsToolbar.pageInfoRetries" },
  // How long a page's actions wait at most for its first read, and between
  // reads of a page that still declares the one before.
  readWaitMs: { pref: "browser.smartwindow.actionsToolbar.pageInfoWaitMs" },
  // How many pages each browser remembers what they declared for.
  recentPages: { pref: "browser.smartwindow.actionsToolbar.suggestionCache" },
});

const SOLD_OUT = new Set([
  "BackOrder",
  "Discontinued",
  "OutOfStock",
  "SoldOut",
]);

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} product - The product the page is about, or nothing when
 *   only its Open Graph tags say it's a product.
 * @returns {{brand: ?string, line: ?string}} Its brand, or else the site's
 *   name, and the first word of its name after that brand.
 */
export function productNames(reader, product) {
  const brand = (
    reader.text(reader.objects(product.brand)[0]?.name) ??
    reader.text(product.brand) ??
    reader.metaValues("product:brand")[0] ??
    reader.metaValues("og:site_name")[0]
  )
    ?.replace(/[®™©]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const name = reader.text(product.name) ?? reader.metaValues("og:title")[0];
  const [first, second] = (name ?? "").split(/\s+/);
  const line = first?.toLowerCase() == brand?.toLowerCase() ? second : first;
  return {
    // Short, so a label can't hold a sentence.
    brand: brand?.length <= 30 ? brand : null,
    line: /^[\p{L}\p{N}][\p{L}\p{N}.-]{2,19}$/u.test(line) ? line : null,
  };
}

/**
 * @param {?string} text - A price as the page wrote it, like "1.299,00 €".
 * @returns {number} Its amount, or NaN unless it reads only one way: digits
 *   grouped by thousands with one kind of separator, then at most two
 *   decimals after the other kind, so not a range like "10-20".
 */
function parseAmount(text) {
  // Only strip surrounding text. A separator between amounts can mark a range.
  const match = text?.match(
    /^[^\d.,-]*(\d{1,3}(?:([.,\s])\d{3}(?:\2\d{3})*)?|\d+)(?:([.,])(\d{1,2}))?[^\d.,-]*$/
  );
  if (!match || (match[2] && match[2] == match[3])) {
    return NaN;
  }
  const amount = Number(`${match[1].replace(/\D/g, "")}.${match[4] ?? 0}`);
  return Number.isFinite(amount) ? amount : NaN;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - What the page offers, like a product or a trip.
 * @returns {{price?: string, soldOut: boolean}} The first offer's price,
 *   formatted, or the page's price meta tags', and whether every offer is
 *   sold out. A product's variants' offers count as its own.
 */
export function offerFacts(reader, item) {
  const offers = [item, ...reader.objects(item.hasVariant)].flatMap(entry =>
    reader.objects(entry.offers)
  );
  const soldOut =
    !!offers.length &&
    offers.every(offer => {
      const availability = reader.text(offer.availability);
      return availability && SOLD_OUT.has(lazy.schemaOrgName(availability));
    });
  const offer = offers.find(entry =>
    reader.text(entry.price ?? entry.lowPrice)
  );
  const amount = parseAmount(
    reader.text(offer?.price ?? offer?.lowPrice) ??
      reader.metaValues("product:price:amount")[0] ??
      reader.metaValues("og:price:amount")[0]
  );
  const currency = (
    reader.text(offer?.priceCurrency) ??
    reader.metaValues("product:price:currency")[0] ??
    reader.metaValues("og:price:currency")[0] ??
    ""
  ).toUpperCase();
  if (!(amount > 0) || !/^[A-Z]{3}$/.test(currency)) {
    return { soldOut };
  }
  return {
    price: new Intl.NumberFormat(Services.locale.appLocale, {
      currency,
      style: "currency",
      trailingZeroDisplay: "stripIfInteger",
    }).format(amount),
    soldOut,
  };
}

/**
 * @param {?string} text - A name the page gives, like a venue's.
 * @returns {?string} The name, when it's short and not a sentence, so a label
 *   can't hold the page's instructions.
 */
export function shortName(text) {
  const name = text?.replace(/\s+/g, " ").trim();
  return name && name.length <= 30 && !/[.!?:;"<>]/.test(name) ? name : null;
}

/**
 * @param {?string} duration - An ISO 8601 duration, like PT1H30M.
 * @returns {?number} Its whole minutes, or null when it has none.
 */
export function minutes(duration) {
  const match =
    /^P(?:0+Y)?(?:0+M)?(?:([\d.]+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:[\d.]+S)?)?$/.exec(
      duration ?? ""
    );
  const total = match
    ? Math.round(
        (+match[1] || 0) * 1440 + (+match[2] || 0) * 60 + (+match[3] || 0)
      )
    : 0;
  return total > 0 ? total : null;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {*} steps - A list of steps, each of which can be a section of
 *   steps. A step's own list holds its directions and tips.
 * @returns {number} How many steps there are.
 */
export function stepCount(reader, steps) {
  return reader
    .objects(steps)
    .flatMap(step =>
      [step["@type"]].flat().some(type => /HowToStep$/.test(type)) ||
      !reader.objects(step.itemListElement).length
        ? [step]
        : reader.objects(step.itemListElement)
    ).length;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} app - A software application.
 * @returns {?string} This device's platform, as AppConstants names it, when
 *   the application says it runs there.
 */
export function supportedPlatform(reader, app) {
  const systems = [app.operatingSystem]
    .flat()
    .map(system => reader.text(system)?.toLowerCase() ?? "")
    .join(" ");
  const { platform } = lazy.AppConstants;
  const names = { linux: /linux|ubuntu/, macosx: /mac|os x/, win: /windows/ };
  return names[platform]?.test(systems) ? platform : null;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {*} steps - Steps, optionally grouped into sections.
 * @param {string} page - The page's URL without its fragment.
 * @returns {?string} #id of the first step on the page.
 */
export function stepsAnchor(reader, steps, page) {
  const pageUrl = URL.parse(page);
  return reader
    .objects(steps)
    .flatMap(step => [step, ...reader.objects(step.itemListElement)])
    .map(step => URL.parse(reader.resolveUrl(step.url) ?? ""))
    .find(
      url =>
        url?.hash.length > 1 &&
        url.origin == pageUrl?.origin &&
        url.pathname == pageUrl?.pathname
    )?.hash;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - An item the page declares.
 * @param {URL[]} pageUrls - The page's address and its canonical one.
 * @returns {boolean} Whether the item's own or its offers' addresses all lead
 *   to another page of the site, like the page before on a site that changes
 *   pages without loading them.
 */
function aboutAnotherPage(reader, item, pageUrls) {
  const path = ({ pathname }) => pathname.replace(/\/+$/, "");
  const urls = [item.url, ...reader.objects(item.offers).map(({ url }) => url)]
    .flat()
    .map(url => URL.parse(reader.resolveUrl(url) ?? ""))
    .filter(url => url && pageUrls.some(({ origin }) => origin == url.origin));
  return (
    !!urls.length &&
    !urls.some(url => pageUrls.some(pageUrl => path(pageUrl) == path(url)))
  );
}

/**
 * A page's kind and the facts its kind reads. Labels built from them say only
 * what the toolbar's strings say, except a few short names.
 *
 * @typedef {object} PageInfo
 * @property {?string} [brand] - A product's brand, or else its site's name.
 * @property {boolean} [evening] - Whether an event starts in the evening.
 * @property {?string} kind - A key of KINDS.
 * @property {?string} [line] - A product name's first word after its brand.
 * @property {?number} [minutes] - How long a recipe takes.
 * @property {?string} [org] - Who a job is at.
 * @property {?string} [os] - This device's platform, if an app runs there.
 * @property {string} [price] - A trip's or product's price, formatted.
 * @property {?number} [servings] - How many a recipe serves.
 * @property {boolean} [soldOut] - Whether every offer is sold out.
 * @property {number} [stepCount] - How many steps a how-to has.
 * @property {string} [steps] - #id of the first step, or text to jump to.
 * @property {number} [stops] - How many stops a trip's itinerary has.
 * @property {boolean} [upcoming] - Whether an event is still to come.
 * @property {?string} [venue] - Where an event happens.
 * @property {?string} [version] - An app's version.
 */

/**
 * @param {StructuredMetadata} metadata - From the page, so untrusted.
 * @param {string} page - The page's URL without its fragment, from the parent
 *   rather than from what the page says.
 * @returns {?PageInfo} What the page declares it is about. Only a single
 *   top-level item of a kind counts. This excludes product variants, a trip's
 *   days, a paywall's subscription and lists of several items of one kind.
 *   Null when what it declares is about another page instead, so out of
 *   date.
 */
export function declaredInfo(metadata, page) {
  const reader = new lazy.StructuredMetadataReader(metadata);
  const pageUrls = [page, metadata.canonicalUrl]
    .map(url => URL.parse(url ?? ""))
    .filter(Boolean);
  let outOfDate = false;
  for (const [kind, { types, facts }] of Object.entries(KINDS)) {
    const items = reader.findItems(...types).filter(item => {
      if (reader.depthOf(item) != 0) {
        return false;
      }
      const another = aboutAnotherPage(reader, item, pageUrls);
      outOfDate ||= another;
      return !another;
    });
    if (items.length == 1) {
      return { kind, ...facts?.(reader, items[0], page) };
    }
  }
  if (outOfDate) {
    return null;
  }
  // Without its subtype, so product.item is a product.
  const ogType = reader.metaValues("og:type")[0]?.split(".")[0];
  const kind = Object.keys(KINDS).find(name =>
    KINDS[name].ogTypes?.includes(ogType)
  );
  return kind
    ? { kind, ...KINDS[kind].facts?.(reader, {}, page) }
    : { kind: null };
}

/**
 * @param {MozBrowser} browser
 * @returns {string} The document and fragmentless URL the browser shows.
 */
export function pageDocumentKey(browser) {
  return `${browser.innerWindowID} ${browser.currentURI.specIgnoringRef}`;
}

/** @type {WeakMap<MozBrowser, {key: string, promise: Promise<?StructuredMetadata>}>} */
const pendingMetadata = new WeakMap();

/**
 * Shares an overlapping read of the same page. Later reads can see updates
 * to the metadata while the document is open.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<?StructuredMetadata>} The metadata if the page stayed current.
 */
export function readStructuredMetadata(browser) {
  const key = pageDocumentKey(browser);
  const pending = pendingMetadata.get(browser);
  if (pending?.key === key) {
    return pending.promise;
  }
  const promise = (async () => {
    try {
      const metadata = await browser.browsingContext?.currentWindowGlobal
        ?.getActor("PageExtractor")
        .getStructuredMetadata();
      return pageDocumentKey(browser) === key ? (metadata ?? null) : null;
    } catch {
      return null;
    }
  })().finally(() => {
    if (pendingMetadata.get(browser)?.promise === promise) {
      pendingMetadata.delete(browser);
    }
  });
  pendingMetadata.set(browser, { key, promise });
  return promise;
}

/**
 * What each browser's page declares, for the document and URL it was read
 * from, since a page like a bot check can be replaced at the same URL. Its
 * actions can wait for the first read of a page, until wait resolves, and
 * read resolves to what the read found once it finishes.
 *
 * @type {WeakMap<MozBrowser, {
 *   info: PageInfo,
 *   key: string,
 *   read: PromiseWithResolvers<?StructuredMetadata>,
 *   wait: ?PromiseWithResolvers<void>,
 * }>}
 */
const declaredInfos = new WeakMap();

/**
 * What each browser's recent pages declared, by URL, so going back to one
 * shows its actions before it's read again.
 *
 * @type {WeakMap<MozBrowser, Map<string, PageInfo>>}
 */
const recentInfos = new WeakMap();

/**
 * @param {MozBrowser} browser
 * @param {(browser: MozBrowser) => void} onDeclared - See pageInfo.
 */
async function readDeclaredInfo(browser, onDeclared) {
  const key = pageDocumentKey(browser);
  const page = browser.currentURI.specIgnoringRef;
  let recent = recentInfos.get(browser);
  if (!recent) {
    recent = new Map();
    recentInfos.set(browser, recent);
  }
  const known = recent.get(page);
  const entry = {
    info: known ?? { kind: null },
    key,
    read: Promise.withResolvers(),
    wait: known ? null : Promise.withResolvers(),
  };
  declaredInfos.set(browser, entry);
  const stopWaiting = () => {
    entry.wait?.resolve();
    entry.wait = null;
  };
  if (entry.wait) {
    lazy.setTimeout(() => {
      if (entry.wait && declaredInfos.get(browser) === entry) {
        stopWaiting();
        onDeclared(browser);
      }
    }, lazy.readWaitMs);
  }
  let info = null;
  let metadata = null;
  for (let retries = 0; ; retries++) {
    try {
      metadata = await readStructuredMetadata(browser);
      info = metadata && declaredInfo(metadata, page);
    } catch {
      metadata = null;
      break;
    }
    if (
      declaredInfos.get(browser) !== entry ||
      pageDocumentKey(browser) != key
    ) {
      stopWaiting();
      entry.read.resolve(null);
      return;
    }
    if (info || !metadata || retries >= lazy.readRetries) {
      break;
    }
    await new Promise(resolveRetry =>
      lazy.setTimeout(resolveRetry, lazy.readWaitMs)
    );
  }
  stopWaiting();
  entry.read.resolve(metadata);
  // A failed read, or one still declaring another page, offers nothing rather
  // than what the address declared before.
  entry.info = info ?? { kind: null };
  recent.delete(page);
  if (info) {
    recent.set(page, info);
    if (recent.size > lazy.recentPages) {
      recent.delete(recent.keys().next().value);
    }
  }
  onDeclared(browser);
}

/**
 * @param {MozBrowser} browser
 * @returns {boolean} Whether the page pageInfo is reading hasn't been read
 *   before, so more of its actions can still arrive.
 */
export function waitingForPageInfo(browser) {
  const entry = declaredInfos.get(browser);
  return !!entry?.wait && entry.key == pageDocumentKey(browser);
}

/**
 * @param {MozBrowser} browser
 * @param {(browser: MozBrowser) => void} onDeclared - See pageInfo.
 * @returns {Promise<?StructuredMetadata>} Once reading the page finishes, what
 *   it found, so a request can reuse it and name all of the page's actions.
 */
export async function pageInfoRead(browser, onDeclared) {
  pageInfo(browser, onDeclared);
  const entry = declaredInfos.get(browser);
  return entry?.key == pageDocumentKey(browser) ? entry.read.promise : null;
}

/**
 * @param {MozBrowser} browser
 * @param {(browser: MozBrowser) => void} onDeclared - Called when reading the
 *   page finishes or its actions stop waiting for it, which can change what
 *   this returns.
 * @returns {PageInfo} The kind known from the URL takes precedence over
 *   what the page declares. Other pages get their kind once metadata loads.
 */
export function pageInfo(browser, onDeclared) {
  const uri = browser.currentURI;
  if (
    (!uri.schemeIs("http") && !uri.schemeIs("https")) ||
    !browser.browsingContext?.currentWindowGlobal
  ) {
    return { kind: null };
  }
  if (declaredInfos.get(browser)?.key != pageDocumentKey(browser)) {
    readDeclaredInfo(browser, onDeclared);
  }
  const { info } = declaredInfos.get(browser);
  return lazy.AgentPageDetector.isProductURL(uri) && info.kind != "product"
    ? { kind: "product" }
    : info;
}
