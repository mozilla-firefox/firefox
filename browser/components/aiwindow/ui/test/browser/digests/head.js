/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head-common.js */
Services.scriptloader.loadSubScript(
  new URL("head-common.js", getRootDirectory(gTestPath)).href,
  this
);

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.smartwindow.memories.dailyDigest.enabled", true]],
  });
});

/**
 * Deletes every stored digest, so each test starts without any.
 */
async function deleteAllDigests() {
  const { DigestStore } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
  );
  for (const { id } of await DigestStore.getDigests()) {
    await DigestStore.deleteDigest(id);
  }
}

/**
 * Waits for a popover to report its new state.
 *
 * @param {HTMLElement} popover
 * @param {"open"|"closed"} state
 * @returns {Promise<Event>}
 */
function waitForPopoverState(popover, state) {
  return BrowserTestUtils.waitForEvent(
    popover,
    "toggle",
    false,
    event => event.newState === state
  );
}

/**
 * Waits for the digest settings form to open.
 *
 * @param {Document} doc - The page that opens the form.
 * @returns {Promise<{modal: Element, form: Element}>}
 */
async function waitForDigestForm(doc) {
  const modal = await waitForChange(
    doc.body,
    () => doc.body.querySelector("smartwindow-digest-modal"),
    "The digest modal is added"
  );
  await doc.defaultView.customElements.whenDefined("smartwindow-digest-modal");
  const form = await waitForChange(
    modal.shadowRoot,
    () => modal.shadowRoot.querySelector("smartwindow-digest-form"),
    "The digest form renders"
  );
  await form.updateComplete;
  return { modal, form };
}
