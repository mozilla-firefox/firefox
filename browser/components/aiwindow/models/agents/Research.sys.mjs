/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Entry point for the research agent. The /research command calls it with
 * the typed topic. This is a stub for the models team to implement.
 */
export const Research = {
  /**
   * Starts a research report in the background
   *
   * @param {object} _options
   * @param {string} _options.topic - What to research
   * @param {Array<{url: string, title?: string}>} [_options.tabs] - Tabs the
   *   user chose to research with
   * @param {Array<{question: string, answer: string}>} [_options.answers] -
   *   Answers to the clarifying questions
   * @param {object} [_options.conversation] - The ChatConversation the
   *   research was started from
   * @returns {Promise<{reportId: string, id: string}>}
   */
  async startReport(_options) {
    return { reportId: "", id: "" };
  },
};
