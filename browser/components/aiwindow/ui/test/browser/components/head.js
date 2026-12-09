/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

/**
 * Sets properties on a component of a test page and waits for it to render.
 *
 * @param {MozBrowser} browser - The test page's browser.
 * @param {string} id - The component's element ID.
 * @param {object} props - Properties to assign to the component.
 */
async function setComponentProps(browser, id, props) {
  await SpecialPowers.spawn(browser, [id, props], async (elementId, values) => {
    const el = content.document.getElementById(elementId);
    Object.assign(el, values);
    await el.updateComplete;
  });
}
