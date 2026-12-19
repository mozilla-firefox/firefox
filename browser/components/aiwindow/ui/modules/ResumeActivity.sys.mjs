/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  isAllowedURLProtocol:
    "moz-src:///browser/components/aiwindow/models/SecurityProperties.sys.mjs",
  JourneyManager:
    "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyManager.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
});

// Process-wide PUWYLO state shared across AI Window tabs and windows.
let _resumeSectionHiddenForSession = false;
const _resumedJourneyIdsByTab = new WeakMap();

export const ResumeActivity = {
  /**
   * Don’t show a journey that was just picked up.
   *
   * @param {string} memoryId
   * @param {Array<MozTabbrowserTab>} tabs
   */
  markTabsResumedFrom(memoryId, tabs) {
    for (const tab of tabs) {
      let ids = _resumedJourneyIdsByTab.get(tab);
      if (!ids) {
        ids = new Set();
        _resumedJourneyIdsByTab.set(tab, ids);
      }
      ids.add(memoryId);
    }
  },

  /**
   * @param {MozTabbrowserTab} tab
   * @returns {Set<string>} Memory IDs of journeys resumed into the tab.
   */
  getJourneysResumedIn(tab) {
    return _resumedJourneyIdsByTab.get(tab) ?? new Set();
  },

  /**
   * @param {object} journey - A journey suggestion
   * @param {object} journey.memory
   * @param {object} journey.content
   * @returns {object} The starter that resumes the journey.
   */
  journeyStarter({ memory, content }) {
    return {
      text: content.headline,
      type: "resume",
      previewIcons: content.previewTabs.map(({ url }) => ({
        iconSrc: `page-icon:${url}`,
      })),
      memory,
      content,
    };
  },

  /**
   * @returns {boolean} Whether Smart Window offers to pick up where the user
   *   left off, which the smartWindow Nimbus feature can turn off.
   */
  get enabled() {
    return (
      lazy.NimbusFeatures.smartWindow.getVariable("resumeActivity") ?? true
    );
  },

  /**
   * @param {string} memoryId - The journey's memory.
   * @param {MozTabbrowserTab} tab
   * @returns {boolean} Whether the journey was dismissed, snoozed or resumed
   *   into the tab, so isn't offered there.
   */
  isJourneyHidden(memoryId, tab) {
    return (
      this.getJourneysResumedIn(tab).has(memoryId) ||
      lazy.JourneyManager.isStoredJourneySuppressed(memoryId)
    );
  },

  /**
   * @param {Array<object>} starters
   * @param {MozTabbrowserTab} tab
   * @returns {Array<object>} The starters without journeys that were dismissed
   *   or resumed into the tab.
   */
  withoutDismissedJourneys(starters, tab) {
    return starters.filter(
      ({ memory }) => !memory || !this.isJourneyHidden(memory.id, tab)
    );
  },

  /**
   * The sidebar page comes first, unticked.
   *
   * @param {Array<{url: string, title: string}>} previewTabs
   * @param {?{uri: nsIURI, title: string}} page - The sidebar page
   * @returns {Array<object>} Rows for the confirmation card
   */
  resumeCardTabs(previewTabs, page) {
    let rows = previewTabs.map(({ url, title }) => ({
      url,
      title,
      checked: false,
    }));
    if (page && lazy.isAllowedURLProtocol(page.uri.spec)) {
      rows = [
        { url: page.uri.spec, title: page.title, checked: false },
        ...rows.filter(
          ({ url }) =>
            Services.io.newURI(url).specIgnoringRef !== page.uri.specIgnoringRef
        ),
      ];
    }
    return rows.map((row, index) => ({
      ...row,
      token: String(index),
      iconSrc: `page-icon:${row.url}`,
    }));
  },

  /**
   * Hides empty resume states across AI Window tabs until suggestions become
   * available or the browser restarts.
   *
   * TODO Bug 2064698: Persist this state and use journey availability
   * instead of a locally tracked flag.
   */
  hideSectionForSession() {
    _resumeSectionHiddenForSession = true;
  },

  /**
   * Clears a previous empty-state hide when suggestions become available.
   */
  clearSectionHiddenForSession() {
    _resumeSectionHiddenForSession = false;
  },

  /**
   * @returns {boolean} Whether the resume section was hidden this session.
   */
  isSectionHiddenForSession() {
    return _resumeSectionHiddenForSession;
  },
};
