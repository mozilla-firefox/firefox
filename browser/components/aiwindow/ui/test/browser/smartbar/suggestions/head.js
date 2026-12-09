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

/**
 * Asserts the Smartbar suggestions view position and visibility. When the
 * view is visible, also checks that it opens on the expected side of the
 * input and that the view and the input stay inside the window.
 *
 * @param {MozBrowser} browser - The browser element
 * @param {boolean} shouldBeVisible - Whether the suggestions view should be visible
 * @param {string} expectedPosition - The expected position
 */
async function assertSmartbarSuggestionsVisible(
  browser,
  shouldBeVisible,
  expectedPosition = "bottom"
) {
  const contentWindow = browser.contentWindow;
  const aiWindowElement = contentWindow.document.querySelector("ai-window");
  const smartbarElement = aiWindowElement.smartbar;
  const urlbarView = smartbarElement.querySelector(".urlbarView");

  Assert.equal(
    BrowserTestUtils.isVisible(urlbarView),
    shouldBeVisible,
    `Suggestions view element should be visible: ${shouldBeVisible}`
  );
  Assert.equal(
    smartbarElement.getAttribute("suggestions-position"),
    expectedPosition,
    `Suggestions position should be: ${expectedPosition}`
  );

  if (!shouldBeVisible) {
    return;
  }

  const viewRect = urlbarView.getBoundingClientRect();
  const inputRect = smartbarElement.inputField.getBoundingClientRect();
  // DOMRect values are only float32-precise, so edges that touch in layout
  // can differ by a rounding error once the view holds several rows.
  const roundingTolerance = 0.001;
  if (expectedPosition == "top") {
    Assert.lessOrEqual(
      viewRect.bottom,
      inputRect.top + roundingTolerance,
      "Suggestions should open above the input"
    );
  } else {
    Assert.greaterOrEqual(
      viewRect.top,
      inputRect.bottom - roundingTolerance,
      "Suggestions should open below the input"
    );
  }
  Assert.greaterOrEqual(
    viewRect.top,
    0,
    "Suggestions should not be cut off by the top of the window"
  );
  Assert.lessOrEqual(
    viewRect.bottom,
    contentWindow.innerHeight,
    "Suggestions should not be cut off by the bottom of the window"
  );
  Assert.lessOrEqual(
    inputRect.bottom,
    contentWindow.innerHeight,
    "Input should stay inside the window when the suggestions open"
  );
}
