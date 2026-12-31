/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Asks pages about themselves for the suggestions toolbar.
 */
export class SmartActionsPageParent extends JSWindowActorParent {
  /**
   * @param {number} ms - How long to watch the page at most, once it's parsed.
   * @returns {Promise<boolean>} Whether it adds or changes what it declares.
   */
  declaresMore(ms) {
    return this.sendQuery("SmartActionsPage:DeclaresMore", ms);
  }

  /**
   * @param {string[]} hashes - The #fragments of the page's links to itself.
   * @returns {Promise<string[]>} The ones that are on the page now.
   */
  async keepFound(hashes) {
    const found = await this.sendQuery("SmartActionsPage:KeepFound", hashes);
    // Only ones it was asked about, since they go in the prompt.
    return hashes.filter(hash => found.includes(hash));
  }

  /**
   * @returns {Promise<?{distance: number, percent: number}>} How far the page
   *   scrolls next, in CSS pixels, and where it ends as a percentage of how
   *   far it can scroll, or null when that can't be measured.
   */
  scroll() {
    return this.sendQuery("SmartActionsPage:Scroll");
  }

  /**
   * @returns {Promise<?number>} The HTTP status the page loaded with, or null
   *   for one the site changed to without loading it.
   */
  status() {
    return this.sendQuery("SmartActionsPage:Status");
  }
}
