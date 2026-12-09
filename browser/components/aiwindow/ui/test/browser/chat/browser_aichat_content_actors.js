/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("AIChatContent actor", () => {
  const tabs = useTabs();

  describe("when Smart Window is enabled", () => {
    it("is registered on about:aichatcontent", async () => {
      const tab = await tabs.open("about:aichatcontent");

      const actor =
        tab.linkedBrowser.browsingContext.currentWindowGlobal.getActor(
          "AIChatContent"
        );
      Assert.ok(actor, "AIChatContent actor should be registered");
    });
  });

  describe("when Smart Window is disabled", () => {
    usePrefs([["browser.smartwindow.enabled", false]]);

    it("is not available on about:aichatcontent", async () => {
      const tab = await tabs.open("about:aichatcontent");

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
