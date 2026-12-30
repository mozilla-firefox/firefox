/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// @ts-check

/**
 * @import { GetTextOptions, CanvasSnapshot, ExtractionResult, PageMetadata, ReaderModeDocument, StructuredMetadata } from './PageExtractor.d.ts'
 * @import { PageExtractorParent } from './PageExtractorParent.sys.mjs'
 * @import { PageExtractorPhase, TraceId } from './PageExtractorEvents.sys.mjs'
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  console: () =>
    console.createInstance({
      logModule: "PageExtractorChild",
      maxLogLevelPref: "browser.ml.logLevel",
    }),
  ReaderMode: "moz-src:///toolkit/components/reader/ReaderMode.sys.mjs",
  extractTextFromDOM:
    "moz-src:///toolkit/components/pageextractor/DOMExtractor.sys.mjs",
  extractStructuredMetadata:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadata.sys.mjs",
  shouldExtractYouTube:
    "moz-src:///toolkit/components/pageextractor/YouTubeExtraction.sys.mjs",
  getYouTubeContent:
    "moz-src:///toolkit/components/pageextractor/YouTubeExtraction.sys.mjs",
  shouldExtractGoogleDoc:
    "moz-src:///toolkit/components/pageextractor/GoogleDocsExtraction.sys.mjs",
  getGoogleDocContent:
    "moz-src:///toolkit/components/pageextractor/GoogleDocsExtraction.sys.mjs",
  PageExtractorEvent:
    "moz-src:///toolkit/components/pageextractor/PageExtractorEvents.sys.mjs",
  Phase: () => lazy.PageExtractorEvent.Phase,
  isProbablyReaderable: "resource://gre/modules/Readerable.sys.mjs",
  youtubeTimeoutMs: {
    pref: "browser.pageextractor.youtube.timeoutMs",
    default: 3000,
  },
  googleDocsTimeoutMs: {
    pref: "browser.pageextractor.googledocs.timeoutMs",
    default: 5000,
  },
  /**
   * Cap on the idle-callback wait after DOMContentLoaded. The idle period gives
   * the page time for its initial work. Waiting longer is felt as lag.
   */
  idleCallbackTimeoutMs: {
    pref: "browser.pageextractor.idleCallbackTimeoutMs",
    default: 2000,
  },
  /**
   * A hidden document that loaded longer ago than this skips the wait. A fresh
   * wait would already have run out.
   */
  hiddenSettledMs: {
    pref: "browser.pageextractor.hiddenSettledMs",
    default: 2000,
  },
});

/**
 * How many characters, without spaces, reader mode can leave out between a main
 * element's title and where it starts, for its result to be used.
 */
const READER_MAX_SKIPPED_LENGTH = 1000;

/**
 * How many characters, without spaces, a main element needs to be compared
 * with what reader mode keeps. A shorter one can be a title or a placeholder.
 */
const READER_MIN_MAIN_LENGTH = 500;

/**
 * How much of a page's main element reader mode has to keep, in percent of
 * its text, for its result to be used.
 */
const READER_MIN_MAIN_PERCENT = 10;

/**
 * How many characters in a row, without spaces, tell where reader mode starts.
 * Fewer, such as a brand, can be in what it kept by chance.
 */
const READER_MIN_START_LENGTH = 25;

/**
 * Removed before comparing text, since innerText, textContent and reader mode's
 * copy of the page can each have different spaces and line breaks.
 */
const WHITESPACE_REGEX = /\s+/g;

const removeSpaces = text => text.replace(WHITESPACE_REGEX, "");

function isVisible(element) {
  const window = element.documentGlobal;
  if (window.getComputedStyle(element).visibility != "visible") {
    return false;
  }
  // display: contents leaves an element without a box, but shows its children.
  while (window.getComputedStyle(element).display == "contents") {
    element = element.parentElement;
  }
  return element.checkVisibility();
}

