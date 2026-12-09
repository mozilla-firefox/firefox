/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TEST_PAGE =
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/smartbar/test_memories_icon_button_page.html";

describe("memories-icon-button", () => {
  let tab;

  beforeEach(async () => {
    tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TEST_PAGE);
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      await content.customElements.whenDefined("memories-icon-button");
    });
  });

  afterEach(() => {
    if (tab) {
      BrowserTestUtils.removeTab(tab);
      tab = null;
    }
  });

  it("unpresses and fires a change event when clicked", async () => {
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      const btn = content.document.getElementById("test-memories-icon-button");
      Assert.ok(btn, "Button element should exist in the test page");
      Assert.equal(btn.pressed, true, "Default `pressed` state should be true");
      Assert.ok(
        btn.hasAttribute("pressed"),
        "pressed attribute should reflect initial markup"
      );
      let changeEvent = null;
      btn.addEventListener(
        "aiwindow-memories-toggle:on-change",
        e => (changeEvent = e),
        { once: true }
      );

      btn.shadowRoot.querySelector("moz-button").click();
      await btn.updateComplete;

      Assert.ok(changeEvent, "Change event should fire");
      Assert.equal(
        typeof changeEvent.detail.pressed,
        "boolean",
        "`change` event detail.pressed should be a boolean"
      );
      Assert.equal(
        btn.pressed,
        false,
        "Pressed should toggle to false after click"
      );
      Assert.equal(
        btn.getAttribute("pressed"),
        null,
        "Attribute `pressed` should be removed when false"
      );
    });
  });

  it("shows the memories-off icon once unpressed", async () => {
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      const btn = content.document.getElementById("test-memories-icon-button");
      const mozBtn = btn.shadowRoot.querySelector("moz-button");
      Assert.equal(btn.pressed, true, "Should start as pressed");
      Assert.ok(
        mozBtn.getAttribute("iconsrc").includes("memories-on.svg"),
        "Should show memories-on icon when pressed"
      );

      mozBtn.click();
      await btn.updateComplete;

      Assert.equal(btn.pressed, false, "Should be unpressed after click");
      Assert.ok(
        mozBtn.getAttribute("iconsrc").includes("memories-off.svg"),
        "Should show memories-off icon when unpressed"
      );
    });
  });

  it("shows the memories-on icon again when pressed a second time", async () => {
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      const btn = content.document.getElementById("test-memories-icon-button");
      const mozBtn = btn.shadowRoot.querySelector("moz-button");
      mozBtn.click();
      await btn.updateComplete;
      Assert.equal(btn.pressed, false, "Should be unpressed after click");

      mozBtn.click();
      await btn.updateComplete;

      Assert.equal(
        btn.pressed,
        true,
        "Should be pressed again after second click"
      );
      Assert.ok(
        mozBtn.getAttribute("iconsrc").includes("memories-on.svg"),
        "Should show memories-on icon when pressed again"
      );
    });
  });
});
