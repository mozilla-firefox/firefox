/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The internal pages the chat may link to, one check each. Callers compose the
 * set they trust: AIChatContentParent gates navigation, ai-chat-message gates
 * whether a link stays clickable and additionally requires a generated page to
 * have been seen, which the parent process has no access to.
 */

// A generated page's slug, as minted by AITabStore.
const PAGE_NAME_REGEX = /^[\w-]+(\.html)?$/;

/**
 * The browser settings page, under either of its names.
 *
 * @param {?URL} url
 * @returns {boolean}
 */
export function isSettingsURL(url) {
  return (
    url?.protocol === "about:" &&
    (url.pathname === "preferences" || url.pathname === "settings")
  );
}

/**
 * The tasks page, which is internal UI for configuring tasks and renders no
 * content from the pages it is configured with.
 *
 * @param {?URL} url
 * @returns {boolean}
 */
export function isTasksURL(url) {
  return url?.protocol === "about:" && url.pathname === "smartwindowtasks";
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether an ai: host names an AI task rather than a generated page. Task
 * hosts are UUIDs, so a page slug never has that shape.
 *
 * @param {string} host
 * @returns {boolean}
 */
export function isTaskHost(host) {
  return UUID_REGEX.test(host);
}

/**
 * Whether a string is usable as the name of a generated page.
 *
 * @param {string} pageName
 * @returns {boolean}
 */
export function isSmartPageName(pageName) {
  return PAGE_NAME_REGEX.test(pageName) && !isTaskHost(pageName);
}

/**
 * The slug a generated page URL addresses, or null when the URL does not name
 * a page that could be stored. Validated here so a page name the model
 * invented cannot reach the store or be treated as trusted.
 *
 * @param {?URL} url - ai://[slug]/ or about:smartpage?page=[slug].
 * @returns {?string}
 */
export function getSmartPageName(url) {
  if (url?.protocol == "ai:") {
    return url.pathname == "/" && isSmartPageName(url.hostname)
      ? url.hostname
      : null;
  }

  if (url?.protocol !== "about:" || url.pathname !== "smartpage") {
    return null;
  }

  const pageName = url.searchParams.get("page");
  return pageName && isSmartPageName(pageName) ? pageName : null;
}

/**
 * A generated page (ai://[slug]/ or about:smartpage?page=[slug]). The
 * page's own content is untrusted: it is displayed without being interpreted
 * as markup and its links are handled as web navigation.
 *
 * @param {?URL} url
 * @returns {boolean}
 */
export function isSmartPageURL(url) {
  return !!getSmartPageName(url);
}
