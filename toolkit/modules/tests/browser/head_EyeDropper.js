/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Aliased, as ESLint knows of the EyeDropper Web API as a browser global.
const { EyeDropper: EyeDropperOverlay, getActiveEyeDropperForTests } =
  ChromeUtils.importESModule("moz-src:///toolkit/modules/EyeDropper.sys.mjs");

const RED = { r: 255, g: 0, b: 0 };
const GREEN = { r: 0, g: 200, b: 0 };
const BLUE = { r: 0, g: 128, b: 255 };
const YELLOW = { r: 255, g: 200, b: 0 };

// The page is split in four at 200px from the left and from the top: red at the
// top left, green at the top right, blue at the bottom left and yellow at the
// bottom right.
const PAGE_URL =
  "data:text/html," +
  encodeURIComponent(`<!doctype html>
  <body style="margin:0; display:grid; grid-template: 200px 1fr / 200px 1fr;
               height:100vh">
    <div style="background:rgb(255, 0, 0)"></div>
    <div style="background:rgb(0, 200, 0)"></div>
    <div style="background:rgb(0, 128, 255)"></div>
    <div style="background:rgb(255, 200, 0)"></div>
  </body>`);

/**
 * Waits for the eyedropper to be shown with a screenshot of the page, i.e.
 * with its magnifier showing a color, and returns its root element.
 *
 * @param {Document} aDoc The browser window's document.
 * @returns {Promise<Element>}
 */
async function waitForEyeDropperOpen(aDoc) {
  let eyeDropper = null;
  await TestUtils.waitForCondition(() => {
    const eyeDropperHost = aDoc.querySelector(".eyedropper-host");
    if (!eyeDropperHost?.matches(":popover-open")) {
      return false;
    }
    eyeDropper =
      eyeDropperHost.openOrClosedShadowRoot?.querySelector(".eye-dropper-root");
    return (
      eyeDropper && !eyeDropper.hidden && !eyeDropper.hasAttribute("disabled")
    );
  }, "Wait for EyeDropper open with a color shown");
  return eyeDropper;
}

/**
 * Waits for the magnifier to be shown and returns where its center is, in CSS
 * pixels relative to the browser window.
 *
 * @param {Element} aEyeDropper The root element of the eyedropper.
 * @returns {Promise<{x: number, y: number}>}
 */
async function getMagnifierCenter(aEyeDropper) {
  await TestUtils.waitForCondition(
    () => !aEyeDropper.hidden,
    "Wait for the magnifier to be shown"
  );
  const rect = aEyeDropper
    .querySelector(".eye-dropper-canvas")
    .getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/**
 * Opens the eyedropper over the page shown in the browser and waits for its
 * element to be inserted in the browser window.
 *
 * @param {XULBrowserElement} aBrowser
 * @param {object} [aOptions] Passed to EyeDropper.open().
 * @returns {Promise<{eyeDropper: Element, pickedResult: Promise}>}
 *          The root element of the eyedropper, and the promise returned by
 *          open(), wrapped so that it is not awaited along.
 */
async function openEyeDropper(aBrowser, aOptions) {
  const pickedResult = new EyeDropperOverlay(aBrowser).open(aOptions);
  const eyeDropper = await waitForEyeDropperOpen(aBrowser.ownerDocument);
  return {
    eyeDropper,
    pickedResult,
  };
}

/**
 * Records the input events the page receives.
 *
 * @param {XULBrowserElement} aBrowser
 */
function watchPageInput(aBrowser) {
  return SpecialPowers.spawn(aBrowser, [], () => {
    content.__seen = [];
    for (const type of [
      "mousemove",
      "mousedown",
      "mouseup",
      "click",
      "keydown",
      "keyup",
    ]) {
      content.addEventListener(type, () => content.__seen.push(type), true);
    }
  });
}

/**
 * @param {XULBrowserElement} aBrowser
 * @returns {Promise<string[]>} The input events seen since watchPageInput().
 */
function readPageInput(aBrowser) {
  return SpecialPowers.spawn(aBrowser, [], () => content.__seen.slice());
}

/**
 * Waits for the magnifier to be shown and checks that it is centered on the
 * given position in the page, allowing for it being rounded to a whole pixel.
 *
 * @param {Element} aEyeDropper The root element of the eyedropper.
 * @param {XULBrowserElement} aBrowser The browser the eyedropper is shown over.
 * @param {number} [aOffsetX] The expected horizontal position, in CSS pixels
 *        from the left of the browser. Defaults to the middle of the browser.
 * @param {number} [aOffsetY] The expected vertical position, in CSS pixels
 *        from the top of the browser. Defaults to the middle of the browser.
 */
async function checkMagnifierPosition(
  aEyeDropper,
  aBrowser,
  aOffsetX,
  aOffsetY
) {
  let magnifierCenter = await getMagnifierCenter(aEyeDropper);
  const browserRect = aBrowser.getBoundingClientRect();
  aOffsetX ??= browserRect.width / 2;
  aOffsetY ??= browserRect.height / 2;
  // The position is rounded down to a whole pixel.
  Assert.lessOrEqual(
    Math.abs(magnifierCenter.x - (browserRect.left + aOffsetX)),
    1,
    "The magnifier is horizontally centered on the cursor"
  );
  Assert.lessOrEqual(
    Math.abs(magnifierCenter.y - (browserRect.top + aOffsetY)),
    1,
    "The magnifier is vertically centered on the cursor"
  );
}

/**
 * Waits for the magnifier to be shown and checks that both the label and the
 * magnifier show the given color, i.e. the color under the cursor.
 *
 * @param {Element} aEyeDropper The root element of the eyedropper.
 * @param {{r: number, g: number, b: number}} aColor The expected color, each
 *        component in the 0..255 range.
 */
async function checkEyeDropperDisplayedColor(aEyeDropper, aColor) {
  const toHexString = ({ r, g, b }) => {
    return "#" + [r, g, b].map(c => c.toString(16).padStart(2, "0")).join("");
  };
  const toRGBString = ({ r, g, b }) => {
    return `rgb(${r}, ${g}, ${b})`;
  };
  await TestUtils.waitForCondition(
    () => !aEyeDropper.hidden,
    "Wait for the magnifier to be shown"
  );
  const colorValue = aEyeDropper.querySelector(".eye-dropper-color-value");
  is(
    colorValue.textContent,
    toHexString(aColor),
    `The label shows the color on the cursor`
  );
  const colorPreview = aEyeDropper.querySelector(".eye-dropper-color-preview");
  is(
    colorPreview.style.backgroundColor,
    toRGBString(aColor),
    `The magnifier shows the color on the cursor`
  );
}
