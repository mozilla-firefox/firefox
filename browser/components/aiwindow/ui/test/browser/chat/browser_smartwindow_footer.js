/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Tests for <smartwindow-footer> component.
 */

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smart Window full page footer", () => {
  let sb;
  let aiWindow;
  let footer;
  let openTab;

  beforeEach(async () => {
    sb = sinon.createSandbox();
    openTab = sb.stub(win.FirefoxViewHandler, "openTab");
    aiWindow = await openOnlyAIWindowTab(win);
    footer = await TestUtils.waitForCondition(
      () => aiWindow.shadowRoot?.querySelector("smartwindow-footer"),
      "Wait for smartwindow-footer element"
    );
    await TestUtils.waitForCondition(
      () => footer.shadowRoot,
      "Footer should have shadowRoot"
    );
  });

  afterEach(() => {
    sb?.restore();
    sb = null;
  });

  describe("handleActionClick", () => {
    it("opens Firefox View history for history", () => {
      footer.handleActionClick("history");

      Assert.deepEqual(
        openTab.args,
        [["history"]],
        "openTab called once with history"
      );
    });

    it("opens Firefox View chats for chats", () => {
      footer.handleActionClick("chats");

      Assert.deepEqual(
        openTab.args,
        [["chats"]],
        "openTab called once with chats"
      );
    });

    it("warns and opens nothing for an unknown action", () => {
      const warn = sb.stub(aiWindow.documentGlobal.console, "warn");

      footer.handleActionClick("invalid-action");

      Assert.ok(openTab.notCalled, "no openTab for invalid action");
      Assert.deepEqual(
        warn.args,
        [["Action not allowed"]],
        "warn called once for invalid action"
      );
    });

    it("warns and opens nothing for a forbidden action", () => {
      const warn = sb.stub(aiWindow.documentGlobal.console, "warn");

      footer.handleActionClick("forbidden");

      Assert.ok(openTab.notCalled, "no openTab for forbidden");
      Assert.deepEqual(
        warn.args,
        [["Action not allowed"]],
        "warn called once for forbidden"
      );
    });

    it("warns and opens nothing for an empty string", () => {
      const warn = sb.stub(aiWindow.documentGlobal.console, "warn");

      footer.handleActionClick("");

      Assert.ok(openTab.notCalled, "no openTab for empty string");
      Assert.deepEqual(
        warn.args,
        [["Action not allowed"]],
        "warn called once for empty string"
      );
    });

    it("warns and opens nothing for null", () => {
      const warn = sb.stub(aiWindow.documentGlobal.console, "warn");

      footer.handleActionClick(null);

      Assert.ok(openTab.notCalled, "no openTab for null");
      Assert.deepEqual(
        warn.args,
        [["Action not allowed"]],
        "warn called once for null"
      );
    });
  });

  describe("buttons", () => {
    let historyButton;
    let chatsButton;

    beforeEach(async () => {
      await TestUtils.waitForCondition(
        () => footer.shadowRoot.querySelectorAll("moz-button").length === 2,
        "Footer should render two moz-button elements"
      );
      historyButton = footer.shadowRoot.querySelector(
        'moz-button[data-l10n-id="smartwindow-footer-history"]'
      );
      chatsButton = footer.shadowRoot.querySelector(
        'moz-button[data-l10n-id="smartwindow-footer-chats"]'
      );
    });

    it("renders a history and a chats button", () => {
      Assert.equal(
        footer.shadowRoot.querySelectorAll("moz-button").length,
        2,
        "Should have exactly 2 buttons"
      );
      Assert.ok(historyButton, "Should find history button");
      Assert.ok(chatsButton, "Should find chats button");
    });

    it("opens history when the history button is clicked", async () => {
      historyButton.click();

      await TestUtils.waitForCondition(
        () => openTab.calledOnce,
        "openTab should be called after clicking history"
      );
      Assert.equal(
        openTab.firstCall.args[0],
        "history",
        "history click opens history"
      );
    });

    it("opens chats when the chats button is clicked", async () => {
      chatsButton.click();

      await TestUtils.waitForCondition(
        () => openTab.calledOnce,
        "openTab should be called after clicking chats"
      );
      Assert.equal(
        openTab.firstCall.args[0],
        "chats",
        "chats click opens chats"
      );
    });
  });

  describe("visibility", () => {
    it("is removed when showFooter is false", async () => {
      aiWindow.showFooter = false;

      await TestUtils.waitForCondition(
        () => !aiWindow.shadowRoot?.querySelector("smartwindow-footer"),
        "Footer should be removed when showFooter is false"
      );
    });

    describe("once hidden", () => {
      beforeEach(async () => {
        aiWindow.showFooter = false;
        await TestUtils.waitForCondition(
          () => !aiWindow.shadowRoot?.querySelector("smartwindow-footer"),
          "Footer should be removed when showFooter is false"
        );
      });

      it("comes back when showFooter is true", async () => {
        aiWindow.showFooter = true;

        await TestUtils.waitForCondition(
          () => aiWindow.shadowRoot?.querySelector("smartwindow-footer"),
          "Footer should reappear when showFooter is true"
        );
      });
    });
  });

  describe("with a promo", () => {
    beforeEach(async () => {
      aiWindow.promoMessage = {
        heading: "Test",
        message: "Test body",
        primaryActionText: "Go",
        secondaryActionText: "Not now",
      };
      await aiWindow.updateComplete;
    });

    it("renders the promo before the resume section, beside the footer", () => {
      const promo = aiWindow.shadowRoot.querySelector("smartwindow-promo");
      const resumeSection = aiWindow.shadowRoot.querySelector(
        "smartwindow-resume-section"
      );

      Assert.ok(promo, "Promo should render");
      Assert.ok(
        aiWindow.shadowRoot.querySelector("smartwindow-footer"),
        "Footer should still render alongside the promo"
      );
      Assert.ok(resumeSection, "Resume section should be present");
      const children = [...aiWindow.shadowRoot.children];
      Assert.less(
        children.indexOf(promo),
        children.indexOf(resumeSection),
        "Promo should appear before the resume section"
      );
    });

    it("keeps the promo when showFooter is false", async () => {
      aiWindow.showFooter = false;
      await aiWindow.updateComplete;

      Assert.ok(
        !aiWindow.shadowRoot.querySelector("smartwindow-footer"),
        "Footer should be removed when showFooter is false"
      );
      Assert.ok(
        aiWindow.shadowRoot.querySelector("smartwindow-promo"),
        "Promo should remain when showFooter is false"
      );
    });

    it("does not render the promo in sidebar mode", async () => {
      aiWindow.mode = "sidebar";
      await aiWindow.updateComplete;

      Assert.ok(
        !aiWindow.shadowRoot.querySelector("smartwindow-promo"),
        "Promo should not render in sidebar mode"
      );
    });
  });
});
