/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

// Purpose the tab-group-naming feature resolves to (see FEATURE_PURPOSES in
// PromptLoader). MockEngineManager keys engines by purpose.
const NAMING_PURPOSE = "auto-tab-grouping";

// head.js's add_setup forces on-device labels for the whole directory, and
// runs after this file loads.
const gLlmLabelForGroup = AutoTabGroupingSuggestions._llmLabelForGroup;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.autoTabGrouping.minTabsPerGroup", 2],
      ["browser.smartwindow.autoTabGrouping.maxGroups", 3],
    ],
  });
  // The LLM naming call itself is NOT stubbed here, only its network boundary
  // (via MockEngineManager), so _llmLabelForGroup runs for real: prompt load,
  // title sanitization/cap, rendering, and response post-processing.
  AutoTabGroupingSuggestions._llmLabelForGroup = gLlmLabelForGroup;
});

describe("Auto Tab Grouping LLM group labels", () => {
  let mockEngine;
  let manager;

  beforeEach(() => {
    mockEngine = new MockEngineManager();
  });

  afterEach(async () => {
    manager?.restore();
    manager = null;
    await mockEngine.cleanupMocks();
  });

  it("uses the model's label for the real tab titles", async () => {
    manager = installManager({
      tabs: [
        makeTab("Q3 Roadmap", "https://a.example/"),
        makeTab("Barcelona Trip", "https://b.example/"),
      ],
      cohesion: 0.9,
    });

    const proposalsPromise = AutoTabGroupingSuggestions.buildProposals([]);
    const { request, respond } = await mockEngine.captureRequest({
      purpose: NAMING_PURPOSE,
    });

    // The titles reached the model through the real code path, not a stub.
    Assert.ok(
      JSON.stringify(request).includes("Q3 Roadmap"),
      "The real tab titles are sent to the model"
    );
    Assert.ok(
      JSON.stringify(request).includes(
        `Name this group of tabs in ${Services.locale.appLocale}.`
      ),
      "The system prompt names the group in the app locale"
    );
    Assert.ok(
      !JSON.stringify(request).includes("{locale}"),
      "No unfilled locale placeholder reaches the model"
    );

    respond("Work Docs");
    const proposals = await proposalsPromise;

    Assert.equal(
      proposals[0].label,
      "Work Docs",
      "The model's label is used and does not fall back to on-device"
    );
    Assert.equal(manager.onDeviceCalls(), 0, "The on-device model is not used");
  });

  describe("for a group of two tabs", () => {
    beforeEach(() => {
      manager = installManager({
        tabs: [
          makeTab("A", "https://a.example/"),
          makeTab("B", "https://b.example/"),
        ],
        cohesion: 0.9,
      });
    });

    it("truncates an over-long label", async () => {
      const proposalsPromise = AutoTabGroupingSuggestions.buildProposals([]);
      const { respond } = await mockEngine.captureRequest({
        purpose: NAMING_PURPOSE,
      });

      respond("Work Documents and Travel Planning Notes");
      const proposals = await proposalsPromise;

      const label = proposals[0].label;
      Assert.lessOrEqual(
        label.length,
        25,
        `An over-long label is truncated (got "${label}")`
      );
      Assert.ok(
        !/\s(and|or|&)$/i.test(label),
        "A dangling trailing connective left by truncation is removed"
      );
    });

    it("drops a group the model declines to label", async () => {
      const proposalsPromise = AutoTabGroupingSuggestions.buildProposals([]);
      const { respond } = await mockEngine.captureRequest({
        purpose: NAMING_PURPOSE,
      });

      // An empty response from an available model is a deliberate decline
      // (NSFW).
      respond("");
      const proposals = await proposalsPromise;

      Assert.equal(
        manager.onDeviceCalls(),
        0,
        "A blocked group does not fall back to the on-device model"
      );
      Assert.equal(proposals.length, 0, "The blocked group is dropped");
    });

    it("falls back to the on-device label when the model call fails", async () => {
      const proposalsPromise = AutoTabGroupingSuggestions.buildProposals([]);
      const { reject } = await mockEngine.captureRequest({
        purpose: NAMING_PURPOSE,
      });

      // Simulate a server / rate-limit error on the model call.
      reject(new Error("Rate limited"));
      const proposals = await proposalsPromise;

      Assert.equal(
        proposals[0].label,
        "On-Device Label",
        "A failed model call falls back to the on-device label"
      );
    });
  });
});

/**
 * @param {string} label
 * @param {string} url
 * @returns {object} The parts of a tab that labeling reads.
 */
function makeTab(label, url) {
  return {
    label,
    linkedBrowser: { currentURI: Services.io.newURI(url) },
  };
}

/**
 * Installs a manager stub whose clustering step returns a fixed cluster.
 *
 * @param {object} cluster - The one cluster to propose
 * @param {string} [onDeviceLabel] - The on-device model's label
 * @returns {{onDeviceCalls: () => number, restore: () => void}}
 */
function installManager(cluster, onDeviceLabel = "On-Device Label") {
  const original = AutoTabGroupingSuggestions._manager;
  let onDeviceCalls = 0;
  AutoTabGroupingSuggestions._manager = {
    async generateClusters() {
      return { clusterRepresentations: [cluster] };
    },
    async getPredictedLabelForGroup() {
      onDeviceCalls++;
      return onDeviceLabel;
    },
  };
  AutoTabGroupingSuggestions._labelCache.clear();
  return {
    onDeviceCalls: () => onDeviceCalls,
    restore() {
      AutoTabGroupingSuggestions._manager = original;
      AutoTabGroupingSuggestions._labelCache.clear();
    },
  };
}