/**
 * Checks if reader mode left out a lot of visible text right after the title,
 * for example the details of a product when it kept only the reviews.
 *
 * @param {HTMLElement} main
 * @param {string} keptText - What reader mode kept, without spaces.
 * @returns {boolean} False when there is no title to start from.
 */
function isBeginningLeftOut(main, keptText) {
  const title = [...main.querySelectorAll("h1")].find(isVisible);
  if (!title) {
    return false;
  }
  const walker = main.ownerDocument.createTreeWalker(
    main,
    NodeFilter.SHOW_TEXT
  );
  walker.currentNode = title;
  let skipped = 0;
  let kept = "";
  while (skipped <= READER_MAX_SKIPPED_LENGTH && walker.nextNode()) {
    const node = walker.currentNode;
    if (title.contains(node)) {
      continue;
    }
    const text = removeSpaces(node.nodeValue);
    if (keptText.includes(text)) {
      kept = keptText.includes(kept + text) ? kept + text : text;
      if (kept.length >= READER_MIN_START_LENGTH) {
        return false;
      }
    } else if (isVisible(node.parentElement)) {
      skipped += text.length;
      kept = "";
    }
  }
  return skipped > READER_MAX_SKIPPED_LENGTH;
}

/**
 * Finds the page's main element when reader mode left it out, for example when
 * it kept a cookie notice or a sign-up form instead, or left out its beginning.
 *
 * @param {Document} document
 * @param {HTMLElement} readerBody - What reader mode kept.
 * @returns {HTMLElement | null} Null when reader mode's result can be used.
 */
function findLeftOutMain(document, readerBody) {
  const keptText = removeSpaces(readerBody.textContent);
  let leftOut = null;
  for (const main of document.querySelectorAll("main, [role=main]")) {
    // Not an HTML element when it has no innerText.
    const visibleText = removeSpaces(main.innerText ?? "");
    if (visibleText.length < READER_MIN_MAIN_LENGTH || !isVisible(main)) {
      continue;
    }
    // Reader mode can also keep text that the page has collapsed.
    const allText = removeSpaces(main.textContent);
    let missing = (visibleText.length * READER_MIN_MAIN_PERCENT) / 100;
    const counted = new Set();
    const walker = readerBody.ownerDocument.createTreeWalker(
      readerBody,
      NodeFilter.SHOW_TEXT
    );
    while (missing > 0 && walker.nextNode()) {
      const text = removeSpaces(walker.currentNode.nodeValue);
      if (!counted.has(text) && allText.includes(text)) {
        counted.add(text);
        missing -= text.length;
      }
    }
    if (missing <= 0) {
      if (!isBeginningLeftOut(main, keptText)) {
        return null;
      }
      leftOut = main;
    }
    leftOut ??= main;
  }
  return leftOut;
}

/**
 * Extract a variety of content from pages for use in a smart window.
 */
export class PageExtractorChild extends JSWindowActorChild {
  /**
   * True once this actor has waited for its document to become page-ready.
   *
   * @type {boolean}
   */
  #isPageReady = false;

  /**
   * Shared so a getText and a getStructuredMetadata sent together record one
   * wait.
   *
   * @type {Promise<{hasPendingNavigation: boolean}> | null}
   */
  #pendingPageReady = null;

  /**
   * Route the messages coming from the parent process.
   *
   * @param {object} message
   * @param {string} message.name
   * @param {any} message.data
   *
   * @returns {Promise<unknown>}
   */
  async receiveMessage({ name, data }) {
    switch (name) {
      case "PageExtractorParent:GetText": {
        const { options, traceId } = data;
        if (!this.#isHiddenAndSettled()) {
          await this.#waitForPageReadyOnce(traceId);
        }
        return this.getText(options, traceId);
      }
      case "PageExtractorParent:WaitForPageReady":
        return this.waitForPageReady(data?.traceId, {
          refreshWithinMs: data?.refreshWithinMs,
          settleDelayMs: data?.settleDelayMs,
        });
      case "PageExtractorParent:GetPageMetadata":
        return this.#getPageMetadata(data?.traceId);
      case "PageExtractorParent:GetStructuredMetadata": {
        const { recordTelemetry, traceId } = data;
        await this.#waitForPageReadyOnce(traceId, recordTelemetry);
        return this.#getStructuredMetadata(traceId, recordTelemetry);
      }
    }
    return Promise.reject(new Error("Unknown message: " + name));
  }

