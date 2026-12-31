/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * What each browser's page declares, read as it loads and changes.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  declaredInfo,
  withoutLeftovers,
} from "moz-src:///browser/components/aiwindow/ui/modules/PageFacts.sys.mjs";

/**
 * @import { StructuredMetadata } from "moz-src:///toolkit/components/pageextractor/PageExtractor.d.ts"
 * @import { PageInfo } from "moz-src:///browser/components/aiwindow/ui/modules/PageFacts.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  AgentPageDetector:
    "moz-src:///browser/components/aiwindow/ui/modules/AgentPageDetector.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  // How many times to read again a page that still declares the one before,
  // as a site that changes pages without loading them can. Each one doubles
  // how long to watch for what a page of no kind declares later.
  readRetries: { pref: "browser.smartwindow.actionsToolbar.pageInfoRetries" },
  // How long a page's actions wait at most for its first read, and between
  // reads of a page that still declares the one before.
  readWaitMs: { pref: "browser.smartwindow.actionsToolbar.pageInfoWaitMs" },
  // How many pages each browser remembers what they declared for.
  recentPages: { pref: "browser.smartwindow.actionsToolbar.suggestionCache" },
});

/**
 * @param {MozBrowser} browser
 * @returns {string} The document and fragmentless URL the browser shows. A
 *   closed browser that last showed a parent process page has no URL.
 */
