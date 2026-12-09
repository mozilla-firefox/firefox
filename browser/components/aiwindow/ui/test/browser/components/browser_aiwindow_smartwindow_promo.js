/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ASRouter } = ChromeUtils.importESModule(
  "resource:///modules/asrouter/ASRouter.sys.mjs"
);
const { SmartWindowNewTabPromo } = ChromeUtils.importESModule(
  "resource:///modules/asrouter/SmartWindowNewTabPromo.sys.mjs"
);

describe("SmartWindowNewTabPromo", () => {
  let sb;
  let win;

  beforeEach(async () => {
    sb = sinon.createSandbox();
    sb.stub(ASRouter, "getMessageById");
    sb.stub(ASRouter, "addImpression");
    sb.stub(ASRouter, "dispatchCFRAction");
    win = await openAIWindow();
  });

  afterEach(async () => {
    if (win) {
      await BrowserTestUtils.closeWindow(win);
    }
    win = null;
    sb?.restore();
    sb = null;
  });

  it("shows the promo in the tab's ai-window and hides it", async () => {
    const browser = win.gBrowser.selectedBrowser;
    const aiWindow = await AIWindowUI.waitForAiWindow(browser);

    await SmartWindowNewTabPromo.showPromo(browser, {
      id: "TEST_SMART_WINDOW_PROMO",
      content: { heading: "Heading", message: "Body" },
    });

    Assert.equal(
      aiWindow.promoMessage?.heading,
      "Heading",
      "showPromo gives the promo to the tab's ai-window"
    );

    SmartWindowNewTabPromo.hide(aiWindow);

    Assert.equal(aiWindow.promoMessage, null, "hide removes the promo");
  });
});

describe("smartwindow-promo", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openComponentTestPage(
      "test_smartwindow_promo_page.html",
      "smartwindow-promo"
    );
    browser = tab.linkedBrowser;
  });

  afterEach(async () => {
    if (tab) {
      await BrowserTestUtils.removeTab(tab);
    }
    tab = null;
  });

  it("hides the dismiss button by default", async () => {
    await setPromoMessage(browser, {
      heading: "Heading",
      message: "Body",
      secondaryActionText: "Not now",
      primaryActionText: "Try it",
    });

    await SpecialPowers.spawn(browser, [], async () => {
      const promo = content.document.getElementById("test-promo");
      const mozPromo = promo.shadowRoot.querySelector("moz-promo");
      await mozPromo.updateComplete;
      Assert.ok(
        !mozPromo.shadowRoot.querySelector("moz-button.close"),
        "moz-promo close (X) button is absent when dismissable is not set"
      );
    });
  });

  describe("when dismissable", () => {
    beforeEach(async () => {
      await setPromoMessage(browser, {
        heading: "Heading",
        message: "Body",
        secondaryActionText: "Not now",
        primaryActionText: "Try it",
        dismissable: true,
      });
    });

    it("fires SmartWindowPromo:Dismiss from the dismiss button", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const promo = content.document.getElementById("test-promo");
        const mozPromo = promo.shadowRoot.querySelector("moz-promo");
        await mozPromo.updateComplete;
        const closeButton =
          mozPromo.shadowRoot.querySelector("moz-button.close");
        Assert.ok(
          closeButton,
          "moz-promo close (X) button is present when dismissable is true"
        );
        await closeButton.updateComplete;
        let dismissEvent = null;
        let closeEvent = null;
        promo.addEventListener(
          "SmartWindowPromo:Dismiss",
          e => (dismissEvent = e),
          { once: true }
        );
        promo.addEventListener(
          "SmartWindowPromo:Close",
          e => (closeEvent = e),
          { once: true }
        );

        closeButton.click();

        Assert.ok(
          dismissEvent,
          "Clicking the X should fire SmartWindowPromo:Dismiss"
        );
        Assert.ok(
          !closeEvent,
          "Clicking the X should not fire SmartWindowPromo:Close"
        );
        Assert.ok(mozPromo.isConnected, "moz-promo stays mounted");
      });
    });

    it("fires SmartWindowPromo:Close from the secondary button", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const promo = content.document.getElementById("test-promo");
        const secondaryButton = promo.shadowRoot.querySelector(
          'moz-button[slot="actions"][type="ghost"]'
        );
        Assert.ok(secondaryButton, "Not now button should be present");
        await secondaryButton.updateComplete;
        let dismissEvent = null;
        let closeEvent = null;
        promo.addEventListener(
          "SmartWindowPromo:Dismiss",
          e => (dismissEvent = e),
          { once: true }
        );
        promo.addEventListener(
          "SmartWindowPromo:Close",
          e => (closeEvent = e),
          { once: true }
        );

        secondaryButton.click();

        Assert.ok(
          closeEvent,
          "Clicking the secondary button should fire SmartWindowPromo:Close"
        );
        Assert.ok(
          !dismissEvent,
          "Clicking the secondary button should not fire SmartWindowPromo:Dismiss"
        );
      });
    });
  });
});

/**
 * Sets the resolved promo content on the test page's promo and waits for it
 * to paint.
 *
 * @param {MozBrowser} browser - The test page's browser.
 * @param {object} message - Resolved promo content.
 */
async function setPromoMessage(browser, message) {
  await setComponentProps(browser, "test-promo", { message });
  await SpecialPowers.spawn(browser, [], async () => {
    await new Promise(resolve =>
      content.requestAnimationFrame(() =>
        content.requestAnimationFrame(resolve)
      )
    );
  });
}
