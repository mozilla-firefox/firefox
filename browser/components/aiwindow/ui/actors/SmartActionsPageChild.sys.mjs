/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// What a page declares itself with, as PageExtractor reads it.
const DECLARATIONS =
  'link[rel~="canonical" i], meta[name], meta[property], script[type="application/ld+json"]';

// How long a jump has to start scrolling, after which it counts as not found,
// and how long it can stay still before it counts as over.
const SCROLL_WAIT_MS = 1000;

/**
 * Watches the pages the suggestions toolbar finds actions for, finds what its
 * jumps can go to, and measures how far they scroll.
 */
export class SmartActionsPageChild extends JSWindowActorChild {
  receiveMessage({ data, name }) {
    switch (name) {
      case "SmartActionsPage:DeclaresMore":
        return this.#declaresMore(data);
      case "SmartActionsPage:KeepFound":
        return data.filter(hash => this.#hasTarget(hash));
      case "SmartActionsPage:Scroll":
        return this.#watchScroll();
      case "SmartActionsPage:Status":
        return this.#status();
    }
    return null;
  }

  /**
   * @param {number} ms - How long to watch the page at most, once it's parsed.
   * @returns {Promise<boolean>} Whether it adds or changes what it declares.
   */
  async #declaresMore(ms) {
    if (this.document.readyState == "loading") {
      await new Promise(resolve =>
        this.document.addEventListener("DOMContentLoaded", resolve, {
          once: true,
        })
      );
    }
    const win = this.contentWindow;
    const hasDeclaration = node =>
      node.matches?.(DECLARATIONS) || node.querySelector?.(DECLARATIONS);
    return new Promise(resolve => {
      const done = declared => {
        observer.disconnect();
        win.clearTimeout(timer);
        resolve(declared);
      };
      const observer = new win.MutationObserver(records => {
        if (
          records.some(
            ({ addedNodes, removedNodes, target }) =>
              (target.matches ? target : target.parentElement)?.matches(
                DECLARATIONS
              ) || [...addedNodes, ...removedNodes].some(hasDeclaration)
          )
        ) {
          done(true);
        }
      });
      observer.observe(this.document, {
        attributeFilter: ["content", "href", "name", "property", "rel", "type"],
        characterData: true,
        childList: true,
        subtree: true,
      });
      const timer = win.setTimeout(() => done(false), ms);
    });
  }

  /**
   * @returns {?number} The HTTP status the page loaded with, or null for one
   *   the site changed to without loading it. A check for bots can change only
   *   its query.
   */
  #status() {
    const channel = this.docShell.currentDocumentChannel;
    return channel instanceof Ci.nsIHttpChannel &&
      channel.URI.filePath == this.document.documentURIObject.filePath
      ? channel.responseStatus
      : null;
  }

  /**
   * @param {string} hash
   * @returns {boolean} Whether the page has that section now. Links can go to
   *   ones it only adds later, like comments.
   */
  #hasTarget(hash) {
    const ids = [hash.slice(1)];
    try {
      ids.push(decodeURIComponent(ids[0]));
    } catch {}
    return ids.some(
      id =>
        this.document.getElementById(id) ||
        [...this.document.getElementsByName(id)].some(
          element => element.localName == "a"
        )
    );
  }

  /**
   * @returns {Promise<?{distance: number, percent: number}>} How far the page
   *   scrolls next, in CSS pixels, and where it ends as a percentage of how
   *   far it can scroll. Null when the user leaves before it scrolls, or when
   *   it can't scroll itself, like one that scrolls inside an element.
   */
  #watchScroll() {
    const win = this.contentWindow;
    const from = win.scrollY;
    return new Promise(resolve => {
      const done = (/** @type {?Event} */ event) => {
        win.clearInterval(timer);
        win.removeEventListener("pagehide", done);
        win.removeEventListener("scrollend", done);
        resolve(
          win.scrollMaxY && (event?.type != "pagehide" || win.scrollY != from)
            ? {
                distance: Math.round(Math.abs(win.scrollY - from)),
                percent: Math.round((100 * win.scrollY) / win.scrollMaxY),
              }
            : null
        );
      };
      let last = from;
      const timer = win.setInterval(() => {
        if (win.scrollY == last) {
          done();
        }
        last = win.scrollY;
      }, SCROLL_WAIT_MS);
      win.addEventListener("pagehide", done);
      win.addEventListener("scrollend", done);
    });
  }
}
