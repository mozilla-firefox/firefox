/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 1930133 - Google Maps edit dialogs broken on country domains with dFPI
 *
 * On country domains such as www.google.co.uk, the "Suggest an edit" dialogs
 * are www.google.com iframes, which need unpartitioned cookies to see that the
 * user is logged in.  This shim requests storage access for
 * https://www.google.com when such a dialog is opened, and reloads the iframe
 * once access is granted.
 */

// Third-party origin we need to request storage access for.
const STORAGE_ACCESS_ORIGIN = "https://www.google.com";
const EDIT_FRAME_URL_PREFIX = `${STORAGE_ACCESS_ORIGIN}/local/place/rap/`;

const seenFrames = new WeakSet();

async function requestAccessAndReload(iframe) {
  console.warn(
    `When editing places in Google Maps, Firefox calls the Storage Access API on behalf of the site. See https://bugzilla.mozilla.org/show_bug.cgi?id=1930133 for details.`
  );

  try {
    await document.requestStorageAccessForOrigin(STORAGE_ACCESS_ORIGIN);
  } catch {
    return;
  }

  // Dialogs opened from now on will load with access.
  observer.disconnect();

  // eslint-disable-next-line no-self-assign
  iframe.src = iframe.src;
}

// The dialog is added while handling the click that opens it, so the request
// can use that click's user activation.
const observer = new MutationObserver(() => {
  for (const iframe of document.getElementsByTagName("iframe")) {
    if (
      !seenFrames.has(iframe) &&
      iframe.src.startsWith(EDIT_FRAME_URL_PREFIX)
    ) {
      seenFrames.add(iframe);
      requestAccessAndReload(iframe);
    }
  }
});
observer.observe(document, { childList: true, subtree: true });
