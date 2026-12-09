/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart Window beta badge", () => {
  describe("in a Classic Window's menus", () => {
    let closePanel;

    afterEach(async () => {
      await closePanel?.();
      closePanel = null;
    });

    it("is visible in the window switcher", async () => {
      const button = document.getElementById("ai-window-toggle");
      const view = PanelMultiView.getViewNode(
        document,
        "ai-window-toggle-view"
      );
      const viewShownPromise = BrowserTestUtils.waitForEvent(view, "ViewShown");

      EventUtils.synthesizeMouseAtCenter(button, {}, window);
      await viewShownPromise;
      closePanel = () => {
        const panel = view.closest("panel");
        const panelHidden = BrowserTestUtils.waitForEvent(panel, "popuphidden");
        panel.hidePopup();
        return panelHidden;
      };

      const badge = view.querySelector("#ai-window-switch-ai moz-badge");
      await waitForBadgeLabel(badge);
      Assert.ok(
        BrowserTestUtils.isVisible(badge),
        "Beta badge should be visible in the window switcher"
      );
    });

    it("is visible in the app menu", async () => {
      const appMenuShownPromise = BrowserTestUtils.waitForEvent(
        PanelUI.panel,
        "ViewShown"
      );

      PanelUI.show();
      await appMenuShownPromise;
      closePanel = () => PanelUI.hide();

      const badge = document.querySelector(
        "#appMenu-new-ai-window-button moz-badge"
      );
      await waitForBadgeLabel(badge);
      Assert.ok(
        BrowserTestUtils.isVisible(badge),
        "Beta badge should be visible in the app menu"
      );
    });
  });

  describe("on the full page", () => {
    let win;

    beforeEach(async () => {
      // Opened here rather than in add_setup, which would take focus from the
      // window whose menus the tests above open.
      win ??= await openSharedAIWindow();
      await openOnlyAIWindowTab(win);
    });

    it("is visible in the heading", async () => {
      await SpecialPowers.spawn(win.gBrowser.selectedBrowser, [], async () => {
        const aiWindow = content.document.querySelector("ai-window");
        const heading = await ContentTaskUtils.waitForCondition(
          () => aiWindow.shadowRoot?.querySelector("smartwindow-heading"),
          "Wait for fullpage heading"
        );
        const badge = heading.shadowRoot.querySelector("moz-badge");

        await ContentTaskUtils.waitForCondition(
          () =>
            badge.shadowRoot?.querySelector(".moz-badge-label")?.textContent,
          "Badge label should render"
        );

        Assert.ok(
          badge.checkVisibility(),
          "Beta badge should be visible in the fullpage heading"
        );
      });
    });

    it("hides with the heading while a chat is active", async () => {
      await SpecialPowers.spawn(win.gBrowser.selectedBrowser, [], async () => {
        const aiWindow = content.document.querySelector("ai-window");
        const heading = await ContentTaskUtils.waitForCondition(
          () => aiWindow.shadowRoot?.querySelector("smartwindow-heading"),
          "Wait for fullpage heading"
        );
        await ContentTaskUtils.waitForCondition(
          () => heading.checkVisibility(),
          "Wait for the heading to show"
        );

        aiWindow.classList.add("chat-active");

        await ContentTaskUtils.waitForCondition(
          () => !heading.checkVisibility(),
          "Heading with badge should be hidden when chat is active"
        );

        aiWindow.classList.remove("chat-active");

        await ContentTaskUtils.waitForCondition(
          () => heading.checkVisibility(),
          "Heading with badge should reappear when chat-active is removed"
        );
      });
    });
  });
});

/**
 * Waits for a moz-badge to render its label.
 *
 * @param {Element} badge
 */
async function waitForBadgeLabel(badge) {
  await BrowserTestUtils.waitForMutationCondition(
    badge.shadowRoot,
    { childList: true, subtree: true, characterData: true },
    () => badge.shadowRoot.querySelector(".moz-badge-label")?.textContent
  );
}
