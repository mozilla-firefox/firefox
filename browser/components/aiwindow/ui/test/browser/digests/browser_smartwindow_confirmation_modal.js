/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const MODAL_PAGE =
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/digests/test_smartwindow_confirmation_modal_page.html";

const LABEL_L10N_ID = "smartwindow-digest-delete-modal";
const CARD_L10N_IDS = {
  headingL10nId: "smartwindow-digest-delete-heading",
  messageL10nId: "smartwindow-digest-delete-message",
  confirmL10nId: "smartwindow-digest-delete-confirm",
};
const DEFAULT_CANCEL_L10N_ID = "smartwindow-confirmation-cancel";

describe("smartwindow-confirmation-modal", () => {
  let tab, win, modal;

  const dialog = () => modal.shadowRoot.querySelector("dialog");
  const card = () => modal.querySelector("smartwindow-confirmation-card");
  const inCard = selector => card().shadowRoot.querySelector(selector);

  async function click(target) {
    await target.updateComplete;
    target.scrollIntoView({ block: "center" });
    await TestUtils.waitForCondition(
      () => target.getBoundingClientRect().width,
      "The target has rendered"
    );
    await new Promise(resolve => win.requestAnimationFrame(resolve));
    EventUtils.synthesizeMouseAtCenter(target, {}, win);
  }

  function waitForClosed(message) {
    return BrowserTestUtils.waitForMutationCondition(
      dialog(),
      { attributeFilter: ["open"] },
      () => !dialog().open,
      message
    );
  }

  beforeEach(async () => {
    tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, MODAL_PAGE);
    win = tab.linkedBrowser.contentWindow;
    await win.customElements.whenDefined("smartwindow-confirmation-modal");
    modal = win.document.createElement("smartwindow-confirmation-modal");
    modal.labelL10nId = LABEL_L10N_ID;
    const confirmationCard = win.document.createElement(
      "smartwindow-confirmation-card"
    );
    Object.assign(confirmationCard, CARD_L10N_IDS);
    modal.append(confirmationCard);
    win.document.body.appendChild(modal);
    await modal.open();
  });

  afterEach(() => {
    BrowserTestUtils.removeTab(tab);
    tab = win = modal = null;
  });

  describe("opening", () => {
    it("asks for confirmation in a modal dialog, starting on Cancel", () => {
      ok(dialog().matches(":modal"), "The dialog is open as a modal");
      is(win.document.activeElement, card(), "Focus is in the card");
      is(
        card().shadowRoot.activeElement,
        inCard(".cancel-button"),
        "Focus starts on Cancel"
      );
    });

    it("shows the text it was given", async () => {
      const { l10n } = win.document;
      await l10n.translateFragment(modal.shadowRoot);
      await l10n.translateFragment(card().shadowRoot);
      const [label, heading, message, confirm, cancel] =
        await l10n.formatMessages([
          LABEL_L10N_ID,
          CARD_L10N_IDS.headingL10nId,
          CARD_L10N_IDS.messageL10nId,
          CARD_L10N_IDS.confirmL10nId,
          DEFAULT_CANCEL_L10N_ID,
        ]);
      const attribute = (msg, name) =>
        msg.attributes.find(attr => attr.name == name).value;

      is(
        dialog().getAttribute("aria-label"),
        attribute(label, "aria-label"),
        "The dialog is labelled"
      );
      is(inCard("h2").textContent, heading.value, "The heading is shown");
      is(inCard("p").textContent, message.value, "The message is shown");
      is(
        inCard(".confirm-button").label,
        attribute(confirm, "label"),
        "Confirm has its label"
      );
      is(
        inCard(".cancel-button").label,
        attribute(cancel, "label"),
        "Cancel uses the default label"
      );
    });
  });

  describe("cancelling", () => {
    it("closes and fires smartwindow-confirmation-card:cancel on Cancel", async () => {
      const cancelled = BrowserTestUtils.waitForEvent(
        win.document,
        "smartwindow-confirmation-card:cancel"
      );
      const closed = waitForClosed("Cancel closes the modal");
      await click(inCard(".cancel-button"));
      await Promise.all([cancelled, closed]);
    });

    it("closes on Escape", async () => {
      const closed = waitForClosed("Escape closes the modal");
      EventUtils.synthesizeKey("KEY_Escape", {}, win);
      await closed;
    });

    it("cancels on Enter, since focus starts on Cancel", async () => {
      const cancelled = BrowserTestUtils.waitForEvent(
        win.document,
        "smartwindow-confirmation-card:cancel"
      );
      await SimpleTest.promiseFocus(win);
      await TestUtils.waitForCondition(
        () => card().shadowRoot.activeElement == inCard(".cancel-button"),
        "Cancel has focus"
      );
      await new Promise(resolve => win.requestAnimationFrame(resolve));
      const closed = waitForClosed("Enter closes the modal");
      EventUtils.synthesizeKey("KEY_Enter", {}, win);
      await Promise.all([cancelled, closed]);
    });
  });

  describe("confirming", () => {
    it("closes and fires smartwindow-confirmation-card:confirm on the confirm button", async () => {
      const confirmed = BrowserTestUtils.waitForEvent(
        win.document,
        "smartwindow-confirmation-card:confirm"
      );
      const closed = waitForClosed("Confirming closes the modal");
      await click(inCard(".confirm-button"));
      await Promise.all([confirmed, closed]);
    });
  });
});
