/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AIChatContent actor", () => {
  let tab;

  afterEach(() => {
    if (tab) {
      BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
      tab = null;
    }
  });

  describe("when Smart Window is enabled", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.enabled", true]],
      });
    });

    afterEach(async () => {
      await SpecialPowers.popPrefEnv();
    });

    it("is registered on about:aichatcontent", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(
        gBrowser,
        "about:aichatcontent"
      );

      const actor =
        tab.linkedBrowser.browsingContext.currentWindowGlobal.getActor(
          "AIChatContent"
        );
      Assert.ok(actor, "AIChatContent actor should be registered");
    });
  });

  describe("when Smart Window is disabled", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        set: [["browser.smartwindow.enabled", false]],
      });
    });

    afterEach(async () => {
      await SpecialPowers.popPrefEnv();
    });

    it("is not available on about:aichatcontent", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(
        gBrowser,
        "about:aichatcontent"
      );

      Assert.throws(
        () =>
          tab.linkedBrowser.browsingContext.currentWindowGlobal.getActor(
            "AIChatContent"
          ),
        /NotFoundError/,
        "AIChatContent actor should not be available when disabled"
      );
    });
  });
});
