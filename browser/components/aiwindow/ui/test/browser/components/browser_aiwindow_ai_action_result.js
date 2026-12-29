/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const RESULT_ID = "test-action-result";
const EXA_LINK = {
  l10nName: "exa-link",
  href: "https://support.mozilla.org/kb/smart-window-exa",
};

describe("ai-action-result", () => {
  let browser;

  beforeEach(async () => {
    const tab = await openComponentTestPage(
      "test_ai_action_result_page.html",
      "ai-action-result"
    );
    browser = tab.linkedBrowser;
  });

  describe("labels", () => {
    it("renders the label and summary", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Closed tabs",
        summary: "I closed any open tabs about NYC hotels.",
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow =
          content.document.getElementById("test-action-result").shadowRoot;
        Assert.equal(
          shadow.querySelector(".action-result-label").textContent.trim(),
          "Closed tabs",
          "Label text should match the label property"
        );
        Assert.equal(
          shadow.querySelector(".action-result-summary").textContent.trim(),
          "I closed any open tabs about NYC hotels.",
          "Summary text should match the summary property"
        );
      });
    });

    it("renders a row's label", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Closed 3 tabs",
        rows: [{ label: "Closed tabs", items: [] }],
        isExpanded: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow =
          content.document.getElementById("test-action-result").shadowRoot;
        Assert.equal(
          shadow
            .querySelector(".action-result-expanded-row-label")
            .textContent.trim(),
          "Closed tabs",
          "Expanded row label should display the row's label"
        );
      });
    });

    it("sets l10n attributes on the label, summary and row label", async () => {
      await setComponentProps(browser, RESULT_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 3 },
        summaryL10nId: "smart-window-closed-tabs-summary",
        summaryL10nArgs: { count: 3 },
        rows: [
          {
            labelL10nId: "smart-window-restored-row-label",
            labelL10nArgs: { count: 2 },
            items: [],
          },
        ],
        isExpanded: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow =
          content.document.getElementById("test-action-result").shadowRoot;
        const label = shadow.querySelector(".action-result-label");
        Assert.equal(
          label.getAttribute("data-l10n-id"),
          "smart-window-closed-tabs-label",
          "Label should have correct data-l10n-id"
        );
        Assert.equal(
          label.getAttribute("data-l10n-args"),
          '{"count":3}',
          "Label should have correct data-l10n-args"
        );
        const summary = shadow.querySelector(".action-result-summary");
        Assert.equal(
          summary.getAttribute("data-l10n-id"),
          "smart-window-closed-tabs-summary",
          "Summary should have correct data-l10n-id"
        );
        Assert.equal(
          summary.getAttribute("data-l10n-args"),
          '{"count":3}',
          "Summary should have correct data-l10n-args"
        );
        const rowLabel = shadow.querySelector(
          ".action-result-expanded-row-label"
        );
        Assert.equal(
          rowLabel.getAttribute("data-l10n-id"),
          "smart-window-restored-row-label",
          "Row label should have correct data-l10n-id"
        );
        Assert.equal(
          rowLabel.getAttribute("data-l10n-args"),
          '{"count":2}',
          "Row label should have correct data-l10n-args"
        );
      });
    });

    it("sets l10n attributes only on l10n strings when mixed with plain strings", async () => {
      await setComponentProps(browser, RESULT_ID, {
        labelL10nId: "smart-window-closed-tabs-label",
        labelL10nArgs: { count: 1 },
        summary: "This is a plain text summary",
        isExpanded: true,
        rows: [
          { label: "Plain text row", items: [] },
          {
            labelL10nId: "smart-window-restored-row-label",
            labelL10nArgs: { count: 1 },
            items: [],
          },
        ],
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow =
          content.document.getElementById("test-action-result").shadowRoot;
        Assert.ok(
          shadow
            .querySelector(".action-result-label")
            .hasAttribute("data-l10n-id"),
          "Label with L10n ID should have data-l10n-id attribute"
        );
        Assert.ok(
          !shadow
            .querySelector(".action-result-summary")
            .hasAttribute("data-l10n-id"),
          "Plain text summary should not have data-l10n-id attribute"
        );
        const rowLabels = shadow.querySelectorAll(
          ".action-result-expanded-row-label"
        );
        Assert.ok(
          !rowLabels[0].hasAttribute("data-l10n-id"),
          "Plain text row should not have data-l10n-id"
        );
        Assert.ok(
          rowLabels[1].hasAttribute("data-l10n-id"),
          "L10n row should have data-l10n-id"
        );
      });
    });
  });

  describe("row detail", () => {
    it("renders the detail line directly under the row label", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Searched the web",
        summary: "Looked something up.",
        rows: [
          {
            label: "Searched the web",
            detailL10nId: "action-log-query-detail",
            detailL10nArgs: { query: "best pizza in NYC" },
            items: [],
          },
        ],
        isExpanded: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow =
          content.document.getElementById("test-action-result").shadowRoot;
        const detail = shadow.querySelector(
          ".action-result-expanded-row-detail"
        );
        Assert.ok(detail, "Detail line renders when detailL10nId is set");
        Assert.equal(
          detail.getAttribute("data-l10n-id"),
          "action-log-query-detail",
          "Detail has the correct data-l10n-id"
        );
        Assert.equal(
          detail.getAttribute("data-l10n-args"),
          '{"query":"best pizza in NYC"}',
          "Detail has the correct data-l10n-args"
        );
        Assert.equal(
          shadow.querySelector(".action-result-expanded-row-label")
            .nextElementSibling,
          detail,
          "Detail is placed directly after the row label"
        );
      });
    });

    it("omits the detail line without a detailL10nId", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Closed tabs",
        summary: "I closed any open tabs.",
        rows: [{ label: "Closed tabs", items: [] }],
        isExpanded: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const shadow =
          content.document.getElementById("test-action-result").shadowRoot;
        Assert.ok(
          shadow.querySelector(".action-result-expanded-row-label"),
          "Row label still renders"
        );
        Assert.ok(
          !shadow.querySelector(".action-result-expanded-row-detail"),
          "No detail line renders without detailL10nId"
        );
      });
    });
  });

  describe("label links", () => {
    beforeEach(async () => {
      // Renders the Exa link in both places at once: the header label and an
      // expanded row.
      await setComponentProps(browser, RESULT_ID, {
        labelL10nId: "action-log-searching-web-with-exa",
        labelLink: EXA_LINK,
        isExpanded: true,
        rows: [
          {
            labelL10nId: "action-log-searched-web-with-exa",
            link: EXA_LINK,
            items: [],
          },
        ],
      });
    });

    it("renders the link in the header and the row", async () => {
      await SpecialPowers.spawn(browser, [EXA_LINK.href], async href => {
        const anchors = content.document
          .getElementById("test-action-result")
          .shadowRoot.querySelectorAll("a.action-result-label-link");
        Assert.deepEqual(
          Array.from(anchors, anchor => [
            anchor.getAttribute("data-l10n-name"),
            anchor.getAttribute("href"),
            anchor.getAttribute("target"),
          ]),
          [
            ["exa-link", href, "_blank"],
            ["exa-link", href, "_blank"],
          ],
          "Header and row each render a link that opens a new tab"
        );
      });
    });

    it("doesn't toggle the card when the header link is clicked", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-result");
        // The header anchor is inside the toggle button. Cancel the native
        // target=_blank navigation so the test doesn't open a real tab.
        content.document.addEventListener("click", e => e.preventDefault(), {
          capture: true,
          once: true,
        });

        el.shadowRoot.querySelector(".action-result-label a").click();

        Assert.ok(el.isExpanded, "Clicking the link does not toggle the card");
      });
    });
  });

  it("replaces a linked pending label once completed and expands", async () => {
    await setComponentProps(browser, RESULT_ID, {
      labelL10nId: "action-log-searching-web-with-exa",
      labelLink: EXA_LINK,
      isLoading: true,
      rows: [
        {
          labelL10nId: "action-log-searched-web-with-exa",
          link: EXA_LINK,
          items: [],
        },
      ],
    });

    const el = browser.contentDocument.getElementById("test-action-result");
    const shadow = el.shadowRoot;
    await waitForChange(
      shadow,
      () =>
        shadow.querySelector(".action-result-label")?.textContent.trim() ==
        "Searching the web with Exa",
      "Pending label is translated with its link"
    );

    el.isLoading = false;
    el.labelL10nId = "action-log-completed-steps";
    el.labelL10nArgs = { count: 1 };
    el.labelLink = null;

    await waitForChange(
      shadow,
      () =>
        shadow.querySelector(".action-result-label")?.textContent.trim() ==
        "Completed 1 step",
      "Completed label replaces the linked pending label"
    );

    shadow.querySelector(".action-result-header").click();
    await el.updateComplete;

    await waitForChange(
      shadow,
      () =>
        shadow
          .querySelector(".action-result-expanded-row-label")
          ?.textContent.trim() == "Searched the web with Exa",
      "Expanded row renders after the linked label completes"
    );
  });

  describe("toggle", () => {
    it("expands when the header is clicked", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Closed tabs",
        summary: "I closed any open tabs.",
        rows: [{ label: "Closed tabs", items: [] }],
        isExpanded: false,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-result");
        const shadow = el.shadowRoot;
        const header = shadow.querySelector(".action-result-header");
        Assert.ok(
          !shadow.querySelector(".action-result-expanded"),
          "Expanded section should not be present when collapsed"
        );
        header.getBoundingClientRect();

        header.click();
        await el.updateComplete;

        Assert.ok(
          shadow.querySelector(".action-result-expanded"),
          "Expanded section should appear after clicking header"
        );
        Assert.equal(
          el.isExpanded,
          true,
          "isExpanded should be true after toggle"
        );
      });
    });

    it("collapses when the header is clicked again", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Closed tabs",
        summary: "I closed any open tabs.",
        rows: [{ label: "Closed tabs", items: [] }],
        isExpanded: false,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-result");
        const shadow = el.shadowRoot;
        const header = shadow.querySelector(".action-result-header");
        header.getBoundingClientRect();
        header.click();
        await el.updateComplete;
        header.getBoundingClientRect();

        header.click();
        await el.updateComplete;

        Assert.ok(
          !shadow.querySelector(".action-result-expanded"),
          "Expanded section should be removed after second click"
        );
        Assert.equal(
          el.isExpanded,
          false,
          "isExpanded should be false after second toggle"
        );
      });
    });

    it("fires action-result-toggle with the new isExpanded value", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Closed tabs",
        rows: [{ label: "Closed tabs", items: [] }],
        isExpanded: false,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-result");
        const header = el.shadowRoot.querySelector(".action-result-header");
        const events = [];
        el.addEventListener("action-result-toggle", e =>
          events.push(e.detail?.isExpanded)
        );

        header.getBoundingClientRect();
        header.click();
        await el.updateComplete;
        header.getBoundingClientRect();
        header.click();
        await el.updateComplete;

        Assert.deepEqual(
          events,
          [true, false],
          "action-result-toggle should fire on each click with the new isExpanded value"
        );
      });
    });

    it("renders a label that doesn't expand when there are no rows", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Started research report",
        rows: [],
        isExpanded: false,
      });

      // The click below lands on plain text on purpose.
      AccessibilityUtils.setEnv({ mustHaveAccessibleRule: false });
      onTestFinished(() => AccessibilityUtils.resetEnv());
      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-result");
        const shadow = el.shadowRoot;
        const header = shadow.querySelector(".action-result-header");
        Assert.equal(
          header.localName,
          "div",
          "The header is plain text, not a button"
        );
        Assert.ok(
          !header.hasAttribute("aria-expanded"),
          "The header doesn't claim to expand"
        );
        Assert.equal(
          content.getComputedStyle(header, "::after").content,
          "none",
          "The header has no chevron"
        );

        header.click();
        await el.updateComplete;
        Assert.ok(!el.isExpanded, "Clicking the header doesn't expand it");
      });
    });

    it("passes expanded rows' items to the website-chip-container", async () => {
      const items = [
        { url: "https://nychotels.com", label: "NYC Hotels", iconSrc: "" },
        { url: "https://booking.com", label: "Booking NYC", iconSrc: "" },
      ];

      await setComponentProps(browser, RESULT_ID, {
        label: "Closed tabs",
        summary: "I closed any open tabs about NYC hotels.",
        rows: [{ label: "Closed tabs", items }],
        isExpanded: true,
      });

      await SpecialPowers.spawn(browser, [items], async expectedItems => {
        const container = content.document
          .getElementById("test-action-result")
          .shadowRoot.querySelector("website-chip-container");
        Assert.ok(
          container,
          "website-chip-container should be present when expanded"
        );
        Assert.deepEqual(
          container.websites,
          expectedItems,
          "website-chip-container should receive the items array"
        );
      });
    });
  });

  describe("loading", () => {
    it("shows the shimmering pending label and the chevron while loading", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Searching tabs",
        isLoading: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-result");
        const shadow = el.shadowRoot;
        Assert.ok(
          el.hasAttribute("is-loading"),
          "is-loading is reflected while loading"
        );
        Assert.ok(
          el.hasAttribute("shimmering"),
          "shimmering treatment is applied while loading"
        );
        Assert.equal(
          shadow.querySelector(".action-result-label").textContent.trim(),
          "Searching tabs",
          "The pending label is shown while loading"
        );
        // The expand chevron stays visible while loading so the card can be
        // expanded mid-flight to reveal the in-progress steps.
        Assert.notEqual(
          content.getComputedStyle(
            shadow.querySelector(".action-result-header"),
            "::after"
          ).display,
          "none",
          "The expand chevron is shown while loading"
        );
      });
    });

    it("swaps to the completed label once loading ends", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Searching tabs",
        isLoading: true,
      });

      await setComponentProps(browser, RESULT_ID, {
        label: "Completed 2 steps",
        isLoading: false,
      });

      const el = browser.contentDocument.getElementById("test-action-result");
      const shadow = el.shadowRoot;
      await waitForAttribute(
        el,
        "shimmering",
        () => !el.hasAttribute("shimmering"),
        "shimmering clears once the action completes"
      );
      Assert.ok(
        !el.hasAttribute("is-loading"),
        "is-loading is removed once completed"
      );
      Assert.equal(
        shadow.querySelector(".action-result-label").textContent.trim(),
        "Completed 2 steps",
        "The label swaps to the completed text"
      );
      // The chevron returns once the card is interactive again.
      Assert.notEqual(
        browser.contentWindow.getComputedStyle(
          shadow.querySelector(".action-result-header"),
          "::after"
        ).display,
        "none",
        "The expand chevron is shown again once completed"
      );
    });

    it("expands while still loading", async () => {
      await setComponentProps(browser, RESULT_ID, {
        label: "Searching the web with Exa",
        rows: [{ label: "Searching the web with Exa", items: [] }],
        isLoading: true,
      });

      await SpecialPowers.spawn(browser, [], async () => {
        const el = content.document.getElementById("test-action-result");
        const shadow = el.shadowRoot;
        const header = shadow.querySelector(".action-result-header");
        Assert.ok(
          el.hasAttribute("shimmering"),
          "Card is shimmering while loading"
        );
        Assert.ok(
          !shadow.querySelector(".action-result-expanded"),
          "Not expanded initially"
        );
        header.getBoundingClientRect();

        header.click();
        await el.updateComplete;

        Assert.ok(
          shadow.querySelector(".action-result-expanded"),
          "The card can be expanded while still loading"
        );
      });
    });
  });
});