export function pageDocumentKey(browser) {
  return `${browser.innerWindowID} ${browser.currentURI?.specIgnoringRef}`;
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
 * read resolves to what the read found once it finishes, when it's settled. A
 * page of no kind that it rechecks is read again once it declares more, and
 * unchanged is whether it's known not to have since the last read.
 *
 * @type {WeakMap<MozBrowser, {
 *   info: PageInfo,
 *   key: string,
 *   read: PromiseWithResolvers<?StructuredMetadata>,
 *   rechecks: boolean,
 *   settled: boolean,
 *   unchanged: boolean,
 *   wait: ?PromiseWithResolvers<void>,
 * }>}
 */
const declaredInfos = new WeakMap();

/**
 * Where each document first declared things. See declaredInfo.
 *
 * @type {WeakMap<MozBrowser, {
 *   declaredOn: Map<string, string[]>,
 *   windowId: number,
 * }>}
 */
const documentItems = new WeakMap();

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
  const windowId = browser.innerWindowID;
  const last = documentItems.get(browser);
  const declaredOn = last?.windowId == windowId ? last.declaredOn : new Map();
  documentItems.set(browser, { declaredOn, windowId });
  const previous = declaredInfos.get(browser);
  const known = recent.get(page);
  const entry = {
    info: known ?? { kind: null },
    key,
    read: Promise.withResolvers(),
    // A site can declare a page after showing it. Reading it for a request
    // meanwhile keeps rechecking.
    rechecks: previous?.key != key || previous.rechecks,
    settled: false,
    unchanged: false,
    wait: known ? null : Promise.withResolvers(),
  };
  declaredInfos.set(browser, entry);
  const isCurrent = () =>
    declaredInfos.get(browser) === entry && pageDocumentKey(browser) == key;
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
  let watching = false;
  const watch = async ms => {
    watching = true;
    const declared = await declaresMore(browser, ms);
    watching = false;
    entry.unchanged = false;
    return declared;
  };
  const remember = () => {
    recent.delete(page);
    if (info) {
      recent.set(page, info);
      if (recent.size > lazy.recentPages) {
        recent.delete(recent.keys().next().value);
      }
    }
  };
  // A read already on its way can miss what's declared before watching starts.
  const joinsRead = pendingMetadata.get(browser)?.key == key;
  const watchMs = lazy.readWaitMs * (2 ** lazy.readRetries - 1);
  // Watching before reading, so nothing it declares in between is missed. The
  // time the retries take comes on top.
  let changed =
    entry.rechecks &&
    watchMs > 0 &&
    watch(watchMs + lazy.readWaitMs * lazy.readRetries);
  let info = null;
  let metadata = null;
  for (let retries = 0; ; retries++) {
    try {
      metadata = await readStructuredMetadata(browser);
      info = metadata && declaredInfo(metadata, page, declaredOn);
    } catch {
      metadata = null;
      break;
    }
    if (!isCurrent()) {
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
  // The model doesn't get what another page declares either.
  const ownMetadata = () =>
    metadata && !info ? withoutLeftovers(metadata, page, declaredOn) : metadata;
  entry.read.resolve(ownMetadata());
  entry.settled = true;
  entry.unchanged = watching && !joinsRead && !!metadata;
  // A failed read, or one still declaring another page, offers nothing rather
  // than what the address declared before.
  entry.info = info ?? { kind: null };
  remember();
  onDeclared(browser);
  if (!metadata && changed) {
    // Reads it again without waiting for a change.
    changed = true;
  }
  const watchUntil = ChromeUtils.now() + watchMs;
  let waitMs = lazy.readWaitMs;
  while (!entry.info.kind && (await changed) && isCurrent()) {
    // Sites add several of these in a row. The window's own timer doesn't
    // keep it alive once it closes.
    await new Promise(resolveWait =>
      browser.documentGlobal.setTimeout(resolveWait, waitMs)
    );
    if (!isCurrent()) {
      return;
    }
    waitMs *= 2;
    const left = watchUntil - ChromeUtils.now();
    changed = left > 0 && watch(left);
    try {
      metadata = await readStructuredMetadata(browser);
      info = metadata && declaredInfo(metadata, page, declaredOn);
    } catch {
      break;
    }
    if (!isCurrent()) {
      return;
    }
    if (metadata) {
      entry.read = Promise.withResolvers();
      entry.read.resolve(ownMetadata());
      entry.unchanged = watching;
    } else if (left > 0) {
      // Reads it again without waiting for a change.
      changed = true;
    }
    if (info?.kind) {
      entry.info = info;
      remember();
      onDeclared(browser);
    }
  }
  entry.rechecks = false;
}

/**
 * @param {MozBrowser} browser
 * @param {number} ms - How long to watch the page at most.
 * @returns {Promise<boolean>} Whether it adds or changes what it declares.
 */
async function declaresMore(browser, ms) {
  try {
    return await browser.browsingContext.currentWindowGlobal
      .getActor("SmartActionsPage")
      .declaresMore(ms);
  } catch {
    // The page went away.
    return false;
  }
}

/**
 * @param {MozBrowser} browser
 * @returns {string} The page's kind or "none", without reading it.
 */
export function knownPageKind(browser) {
  const entry = declaredInfos.get(browser);
  return (
    (entry?.key == pageDocumentKey(browser) &&
      withUrlKind(browser, entry.info).kind) ||
    "none"
  );
}

/**
 * @param {MozBrowser} browser
 * @param {PageInfo} info - What the page declares.
 * @returns {PageInfo} The kind known from the URL takes precedence, except over
 *   one with a price or stock of its own.
 */
function withUrlKind(browser, info) {
  return lazy.AgentPageDetector.isProductURL(browser.currentURI) &&
    info.kind != "product" &&
    !info.price &&
    !info.soldOut
    ? { kind: "product" }
    : info;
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
 *   it found, so a request can reuse it and name all of the page's actions. A
 *   page of no kind is read again if it can have declared one since.
 */
export async function pageInfoRead(browser, onDeclared) {
  pageInfo(browser, onDeclared);
  const isCurrent = entry => entry?.key == pageDocumentKey(browser);
  const entry = declaredInfos.get(browser);
  if (
    isCurrent(entry) &&
    entry.settled &&
    !entry.info.kind &&
    !entry.unchanged
  ) {
    readDeclaredInfo(browser, onDeclared);
  }
  const latest = declaredInfos.get(browser);
  return isCurrent(latest) ? latest.read.promise : null;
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
    (!uri?.schemeIs("http") && !uri?.schemeIs("https")) ||
    !browser.browsingContext?.currentWindowGlobal
  ) {
    return { kind: null };
  }
  if (declaredInfos.get(browser)?.key != pageDocumentKey(browser)) {
    readDeclaredInfo(browser, onDeclared);
  }
  return withUrlKind(browser, declaredInfos.get(browser).info);
}
