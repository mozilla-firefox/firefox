/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// What a page declares itself with, as PageExtractor reads it.
const DECLARATIONS =
  'link[rel~="canonical" i], meta[name], meta[property], script[type="application/ld+json"]';

/**
 * Watches the pages the suggestions toolbar finds actions for, and finds what
 * its jumps can go to.
 */
export class SmartActionsPageChild extends JSWindowActorChild {
  receiveMessage({ data, name }) {
    switch (name) {
      case "SmartActionsPage:DeclaresMore":
        return this.#declaresMore(data);
      case "SmartActionsPage:KeepFound":
        return data.filter(hash => this.#hasTarget(hash));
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
}
