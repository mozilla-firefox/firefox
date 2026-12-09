/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("ai-website-select", () => {
  let tab;
  let browser;

  beforeEach(async () => {
    tab = await openComponentTestPage(
      "test_website_select_page.html",
      "ai-website-select"
    );
    browser = tab.linkedBrowser;
  });

  afterEach(async () => {
    if (tab) {
      await BrowserTestUtils.removeTab(tab);
    }
    tab = null;
  });

  it("renders its checked state and label from attributes", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const uncheckedSelect = content.document.getElementById(
        "test-select-unchecked"
      );
      const checkedSelect = content.document.getElementById(
        "test-select-checked"
      );
      Assert.ok(uncheckedSelect, "Unchecked select component exists");
      Assert.ok(checkedSelect, "Checked select component exists");
      Assert.equal(
        uncheckedSelect.checked,
        false,
        "Unchecked select is initially unchecked"
      );
      Assert.equal(
        checkedSelect.checked,
        true,
        "Checked select is initially checked"
      );
      Assert.equal(
        uncheckedSelect.label,
        "Mozilla Developer Network",
        "Unchecked select has correct label"
      );
      Assert.equal(
        checkedSelect.label,
        "Firefox Browser",
        "Checked select has correct label"
      );
    });
  });

  it("uses the default favicon without an icon", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const checkbox = content.document
        .getElementById("test-select-no-icon")
        .shadowRoot.querySelector("moz-checkbox");
      Assert.ok(checkbox, "Checkbox exists for no-icon select");
      Assert.equal(
        checkbox.iconSrc,
        "chrome://global/skin/icons/defaultFavicon.svg",
        "Default favicon is used when no icon provided"
      );
    });
  });

  describe("clicking the checkbox", () => {
    it("checks it and fires ai-website-select:change", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const select = content.document.getElementById("test-select-unchecked");
        const checkbox = select.shadowRoot.querySelector("moz-checkbox");
        Assert.ok(checkbox, "Checkbox element exists in shadow DOM");
        Assert.equal(
          checkbox.checked,
          false,
          "Checkbox is initially unchecked"
        );
        const eventPromise = ContentTaskUtils.waitForEvent(
          select,
          "ai-website-select:change",
          false,
          null,
          true
        );

        checkbox.click();
        const event = await eventPromise;

        Assert.equal(
          select.checked,
          true,
          "Select component is checked after click"
        );
        Assert.equal(
          event.detail.checked,
          true,
          "Event detail contains correct checked state"
        );
        Assert.equal(
          event.detail.linkedPanel,
          "test-select-unchecked",
          "Event detail contains correct tab ID"
        );
      });
    });

    it("sends every property in the change event", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const select = content.document.getElementById("test-select-unchecked");
        select.linkedPanel = "test-id";
        select.label = "Test Label";
        select.url = "https://test.example.com";
        select.iconSrc = "chrome://branding/content/icon16.png";
        const eventPromise = ContentTaskUtils.waitForEvent(
          select,
          "ai-website-select:change",
          false,
          null,
          true
        );

        select.shadowRoot.querySelector("moz-checkbox").click();
        const event = await eventPromise;

        Assert.equal(
          event.detail.linkedPanel,
          "test-id",
          "Event has correct linkedPanel"
        );
        Assert.equal(
          event.detail.label,
          "Test Label",
          "Event has correct label"
        );
        Assert.equal(
          event.detail.url,
          "https://test.example.com",
          "Event has correct url"
        );
        Assert.equal(
          event.detail.iconSrc,
          "chrome://branding/content/icon16.png",
          "Event has correct iconSrc"
        );
        Assert.equal(
          event.detail.checked,
          true,
          "Event has correct checked state"
        );
      });
    });
  });

  describe("setChecked", () => {
    it("checks it and fires ai-website-select:change synchronously", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const select = content.document.getElementById("test-select-unchecked");
        let capturedEvent = null;
        select.addEventListener(
          "ai-website-select:change",
          e => (capturedEvent = e),
          { once: true }
        );

        select.setChecked(true);

        Assert.ok(capturedEvent, "Event was fired synchronously");
        Assert.equal(select.checked, true, "setChecked updates state to true");
        Assert.equal(
          capturedEvent.detail.checked,
          true,
          "setChecked fires event with correct state"
        );
      });
    });

    it("doesn't fire for the value it already has", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const select = content.document.getElementById("test-select-unchecked");
        select.setChecked(true);
        await select.updateComplete;
        let eventFired = false;
        select.addEventListener(
          "ai-website-select:change",
          () => {
            eventFired = true;
          },
          { once: true }
        );

        select.setChecked(true);
        await select.updateComplete;

        Assert.equal(select.checked, true, "setChecked maintains true state");
        Assert.ok(!eventFired, "setChecked with same value doesn't fire event");
        Assert.equal(
          select.label,
          "Mozilla Developer Network",
          "Label property is accessible"
        );
        Assert.ok(select.iconSrc, "IconSrc property is accessible");
        Assert.ok(select.url, "URL property is accessible");
      });
    });
  });
});
