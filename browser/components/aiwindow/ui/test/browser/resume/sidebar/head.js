/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/resume/head.js",
  this
);

const SIDEBAR_JOURNEYS_PREF =
  "browser.smartwindow.resumeActivity.sidebar.enabled";
const RESUME_HEADLINE = "Pick up your research";
const MODEL_STARTERS = ["Model starter 1", "Model starter 2"];
// Part of the history of the journey in stubResumeActivityGeneration.
const JOURNEY_URL = "https://example.com/1";
const OTHER_JOURNEY_PAGE_URL = "https://example.com/2";
const OTHER_URL = "https://example.org/";

useSidebarStarters();
useFilePrefs([
  ...RESUME_ACTIVITY_PREFS,
  [SIDEBAR_JOURNEYS_PREF, true],
  // Navigating would start the semantic history engine (bug 2047325).
  ["places.semanticHistory.smartwindow.featureGate", false],
]);

/**
 * Stores the journey of stubResumeActivityGeneration, answers sidebar starter
 * requests with MODEL_STARTERS, and opens a Smart Window per test whose new
 * tab has loaded the journeys.
 *
 * @returns {AIWindowTestPage} The running test’s page, with the sandbox as
 *   `sandbox` and the generation stubs as `stubs`.
 */
function useSidebarJourneys() {
  const sandbox = useSandbox();
  beforeEach(async () => {
    page.stubs = await stubResumeActivityGeneration(sandbox);
    // MockEngineManager stubs getToken itself.
    AuthProvider.getToken.restore();
  });
  afterEach(async () => {
    await page.stubs?.cleanup();
    page.stubs = null;
  });

  const page = Object.assign(useAIWindowPerTest({ engine: true }), {
    sandbox,
    stubs: null,
  });
  beforeEach(async () => {
    answerStarterRequests(page.engine, [MODEL_STARTERS.join("\n")]);
    await TestUtils.waitForCondition(
      () => page.stubs.suggestSpy.called,
      "The new tab loads its journeys"
    );
    await page.stubs.suggestSpy.firstCall.returnValue;
  });

  return page;
}

function getSidebarAIWindow(win) {
  return AIWindowUI.findAiWindow(
    win.document.getElementById(AIWindowUI.BROWSER_ID)
  );
}

// The prompts row only renders while there are starters.
function querySidebarPrompts(win, selector) {
  const prompts = getSidebarAIWindow(win).shadowRoot.querySelector(
    "smartwindow-prompts"
  );
  return prompts ? [...prompts.shadowRoot.querySelectorAll(selector)] : [];
}

function getPromptLabels(win) {
  return querySidebarPrompts(win, ".sw-prompt-button").map(
    button => button.ariaLabel
  );
}

function waitForResumeChip(win) {
  return TestUtils.waitForCondition(
    () => getPromptLabels(win)[0] === RESUME_HEADLINE,
    "The journey starter should lead the sidebar starters"
  );
}
