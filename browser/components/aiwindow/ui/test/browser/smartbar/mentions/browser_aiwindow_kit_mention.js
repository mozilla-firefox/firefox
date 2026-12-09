/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_PAGE = getRootDirectory(gTestPath) + "test_kit_mention_page.html";

describe("kit-mention", () => {
  let tab;

  beforeEach(async () => {
    tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TEST_PAGE);
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      await content.customElements.whenDefined("kit-mention");
    });
  });

  afterEach(() => {
    if (tab) {
      BrowserTestUtils.removeTab(tab);
      tab = null;
    }
  });

  it("renders no image before a trigger", async () => {
    const shown = await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
      const shadow = content.document.getElementById("kit").shadowRoot;
      ok(shadow, "kit-mention has a shadow root");
      return !!shadow.querySelector("img");
    });

    Assert.ok(!shown, "No img rendered before trigger");
  });

  it("renders an image on a definite mention trigger", async () => {
    const shown = await triggerKitMention(tab.linkedBrowser, {
      value: "MENTION_DEFINITE",
      convId: "conv-1",
    });

    Assert.ok(shown, "img rendered after trigger");
  });

  it("removes the image on reset", async () => {
    Assert.ok(
      await triggerKitMention(tab.linkedBrowser, {
        value: "MENTION_DEFINITE",
        convId: "conv-1",
      }),
      "img rendered after trigger"
    );

    const shown = await resetKitMention(tab.linkedBrowser);

    Assert.ok(!shown, "img removed after reset");
  });

  it("ignores a payload that is not a definite mention", async () => {
    const shown = await triggerKitMention(tab.linkedBrowser, {
      value: "MENTION_AMBIGUOUS",
      convId: "conv-1",
    });

    Assert.ok(!shown, "Non-MENTION_DEFINITE payload does not render");
  });

  describe("once a shown mention hides", () => {
    beforeEach(async () => {
      Assert.ok(
        await triggerKitMention(tab.linkedBrowser, {
          value: "MENTION_DEFINITE",
          convId: "conv-1",
        }),
        "img rendered for conv-1"
      );
      Assert.ok(!(await hideKitMention(tab.linkedBrowser)), "img hidden");
    });

    it("does not render again for the same convId", async () => {
      const shown = await triggerKitMention(tab.linkedBrowser, {
        value: "MENTION_DEFINITE",
        convId: "conv-1",
      });

      Assert.ok(!shown, "Repeat trigger for same convId does not re-render");
    });

    it("renders for a new convId", async () => {
      const shown = await triggerKitMention(tab.linkedBrowser, {
        value: "MENTION_DEFINITE",
        convId: "conv-2",
      });

      Assert.ok(shown, "Trigger for a new convId renders");
    });
  });
});

/**
 * Triggers the test page's kit-mention.
 *
 * @param {MozBrowser} browser
 * @param {{value: string, convId: string}} payload
 * @returns {Promise<boolean>} Whether it then shows its image.
 */
function triggerKitMention(browser, payload) {
  return SpecialPowers.spawn(browser, [payload], async triggerPayload => {
    const kit = content.document.getElementById("kit");
    kit.trigger(triggerPayload);
    await kit.updateComplete;
    return !!kit.shadowRoot.querySelector("img");
  });
}

/**
 * Resets the test page's kit-mention.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<boolean>} Whether it then shows its image.
 */
function resetKitMention(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const kit = content.document.getElementById("kit");
    kit.reset();
    await kit.updateComplete;
    return !!kit.shadowRoot.querySelector("img");
  });
}

/**
 * Hides the test page's kit-mention as its hide timeout does, without
 * clearing the dedup key, so the next trigger exercises the per-convId dedup.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<boolean>} Whether it then shows its image.
 */
function hideKitMention(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const kit = content.document.getElementById("kit");
    kit.show = false;
    await kit.updateComplete;
    return !!kit.shadowRoot.querySelector("img");
  });
}
