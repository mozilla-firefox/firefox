/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

// What the stubbed mention search offers after typing @.
const MENTION_SUGGESTIONS = [
  {
    url: "https://example.com/1",
    title: "Page 1",
    icon: "",
    type: MENTION_TYPE.TAB_OPEN,
    timestamp: Date.now(),
  },
  {
    url: "https://example.com/2",
    title: "Page 2",
    icon: "",
    type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
    timestamp: Date.now(),
  },
  {
    url: "https://example.com/3",
    title: "Page 3",
    icon: "",
    type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
    timestamp: Date.now() - 1000,
  },
  {
    url: "https://example.com/4",
    title: "Page 4",
    icon: "",
    type: MENTION_TYPE.TAB_RECENTLY_CLOSED,
    timestamp: Date.now() - 2000,
  },
];

/**
 * Makes the mention search offer MENTION_SUGGESTIONS for the rest of the
 * file. Call it from `add_setup`.
 *
 * @returns {Promise<sinon.SinonStub>} The SmartbarMentionsPanelSearch
 *   startQuery stub.
 */
async function stubMentionSearch() {
  const stub = sinon
    .stub(SmartbarMentionsPanelSearch.prototype, "startQuery")
    .returns(MENTION_SUGGESTIONS);
  registerCleanupFunction(() => stub.restore());
  return stub;
}

/**
 * Replaces the window's tabs with a fresh Smart Window page and waits for its
 * Smartbar editor.
 *
 * @param {ChromeWindow} win
 * @returns {Promise<Element>} The page's ai-window element.
 */
async function openOnlySmartbarTab(win) {
  const aiWindow = await openOnlyAIWindowTab(win);
  await TestUtils.waitForCondition(
    () => aiWindow.smartbar?.inputField?.view,
    "Wait for the Smartbar editor"
  );
  return aiWindow;
}
