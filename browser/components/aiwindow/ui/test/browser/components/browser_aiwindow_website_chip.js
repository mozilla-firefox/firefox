/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("smartwindow-chip", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openComponentTestPage(
      "test_website_chip_page.html",
      "smartwindow-chip"
    );
    browser = tab.linkedBrowser;
  });

  afterEach(async () => {
    if (tab) {
      await BrowserTestUtils.removeTab(tab);
    }
    tab = null;
  });

  describe("in-line", () => {
    it("renders a placeholder label when empty", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const chip = content.document.getElementById("test-inline-chip");
        Assert.ok(chip, "Chip element should exist in the test page");
        Assert.equal(chip.type, "in-line", "Chip type should be in-line");
        Assert.equal(chip.label, "", "Chip label should be empty initially");
        Assert.ok(
          chip.shadowRoot.querySelector(".chip-label"),
          "Placeholder label should exist"
        );
      });
    });

    it("renders an icon without @ or remove button once labelled", async () => {
      await setComponentProps(browser, "test-inline-chip", {
        label: "Mozilla Firefox",
        iconSrc: "chrome://branding/content/icon16.png",
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow =
          content.document.getElementById("test-inline-chip").shadowRoot;
        Assert.ok(
          shadow.querySelector(".chip-icon"),
          "Icon should be rendered when iconSrc is set"
        );
        Assert.ok(
          !shadow.querySelector(".chip-at"),
          "@ symbol should not be rendered when label is set"
        );
        Assert.ok(
          !shadow.querySelector(".chip-remove"),
          "In-line chip should not have remove button"
        );
      });
    });

    it("fires a bubbling smartwindow-chip:click with its label", async () => {
      await setComponentProps(browser, "test-inline-chip", {
        label: "Test Site",
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const chip = content.document.getElementById("test-inline-chip");
        let clickEvent = null;
        chip.addEventListener("smartwindow-chip:click", e => (clickEvent = e), {
          once: true,
        });

        chip.shadowRoot.querySelector(".chip").click();

        Assert.ok(clickEvent, "Click event should fire");
        Assert.equal(
          clickEvent.detail.label,
          "Test Site",
          "Event detail should include label"
        );
        Assert.equal(clickEvent.bubbles, true, "Event should bubble");
      });
    });
  });

  describe("context", () => {
    it("fires a bubbling smartwindow-chip:remove from its remove button", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const chip = content.document.getElementById("test-context-chip");
        const shadow = chip.shadowRoot;
        const removeButton = shadow.querySelector(".chip-remove");
        Assert.equal(chip.type, "context", "Chip type should be context");
        Assert.equal(
          chip.label,
          "Example Site",
          "Label should be set from attribute"
        );
        Assert.ok(removeButton, "Context chip should have remove button");
        Assert.ok(
          shadow.querySelector(".chip-remove-icon"),
          "Remove button should have icon"
        );
        let removeEvent = null;
        chip.addEventListener(
          "smartwindow-chip:remove",
          e => (removeEvent = e),
          { once: true }
        );

        removeButton.click();

        Assert.ok(removeEvent, "Remove event should fire");
        Assert.equal(
          removeEvent.detail.label,
          "Example Site",
          "Event detail should include label"
        );
        Assert.equal(removeEvent.bubbles, true, "Event should bubble");
      });
    });

    it("renders as a link when it has an href", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const chip = content.document.getElementById("test-context-chip-link");
        Assert.equal(
          chip.href,
          "https://mozilla.org",
          "Chip href should be set"
        );

        const link = chip.shadowRoot.querySelector("a.chip");
        Assert.ok(link, "Context chip with href should render as link");
        Assert.equal(
          link.getAttribute("href"),
          "https://mozilla.org",
          "Link should expose href for native browser features (copy link, middle-click)"
        );
      });
    });
  });

  describe("tab group", () => {
    it("renders a tab group icon in the group color", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const chip = content.document.getElementById("test-group-chip");
        await chip.updateComplete;
        const shadow = chip.shadowRoot;
        const icon = shadow.querySelector("tab-group-icon");
        const probe = content.document.createElement("div");
        probe.style.backgroundColor = "var(--tab-group-blue)";
        content.document.body.appendChild(probe);
        const expected = content.getComputedStyle(probe).backgroundColor;
        probe.remove();

        Assert.ok(icon, "A tab group chip renders a tab group icon");
        Assert.equal(
          icon.shadowRoot.textContent.trim(),
          "T",
          "The icon shows the group label's initial"
        );
        const iconStyle = content.getComputedStyle(icon);
        Assert.equal(
          iconStyle.backgroundColor,
          expected,
          "The icon paints the group color"
        );
        Assert.notEqual(
          iconStyle.backgroundColor,
          "rgba(0, 0, 0, 0)",
          "The group color resolves rather than falling back to transparent"
        );
        Assert.ok(
          !shadow.querySelector(".chip-icon"),
          "A tab group chip has no favicon"
        );
        Assert.equal(
          shadow.querySelector(".chip-label").textContent.trim(),
          "Trip planning",
          "The chip shows the group label"
        );
        Assert.ok(
          !shadow.querySelector("a.chip"),
          "A tab group chip is not a link, since it has no URL"
        );
      });
    });

    it("draws like a gray group once the group has no color", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        // A group that has been closed no longer reports a color, but the chip
        // still stands for a group rather than for a page.
        const chip = content.document.getElementById("test-group-chip");

        chip.tabGroupColor = "";
        await chip.updateComplete;

        const shadow = chip.shadowRoot;
        const icon = shadow.querySelector("tab-group-icon");
        Assert.ok(icon, "The chip still renders a tab group icon");
        await icon.updateComplete;
        Assert.ok(
          !shadow.querySelector(".chip-icon"),
          "And still has no favicon"
        );
        const probe = content.document.createElement("div");
        probe.style.backgroundColor = "var(--tab-group-gray)";
        content.document.body.appendChild(probe);
        const expected = content.getComputedStyle(probe).backgroundColor;
        probe.remove();
        Assert.equal(
          content.getComputedStyle(icon).backgroundColor,
          expected,
          "The icon draws like a gray group rather than falling back to transparent"
        );
      });
    });
  });
});
