/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const MAX_VISIBLE_FAVICONS = 3;

/**
 * @param {Document} doc
 * @param {Array<{iconSrc: string}>} [previewIcons] - Favicons in preview order.
 * @returns {?HTMLSpanElement} The favicon cluster with a badge for extra icons.
 */
export function createPreviewFavicons(doc, previewIcons) {
  if (!previewIcons?.length) {
    return null;
  }

  const showOverflow = previewIcons.length > MAX_VISIBLE_FAVICONS;
  const visibleCount = showOverflow
    ? MAX_VISIBLE_FAVICONS - 1
    : previewIcons.length;
  const cluster = doc.createElement("span");
  cluster.className = "sw-prompt-favicons";
  // The button's label already says what the pages are.
  cluster.ariaHidden = "true";
  for (const { iconSrc } of previewIcons.slice(0, visibleCount)) {
    const icon = doc.createElement("img");
    icon.className = "sw-prompt-favicon";
    icon.alt = "";
    icon.addEventListener(
      "error",
      () => {
        icon.src = "chrome://global/skin/icons/defaultFavicon.svg";
      },
      { once: true }
    );
    icon.src = iconSrc;
    cluster.append(icon);
  }

  if (showOverflow) {
    const badge = doc.createElement("span");
    badge.className = "sw-prompt-favicon-overflow";
    badge.textContent = `+${previewIcons.length - visibleCount}`;
    cluster.append(badge);
  }
  return cluster;
}
