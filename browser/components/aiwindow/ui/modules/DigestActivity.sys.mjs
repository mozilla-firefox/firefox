/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export const DIGEST_HIGHLIGHT_DURATION_MS = 20 * 60 * 1000;
export const DIGEST_HIGHLIGHT_CLEARED = "smartwindow-digest-highlight-cleared";
export const DIGEST_DISMISSED = "smartwindow-digest-dismissed";

const _clearedHighlightDigestIds = new Set();
const _enabledAtByDigestId = new Map();

export const DigestActivity = {
  /**
   * Starts a digest's highlight. Call it when the digest is enabled.
   *
   * @param {string} digestId
   */
  markEnabled(digestId) {
    _enabledAtByDigestId.set(digestId, Date.now());
    _clearedHighlightDigestIds.delete(digestId);
  },

  /**
   * A digest enabled this session is highlighted for
   * DIGEST_HIGHLIGHT_DURATION_MS, until its prompt is first clicked in any
   * window, or until the browser restarts.
   *
   * @param {{id: string}} digest
   * @returns {number} Epoch milliseconds when the highlight ends, or 0 for no
   *   highlight.
   */
  getHighlightExpiresAt({ id }) {
    const enabledAt = _enabledAtByDigestId.get(id);
    if (!enabledAt || _clearedHighlightDigestIds.has(id)) {
      return 0;
    }
    return enabledAt + DIGEST_HIGHLIGHT_DURATION_MS;
  },

  /**
   * Clears a digest's highlight in every window for the rest of the session.
   *
   * @param {string} digestId
   */
  clearHighlight(digestId) {
    if (_clearedHighlightDigestIds.has(digestId)) {
      return;
    }
    _clearedHighlightDigestIds.add(digestId);
    Services.obs.notifyObservers(null, DIGEST_HIGHLIGHT_CLEARED, digestId);
  },

  /**
   * Removes a dismissed digest's pill from every window.
   *
   * @param {string} digestId
   */
  dismiss(digestId) {
    Services.obs.notifyObservers(null, DIGEST_DISMISSED, digestId);
  },
};
