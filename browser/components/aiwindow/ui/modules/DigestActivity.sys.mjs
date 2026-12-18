/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  DigestManager:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs",
});

export const DIGEST_HIGHLIGHT_DURATION_MS = 20 * 60 * 1000;
export const DIGEST_HIGHLIGHT_CLEARED = "smartwindow-digest-highlight-cleared";
export const DIGEST_DISMISSED = "smartwindow-digest-dismissed";
export const DIGEST_ENABLED = "smartwindow-digest-enabled";

const _clearedHighlightDigestIds = new Set();
const _enabledAtByDigestId = new Map();

export const DigestActivity = {
  DIGEST_HIGHLIGHT_CLEARED,
  DIGEST_DISMISSED,
  DIGEST_ENABLED,

  /**
   * Loads the suggestions the "Create a digest" menu lists: every suggested
   * digest except the best one with a pregenerated report, which gets its own
   * "Try this" prompt.
   *
   * @returns {Promise<object[]>} Suggested digests, in stored order.
   */
  async getCreateMenuSuggestions() {
    const { other } = await lazy.DigestManager.getSuggestedDigests();
    return other;
  },

  /**
   * Starts a digest's highlight and tells every window the digest is enabled.
   * Call it when the digest is enabled.
   *
   * @param {string} digestId
   */
  markEnabled(digestId) {
    _enabledAtByDigestId.set(digestId, Date.now());
    _clearedHighlightDigestIds.delete(digestId);
    Services.obs.notifyObservers(null, DIGEST_ENABLED, digestId);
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
