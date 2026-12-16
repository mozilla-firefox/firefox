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
 * what the toolbar's strings say.
 *
 * @typedef {object} PageInfo
 * @property {?string} kind - A key of KINDS.
 * @property {string} [steps] - #id of the first step, or text to jump to.
 */

/**
 * @param {StructuredMetadata} metadata - From the page, so untrusted.
 * @param {string} page - The page's URL without its fragment, from the parent
 *   rather than from what the page says.
 * @returns {?PageInfo} What the page declares it is about. Only a single
 *   top-level item of a kind counts, so a nested item such as a paywall's
 *   subscription or a list of several items of one kind doesn't qualify.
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
  return outOfDate ? null : { kind: null };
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
 * @returns {PageInfo} What the browser's page declares it is, once read.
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
  return declaredInfos.get(browser).info;
}