  /**
   * @param {TraceId} [traceId]
   * @param {boolean} [recordTelemetry]
   */
  async #waitForPageReadyOnce(traceId, recordTelemetry = true) {
    if (this.#isPageReady) {
      return;
    }
    if (!recordTelemetry) {
      // Not shared, or a read that records telemetry could join it and lose its
      // own wait.
      await this.waitForPageReady(traceId, { recordTelemetry });
      return;
    }
    this.#pendingPageReady ??= this.waitForPageReady(traceId).finally(() => {
      this.#pendingPageReady = null;
    });
    await this.#pendingPageReady;
  }

  /**
   * Resolves after DOMContentLoaded, an idle callback, and a double
   * requestAnimationFrame so layout and paint are committed before
   * extraction reads page geometry.
   *
   * @param {TraceId} [traceId]
   * @param {object} [options]
   * @param {boolean} [options.recordTelemetry]
   * @param {number} [options.refreshWithinMs] - A refresh only counts as a
   *   pending navigation when it fires within this many milliseconds.
   * @param {number} [options.settleDelayMs] - Extra wait after the page is
   *   ready.
   * @returns {Promise<{hasPendingNavigation: boolean}>} hasPendingNavigation
   *   is true when the document is about to be replaced by a refresh or a
   *   load that has started but not yet committed.
   */
  async waitForPageReady(
    traceId,
    { recordTelemetry, refreshWithinMs = Infinity, settleDelayMs } = {}
  ) {
    const doc = this.document;
    const win = doc.documentGlobal;
    const data = { recordTelemetry, traceId };
    return this.#trace(lazy.Phase.waitForReady, data, async event => {
      if (doc.readyState == "loading") {
        await new Promise(resolve => {
          doc.addEventListener("DOMContentLoaded", resolve, { once: true });
        });
      } else {
        lazy.console.log("The page is already interactive");
      }

      await new Promise(resolve => {
        win.requestIdleCallback(resolve, {
          timeout: lazy.idleCallbackTimeoutMs,
        });
      });

      if (settleDelayMs) {
        // The page's timer queue runs this after its own timers of equal delay.
        await new Promise(resolve => win.setTimeout(resolve, settleDelayMs));
      }

      const wasHidden = doc.hidden;
      if (!wasHidden) {
        await new Promise(resolve => {
          win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
        });
        this.#isPageReady = true;
      }

      event.finish({ status: wasHidden ? "document-hidden" : "success" });
      return {
        hasPendingNavigation: this.#hasPendingNavigation(refreshWithinMs),
      };
    });
  }

  /**
   * Hidden documents do not become page-ready: ensure reads do not wait on a
   * throttled idle callback once the page has settled. A new background tab
   * can load before it has a size, when reading it returns no text.
   *
   * @returns {boolean}
   */
  #isHiddenAndSettled() {
    const doc = this.document;
    if (!doc.hidden) {
      return false;
    }
    const { innerHeight, innerWidth, performance } = doc.documentGlobal;
    if (!innerHeight || !innerWidth) {
      return false;
    }
    const [navigation] = performance.getEntriesByType("navigation");
    if (!navigation?.loadEventEnd) {
      return false;
    }
    return performance.now() - navigation.loadEventEnd > lazy.hiddenSettledMs;
  }

  /**
   * @param {number} refreshWithinMs
   * @returns {boolean}
   */
  #hasPendingNavigation(refreshWithinMs) {
    const { docShell } = this;
    if (docShell.QueryInterface(Ci.nsIRefreshURI).refreshPending) {
      // A page that reloads itself every few minutes is read as it is, rather
      // than waited on past the point where the read gives up.
      const delayMs = this.#refreshDelayMs();
      if (delayMs === null || delayMs <= refreshWithinMs) {
        return true;
      }
    }
    // During a replacement load, documentRequest is the incoming document,
    // while currentDocumentChannel remains the current one until it commits.
    const webProgress = docShell.QueryInterface(Ci.nsIWebProgress);
    return (
      webProgress.isLoadingDocument &&
      webProgress.documentRequest !== docShell.currentDocumentChannel
    );
  }

  /**
   * The shortest delay of the refreshes the document declares, in a meta
   * element or a Refresh response header, parsed the way the HTML spec's
   * shared declarative refresh steps read the time. The URL is not parsed,
   * so a declaration the docshell drops for an unparsable URL still counts.
   *
   * @returns {number | null} The delay in milliseconds, or null when no
   *   declaration can be parsed.
   */
  #refreshDelayMs() {
    const declarations = Array.from(
      this.document.querySelectorAll('meta[http-equiv="refresh" i]'),
      meta => meta.content
    );
    try {
      declarations.push(
        this.docShell.currentDocumentChannel
          .QueryInterface(Ci.nsIHttpChannel)
          .getResponseHeader("Refresh")
      );
    } catch {
      // Not an http document, or no Refresh header.
    }
    const delays = [];
    for (const declaration of declarations) {
      // ^[\t\n\f\r ]*          Skip leading ASCII whitespace.
      // (?=[\d.])              The time must start with a digit or a dot.
      // (\d*)                  Capture the whole seconds, possibly none (".5").
      // [\d.]*                 Skip any fraction; the spec ignores it.
      // (?:[;,\t\n\f\r ]|$)    The time ends at a separator or the end, else
      //                        the declaration is invalid.
      const match = /^[\t\n\f\r ]*(?=[\d.])(\d*)[\d.]*(?:[;,\t\n\f\r ]|$)/.exec(
        declaration
      );
      if (match) {
        delays.push(Number(match[1] || 0) * 1000);
      }
    }
    return delays.length ? Math.min(...delays) : null;
  }

  /**
   * @param {TraceId} [traceId]
   * @returns {Promise<PageMetadata>}
   */
  async #getPageMetadata(traceId) {
    return this.#trace(lazy.Phase.getPageMetadata, { traceId }, async event => {
      let result;
      let strategy;
      if (this.isAboutReader()) {
        const document = this.browsingContext?.window?.document;
        const extraction = await this.getText(
          { removeBoilerplate: true },
          event.traceId
        );
        const text = extraction?.text ?? "";
        const language = document?.querySelector(".container")?.lang ?? "";
        result = {
          structuredDataTypes: [],
          wordCount: this.#getWordCount(language, text),
          language,
          isReaderable: true,
          isGated: false,
        };
        strategy = "about-reader";
      } else {
        result = await this.getPageMetadata();
        strategy = "dom";
      }
      event.addData({ strategy });
      return result;
    });
  }

  /**
   * @see PageExtractorParent#getPageMetadata for docs
   *
   * @returns {Promise<PageMetadata>}
   */
  async getPageMetadata() {
    const document = this.browsingContext?.window?.document;

    if (!document) {
      return Promise.reject(
        new Error("No document available for page metadata extraction.")
      );
    }

    const { types: structuredDataTypes, isGated } =
      this.#extractStructuredData(document);
    const language = this.#detectLanguage(document);
    const wordCount = this.#getWordCount(language, document.body.innerText);
    const isReaderable = lazy.isProbablyReaderable(document);

    return { structuredDataTypes, wordCount, language, isReaderable, isGated };
  }

  /**
   * @see PageExtractorParent#getStructuredMetadata for docs
   *
   * @param {TraceId} [traceId]
   * @param {boolean} [recordTelemetry]
   * @returns {Promise<StructuredMetadata>}
   */
  #getStructuredMetadata(traceId, recordTelemetry) {
    const data = { recordTelemetry, traceId };
    return this.#trace(lazy.Phase.getStructuredMetadata, data, () => {
      const document = this.browsingContext?.window?.document;
      // about:reader replaced the page, and the page's metadata with it.
      if (!document || this.isAboutReader()) {
        return {
          truncated: false,
          documentUrl: null,
          baseUrl: null,
          title: null,
          canonicalUrl: null,
          language: null,
          metaTags: [],
          jsonLd: [],
        };
      }
      return lazy.extractStructuredMetadata(document);
    });
  }

  /**
   * This will establish a word count of the text argument based on the provided language.
   *
   * @param {string} language
   * @param {string} text
   * @returns {number}
   */
  #getWordCount(language, text) {
    let wordCount = 0;
    const segmenter = new Intl.Segmenter(language || undefined, {
      granularity: "word",
    });
    for (const { isWordLike } of segmenter.segment(text)) {
      if (isWordLike) {
        wordCount++;
      }
    }
    return wordCount;
  }

  /**
   * Normalizes a schema.org Boolean, which may be an actual boolean, the strings
   * "true"/"false", or a schema.org URL such as "https://schema.org/False".
   *
   * @param {unknown} value
   * @returns {boolean | null} null when the value is absent or unrecognized.
   */
  #parseSchemaBoolean(value) {
    if (typeof value === "boolean") {
      return value;
    }
    if (typeof value !== "string") {
      return null;
    }
    switch (value.toLowerCase()) {
      case "true":
      case "http://schema.org/true":
      case "https://schema.org/true":
        return true;

      case "false":
      case "http://schema.org/false":
      case "https://schema.org/false":
        return false;

      default:
        return null;
    }
  }

  /**
   * This extracts various `@type` values within the JSON-LD structured data markup
   * of a page, along with whether the page declares its content to be gated.
   *
   * Publishers mark gated content with schema.org `isAccessibleForFree: false`,
   * either on the item itself or on the `hasPart` entry describing the gated
   * region. Pages without the markup are reported as not gated.
   *
   * @param {Document} document
   * @returns {{ types: string[], isGated: boolean }}
   */
  #extractStructuredData(document) {
    const scripts = document.querySelectorAll(
      'script[type="application/ld+json" i]'
    );
    const types = new Set();
    let isGated = false;

    const asArray = value => {
      if (Array.isArray(value)) {
        return value;
      }
      return value == null ? [] : [value];
    };

    for (const script of scripts) {
      const text = script.textContent?.trim();
      if (!text) {
        continue;
      }

      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        continue;
      }

      // JSON-LD can be:
      // - an object
      // - an array of objects
      // - an object with @graph: [...]
      const topLevelItems = asArray(parsed);
      const graphItems = topLevelItems.flatMap(x => asArray(x?.["@graph"]));
      const items = graphItems.length ? graphItems : topLevelItems;

      for (const item of items) {
        for (const t of asArray(item?.["@type"])) {
          if (typeof t === "string") {
            types.add(t);
          }
        }
      }

      // Unlike `@type`, the gating marker is also honored on a wrapper object that
      // carries an `@graph`, since publishers place it at either level.
      for (const item of [...topLevelItems, ...graphItems]) {
        for (const part of [item, ...asArray(item?.hasPart)]) {
          if (this.#parseSchemaBoolean(part?.isAccessibleForFree) === false) {
            isGated = true;
          }
        }
      }
    }

    return { types: Array.from(types), isGated };
  }

  /**
   * Query the lang tag of the document.
   *
   * @param {Document} document
   * @returns {string}
   */
  #detectLanguage(document) {
    const declared = document?.documentElement?.lang;
    if (declared) {
      try {
        return new Intl.Locale(declared).baseName;
      } catch {
        return "";
      }
    }
    return "";
  }

  /**
   * @see PageExtractorParent#getText for docs
   *
   * @param {GetTextOptions} options
   * @param {TraceId} [traceId]
   * @returns {Promise<ExtractionResult | null>}
   */
  async getText(options = {}, traceId) {
    return this.#trace(
      lazy.Phase.getText,
      { traceId, options, strategy: "dom" },
      async event => {
        let strategy = "dom";
        const window = this.browsingContext?.window;
        /** @type {Document} */
        let document = window?.document;
        /** @type {HTMLElement} */
        let rootNode;

        // YouTube extraction is a best-effort enhancement: any failure is
        // logged and degrades to an empty string so the generic page
        // extraction is used.
        let youtubeContentPromise = null;
        const sourceUrl = URL.parse(options.sourceUrl);
        if (lazy.shouldExtractYouTube(sourceUrl)) {
          youtubeContentPromise = this.#trace(
            lazy.Phase.youtubeExtract,
            { traceId: event.traceId, strategy: "youtube" },
            async youtubeEvent => {
              const result = await lazy.getYouTubeContent(document, {
                timeoutMs: lazy.youtubeTimeoutMs,
                sufficientLength:
                  options.sufficientTranscriptLength ??
                  options.sufficientLength,
                currentVideoId: sourceUrl.searchParams.get("v"),
              });
              youtubeEvent.finish({
                status: result.text ? "success" : "empty",
                textLength: result.text.length,
              });
              return result;
            }
          ).catch(error => {
            lazy.console.warn("Failed to extract YouTube content", error);
            return { text: "", replacesContent: false };
          });
        }

        // The view covers the whole document, so it's skipped for viewport-only
        // reads. Any failure or empty view falls through to the generic walk.
        if (lazy.shouldExtractGoogleDoc(sourceUrl) && !options.justViewport) {
          const googleDocExtraction = await this.#trace(
            lazy.Phase.googleDocsExtract,
            { traceId: event.traceId, strategy: "google-docs" },
            async googleDocEvent => {
              const { document: googleDoc, status } =
                await lazy.getGoogleDocContent(
                  window,
                  lazy.googleDocsTimeoutMs
                );
              const extraction =
                googleDoc &&
                lazy.extractTextFromDOM(googleDoc, googleDoc.body, options);
              googleDocEvent.finish({
                status: googleDoc && !extraction.text ? "empty" : status,
                textLength: extraction?.text.length,
                linkCount: extraction?.links.length,
              });
              return extraction;
            }
          ).catch(error => {
            lazy.console.warn("Failed to read a Google Docs view", error);
            return null;
          });
          if (googleDocExtraction?.text) {
            const { text, links } = googleDocExtraction;
            event.finish({
              status: "success",
              strategy: "google-docs",
              textLength: text.length,
              linkCount: links.length,
              canvasCount: 0,
            });
            return { text, links, canvasSnapshots: [] };
          }
        }

        if (this.isAboutReader()) {
          strategy = "about-reader";
          event.addData({ strategy });
          // If about:reader is loaded, find the proper rootNode so that we just get the
          // content and not any of the UI. This will get passed to DOMExtractor so that
          // the rest of the GetTextOptions can be applied.

          lazy.console.log("Extracting content from about:reader");
          // TODO - Explain what's different between this document and the browsing context.
          document = this.manager.contentWindow.document;

          if (!document) {
            lazy.console.log("No content document was available");
            event.finish({ status: "unavailable" });
            return null;
          }

          /** @type {HTMLElement?} */
          rootNode = document.querySelector(".container");
          if (!rootNode) {
            lazy.console.log("No container was found in reader mode.");
            event.finish({ status: "unavailable" });
            return null;
          }
        } else if (options.removeBoilerplate) {
          // Boilerplate removal is requested. See if reader mode can be applied, and then
          // use that for boilerplate removal.

          if (
            (document && lazy.isProbablyReaderable(document)) ||
            options._forceRemoveBoilerplate
          ) {
            // Run the document through reader mode, and use the DOMParser version of the
            // content.
            /** @type {ReaderModeDocument | null} */
            const readerModeDocument = await this.#trace(
              lazy.Phase.readerParse,
              { traceId: event.traceId, strategy: "reader" },
              async readerEvent => {
                const result = await lazy.ReaderMode.parseDocument(document);
                readerEvent.finish({
                  status: result ? "success" : "not-readerable",
                });
                return result;
              }
            );
            if (readerModeDocument) {
              lazy.console.log("Document is readerable");
              const readerDocument = await this.#trace(
                lazy.Phase.readerOutputParse,
                { traceId: event.traceId, strategy: "reader" },
                () =>
                  new DOMParser().parseFromString(
                    readerModeDocument.content,
                    "text/html"
                  )
              );
              rootNode = findLeftOutMain(document, readerDocument.body);
              if (rootNode) {
                lazy.console.log(
                  "Reader mode left out the main element or its beginning"
                );
              } else {
                strategy = "reader";
                event.addData({ strategy });
                document = readerDocument;
                rootNode = document.body;
              }
            } else {
              lazy.console.log(
                "Document is not readerable, boilerplate will not be removed"
              );
            }
          } else {
            lazy.console.log(
              "Document is not readerable, boilerplate will not be removed"
            );
          }
        }

        if (!document || !rootNode) {
          lazy.console.log("Extracting content without boilerplate removal.");
          // No document or no root node is here, we should use the default extraction
          // strategy, of getting content directly from the hpage.
          document = window?.document;
          rootNode = document.body;
        }

        if (!document) {
          lazy.console.log("No document was found.");
          event.finish({ status: "unavailable" });
          return null;
        }

        // All of the content gets extracted using the DOMExtractor, which
        // knows how to apply certain settings in GetTextOptions.
        const extraction = await this.#trace(
          lazy.Phase.domExtract,
          { traceId: event.traceId, strategy },
          domEvent => {
            const result = lazy.extractTextFromDOM(document, rootNode, options);
            domEvent.addData({
              textLength: result.text.length,
              linkCount: result.links.length,
              canvasCount: result.canvases.length,
              siteStrategy: result.siteStrategy,
            });
            return result;
          }
        );
        const { text, links, canvases } = extraction;
        if (extraction.siteStrategy) {
          event.addData({ siteStrategy: extraction.siteStrategy });
        }

        let canvasSnapshots = [];
        if (options.includeCanvasSnapshots && canvases.length) {
          canvasSnapshots = await this.#captureCanvases(
            canvases,
            options,
            event.traceId
          );
        }

        // On YouTube a transcript block replaces the generic walk. Without
        // a transcript the generic walk is kept (so comments and other page content
        // survive) and the clean metadata block (header fields + description), which
        // that walk only captures noisily and truncated, is prepended to it.
        const youtube = youtubeContentPromise
          ? await youtubeContentPromise
          : null;
        let finalText = text;
        if (youtube?.text) {
          finalText = youtube.replacesContent
            ? youtube.text
            : [youtube.text, text].filter(Boolean).join("\n\n");
          strategy = youtube.replacesContent
            ? "youtube-transcript"
            : "youtube-dom";
          event.addData({ strategy });
        }

        lazy.console.log("GetText", options);
        lazy.console.debug({ text: finalText, links, canvasSnapshots });

        event.finish({
          status: finalText ? "success" : "empty",
          textLength: finalText.length,
          linkCount: links.length,
          canvasCount: canvasSnapshots.length,
        });
        return { text: finalText, links, canvasSnapshots };
      }
    );
  }

  /**
   * @see PageExtractorEvent.trace for docs
   *
   * @template T
   * @param {PageExtractorPhase} phase
   * @param {Record<string, any>} data
   * @param {(event: import('./PageExtractorEvents.sys.mjs').PageExtractorEvent) => Promise<T> | T} task
   * @returns {Promise<T>}
   */
  #trace(phase, data, task) {
    return lazy.PageExtractorEvent.trace(
      phase,
      {
        process: "content",
        innerWindowId:
          this.contentWindow?.windowGlobalChild?.innerWindowId ?? 0,
        ...data,
      },
      task
    );
  }

  /**
   * Checks if about:reader is loaded, which requires special handling.
   *
   * @returns {boolean}
   */
  isAboutReader() {
    // Accessing the documentURIObject in this way does not materialize the
    // `window.location.href` and should be a cheaper check here.
    let url = this.manager.contentWindow.document.documentURIObject;
    return url.schemeIs("about") && url.pathQueryRef.startsWith("reader?");
  }

  /**
   * Capture canvas elements as WebP blobs. WebP is chosen for its superior
   * compression-to-quality ratio compared to PNG/JPEG, reducing the data sent
   * to language models while preserving visual fidelity.
   *
   * @param {HTMLCanvasElement[]} canvases
   * @param {GetTextOptions} options
   * @param {TraceId} traceId
   * @returns {Promise<CanvasSnapshot[]>}
   */
  async #captureCanvases(canvases, options, traceId) {
    const maxDimension = options.maxCanvasDimension ?? 1024;
    const quality = options.canvasQuality ?? 0.8;

    return this.#trace(lazy.Phase.canvasCapture, { traceId }, async event => {
      const results = await Promise.all(
        canvases.map(c => this.#captureCanvas(c, maxDimension, quality))
      );
      const snapshots = results.filter(Boolean);
      event.finish({ status: "success", canvasCount: snapshots.length });
      return snapshots;
    });
  }

  /**
   * Capture a canvas element as a WebP blob. Uses OffscreenCanvas to avoid
   * blocking the main thread during scaling and blob conversion. ImageBitmap
   * is used as the source to efficiently transfer pixel data from the
   * original canvas.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {number} maxDimension
   * @param {number} quality
   * @returns {Promise<CanvasSnapshot | null>}
   */
  async #captureCanvas(canvas, maxDimension, quality) {
    const window = canvas.documentGlobal;
    const { width: originalWidth, height: originalHeight } = canvas;

    try {
      const bitmap = await window.createImageBitmap(canvas);

      const scale = Math.min(
        1,
        maxDimension / Math.max(originalWidth, originalHeight)
      );
      const targetWidth = Math.floor(originalWidth * scale);
      const targetHeight = Math.floor(originalHeight * scale);

      const offscreen = new window.OffscreenCanvas(targetWidth, targetHeight);
      // Alpha is enabled to preserve transparency in canvases that use it.
      // willReadFrequently is false because we only draw and convert to blob,
      // never reading pixels back, so hardware acceleration is preferred.
      const ctx = offscreen.getContext("2d", {
        alpha: true,
        willReadFrequently: false,
      });

      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      bitmap.close();

      let blob;
      try {
        blob = await offscreen.convertToBlob({
          type: "image/webp",
          quality,
        });
      } catch (securityError) {
        // Tainted canvas fall back to original canvas toBlob which works
        blob = await new Promise((resolve, reject) => {
          canvas.toBlob(
            b => (b ? resolve(b) : reject(new Error("toBlob failed"))),
            "image/webp",
            quality
          );
        });

        return {
          blob,
          width: originalWidth,
          height: originalHeight,
        };
      }

      return {
        blob,
        width: targetWidth,
        height: targetHeight,
      };
    } catch (error) {
      lazy.console.debug?.("Canvas capture failed:", error);
      return null;
    }
  }
}
