/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  FaviconLoader: "resource:///modules/FaviconLoader.sys.mjs",
});

export class LinkHandlerChild extends JSWindowActorChild {
  constructor() {
    super();

    this.seenTabIcon = false;
    this._iconLoader = null;
  }

  get iconLoader() {
    if (!this._iconLoader) {
      this._iconLoader = new lazy.FaviconLoader(this);
    }
    return this._iconLoader;
  }

  /**
   * @returns {nsIURI|null} The page URI to guess /favicon.ico from, or null
   *   if favicon guessing is disabled or the page isn't http(s).
   */
  get #guessFaviconPageURI() {
    if (!Services.prefs.getBoolPref("browser.chrome.guess_favicon", true)) {
      return null;
    }

    // Use the document URI so about: error pages skip favicon guessing.
    const pageURI = this.document.documentURIObject;
    return ["http", "https"].includes(pageURI.scheme) ? pageURI : null;
  }

  /**
   * Queues the PDF site's /favicon.ico as the tab icon, with the viewer's tab
   * icon as fallback if that load fails. The favicon channel uses the site's
   * principal, so the request is same-origin with the PDF, and has no loading
   * node, because the viewer's CSP blocks HTTP(S) images.
   *
   * @param {HTMLLinkElement} link
   * @returns {boolean} Whether the site favicon was queued.
   */
  #addPdfJsTabIcon(link) {
    if (link.nodePrincipal.originNoSuffix !== "resource://pdf.js") {
      return false;
    }
    const pageURI = this.#guessFaviconPageURI;
    if (!pageURI) {
      return false;
    }
    let iconURI;
    try {
      iconURI = Services.io.newURI(link.href);
    } catch {
      return false;
    }
    if (!iconURI.schemeIs("chrome")) {
      return false;
    }
    this.iconLoader.addDefaultIcon(pageURI, {
      fallbackIconURI: iconURI,
      overrideLoadingPrincipal:
        Services.scriptSecurityManager.createContentPrincipal(
          pageURI,
          link.nodePrincipal.originAttributes
        ),
    });
    return true;
  }

  addRootIcon() {
    if (
      !this.seenTabIcon &&
      Services.prefs.getBoolPref("browser.chrome.site_icons", true)
    ) {
      const pageURI = this.#guessFaviconPageURI;
      if (pageURI) {
        this.seenTabIcon = true;
        this.iconLoader.addDefaultIcon(pageURI);
      }
    }
  }

  onHeadParsed(event) {
    if (event.target.ownerDocument != this.document) {
      return;
    }

    // Per spec icons are meant to be in the <head> tag so we should have seen
    // all the icons now so add the root icon if no other tab icons have been
    // seen.
    this.addRootIcon();

    // We're likely done with icon parsing so load the pending icons now.
    if (this._iconLoader) {
      this._iconLoader.onPageShow();
    }
  }

  onPageShow(event) {
    if (event.target != this.document) {
      return;
    }

    this.addRootIcon();

    if (this._iconLoader) {
      this._iconLoader.onPageShow();
    }
  }

  onPageHide(event) {
    if (event.target != this.document) {
      return;
    }

    if (this._iconLoader) {
      this._iconLoader.onPageHide();
    }

    this.seenTabIcon = false;
  }

  onLinkEvent(event) {
    let link = event.target;
    // Ignore sub-frames (bugs 305472, 479408).
    if (link.documentGlobal != this.contentWindow) {
      return;
    }

    let rel = link.rel && link.rel.toLowerCase();
    // We also check .getAttribute, since an empty href attribute will give us
    // a link.href that is the same as the document.
    if (!rel || !link.href || !link.getAttribute("href")) {
      return;
    }

    // Note: following booleans only work for the current link, not for the
    // whole content
    let iconAdded = false;
    let searchAdded = false;
    let rels = {};
    for (let relString of rel.split(/\s+/)) {
      rels[relString] = true;
    }

    for (let relVal in rels) {
      let isRichIcon = false;

      switch (relVal) {
        case "apple-touch-icon":
        case "apple-touch-icon-precomposed":
        case "fluid-icon":
          isRichIcon = true;
        // fall through
        case "icon":
          if (iconAdded || link.hasAttribute("color") || rel.includes("mask")) {
            // TODO (Bug 1337397): Add support for mask-icon favicons.
            break;
          }

          if (!Services.prefs.getBoolPref("browser.chrome.site_icons", true)) {
            return;
          }

          if (
            (!isRichIcon && this.#addPdfJsTabIcon(link)) ||
            this.iconLoader.addIconFromLink(link, isRichIcon)
          ) {
            iconAdded = true;
            if (!isRichIcon) {
              this.seenTabIcon = true;
            }
          }
          break;
        case "search":
          if (!searchAdded && event.type == "DOMLinkAdded") {
            let type = link.type && link.type.toLowerCase();
            type = type.replace(/^\s+|\s*(?:;.*)?$/g, "");

            // Note: This protocol list should be kept in sync with
            // the one in OpenSearchEngine's install function.
            let re = /^https?:/i;
            if (
              type == "application/opensearchdescription+xml" &&
              link.title &&
              re.test(link.href)
            ) {
              let engine = { title: link.title, href: link.href };
              this.sendAsyncMessage("Link:AddSearch", {
                engine,
              });
              searchAdded = true;
            }
          }
          break;
      }
    }
  }

  handleEvent(event) {
    switch (event.type) {
      case "pageshow":
        return this.onPageShow(event);
      case "pagehide":
        return this.onPageHide(event);
      case "DOMHeadElementParsed":
        return this.onHeadParsed(event);
      default:
        return this.onLinkEvent(event);
    }
  }
}
