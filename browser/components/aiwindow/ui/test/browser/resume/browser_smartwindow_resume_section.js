/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const SECTION_MODULE_URL =
  "chrome://browser/content/aiwindow/components/smartwindow-resume-section.mjs";
const COLLAPSED_CARD_COUNT = 2;

// Reuse one document for isolated component tests.
let gSharedDoc;

add_setup(async function () {
  const win = await openSharedAIWindow();
  gSharedDoc = win.gBrowser.selectedBrowser.contentDocument;
});

describe("smartwindow-resume-section", () => {
  afterEach(() => {
    for (const section of gSharedDoc.body.querySelectorAll(
      ":scope > smartwindow-resume-section"
    )) {
      section.remove();
    }
  });

  it("renders nothing without cards or an empty reason", async () => {
    const el = await createResumeSection(gSharedDoc, []);

    Assert.equal(
      el.shadowRoot.querySelector(".resume-section-grid"),
      null,
      "Nothing should render when there are no cards"
    );
    Assert.equal(
      el.shadowRoot.querySelector(".resume-section-empty"),
      null,
      "No empty state should render without an emptyReason"
    );
  });

  describe("when there are no cards to show", () => {
    it("shows the no-suggestions empty state", async () => {
      await assertEmptyState(
        "no-suggestions",
        "aiwindow-resume-section-empty-no-suggestions-heading",
        "aiwindow-resume-section-empty-no-suggestions-description"
      );
    });

    it("shows the all-dismissed empty state", async () => {
      await assertEmptyState(
        "all-dismissed",
        "aiwindow-resume-section-empty-all-dismissed-heading",
        "aiwindow-resume-section-empty-all-dismissed-description"
      );
    });

    it("fires a hide event with the empty reason from the hide button", async () => {
      const el = await createResumeSection(gSharedDoc, [], {
        emptyReason: "all-dismissed",
      });

      const hidePromise = BrowserTestUtils.waitForEvent(
        el,
        "smartwindow-resume-section:hide"
      );
      el.shadowRoot.querySelector(".resume-section-empty-hide").click();
      const { detail } = await hidePromise;

      Assert.equal(
        detail.reason,
        "all-dismissed",
        "The hide event should carry the emptyReason that triggered it"
      );
    });
  });

  it("shows skeleton cards while loading, then the real cards", async () => {
    const el = await createResumeSection(gSharedDoc, [], { loading: true });
    const shadow = el.shadowRoot;

    Assert.ok(
      shadow.querySelector(".resume-section-title"),
      "The heading should still render while loading"
    );
    Assert.equal(
      shadow.querySelector(".resume-section-toggle"),
      null,
      "No show more/less toggle while the real count is unknown"
    );
    Assert.equal(
      shadow.querySelectorAll(".resume-card-skeleton").length,
      COLLAPSED_CARD_COUNT,
      "Should show COLLAPSED_CARD_COUNT skeleton cards while loading"
    );

    el.cards = makeCards(1);
    el.loading = false;
    await el.updateComplete;

    Assert.equal(
      shadow.querySelector(".resume-card-skeleton"),
      null,
      "Skeleton cards should be gone once loading finishes"
    );
    Assert.equal(
      shadow.querySelectorAll("smartwindow-resume-card").length,
      1,
      "Real cards should render once loading finishes"
    );
  });

  it("has no toggle when every card fits collapsed", async () => {
    const el = await createResumeSection(
      gSharedDoc,
      makeCards(COLLAPSED_CARD_COUNT)
    );
    const shadow = el.shadowRoot;

    Assert.equal(
      shadow.querySelectorAll("smartwindow-resume-card").length,
      COLLAPSED_CARD_COUNT,
      "All cards should render when the total is at the collapsed count"
    );
    Assert.equal(
      shadow.querySelector(".resume-section-toggle"),
      null,
      "No show more/less toggle when there's nothing extra to reveal"
    );
  });

  it("collapses extra cards and expands them with the toggle", async () => {
    const cards = makeCards(4);
    const el = await createResumeSection(gSharedDoc, cards);
    const shadow = el.shadowRoot;

    Assert.equal(
      shadow.querySelectorAll("smartwindow-resume-card").length,
      COLLAPSED_CARD_COUNT,
      "Should collapse to COLLAPSED_CARD_COUNT cards by default"
    );
    Assert.equal(
      getToggleCount(shadow),
      cards.length,
      "Toggle should report the total card count, not the hidden remainder"
    );

    shadow.querySelector(".resume-section-toggle").click();
    await el.updateComplete;

    Assert.equal(
      shadow.querySelectorAll("smartwindow-resume-card").length,
      cards.length,
      "Clicking the toggle should reveal every card"
    );
    Assert.equal(
      getToggleCount(shadow),
      cards.length,
      "Toggle should still report the total card count once expanded"
    );

    shadow.querySelector(".resume-section-toggle").click();
    await el.updateComplete;

    Assert.equal(
      shadow.querySelectorAll("smartwindow-resume-card").length,
      COLLAPSED_CARD_COUNT,
      "Clicking the toggle again should collapse back down"
    );
  });

  it("spans the full row with a single card", async () => {
    const el = await createResumeSection(gSharedDoc, makeCards(1));

    const gridWidth = el.shadowRoot
      .querySelector(".resume-section-grid")
      .getBoundingClientRect().width;
    const cardWidth = el.shadowRoot
      .querySelector("smartwindow-resume-card")
      .getBoundingClientRect().width;
    Assert.greater(
      cardWidth,
      gridWidth * 0.9,
      "A single card should span the full row width"
    );
  });

  it("keeps a lone trailing card among several to one column", async () => {
    const el = await createResumeSection(gSharedDoc, makeCards(3));

    el.expanded = true;
    await el.updateComplete;

    const [firstCard, , thirdCard] = el.shadowRoot.querySelectorAll(
      "smartwindow-resume-card"
    );
    Assert.equal(
      Math.round(thirdCard.getBoundingClientRect().width),
      Math.round(firstCard.getBoundingClientRect().width),
      "A lone trailing card among several should not span the row"
    );
  });
});

/**
 * Builds resume cards for the section to render.
 *
 * @param {number} count
 * @returns {object[]} Resume cards with distinct memories and preview tabs.
 */
function makeCards(count) {
  return Array.from({ length: count }, (_, i) => ({
    memory: { id: `memory-${i}` },
    content: {
      headline: `Journey ${i}`,
      status: `Status for journey ${i}`,
      previewTabs: [{ url: `https://site${i}.example/` }],
    },
  }));
}

/**
 * Defines smartwindow-resume-section in the document if it isn't yet.
 *
 * @param {Document} doc
 */
async function ensureSectionDefined(doc) {
  if (doc.defaultView.customElements.get("smartwindow-resume-section")) {
    return;
  }
  const script = doc.createElement("script");
  script.type = "module";
  script.src = SECTION_MODULE_URL;
  doc.head.appendChild(script);
  await doc.defaultView.customElements.whenDefined(
    "smartwindow-resume-section"
  );
  script.remove();
}

/**
 * Appends a rendered smartwindow-resume-section to the document's body.
 *
 * @param {Document} doc
 * @param {object[]} cards - The resume cards to show, as made by makeCards.
 * @param {object} [options]
 * @param {string} [options.emptyReason] - Why there are no cards, which picks
 *   the empty state.
 * @param {boolean} [options.loading] - Whether the cards are still loading.
 * @returns {Promise<Element>}
 */
async function createResumeSection(doc, cards, { emptyReason, loading } = {}) {
  await ensureSectionDefined(doc);
  const el = doc.createElement("smartwindow-resume-section");
  el.cards = cards;
  if (emptyReason) {
    el.emptyReason = emptyReason;
  }
  if (loading) {
    el.loading = loading;
  }
  doc.body.appendChild(el);
  await el.updateComplete;
  return el;
}

/**
 * Reads the card count from the show more/less toggle's Fluent arguments.
 *
 * @param {ShadowRoot} shadow - The section's shadow root
 * @returns {?number} The card count the show more/less toggle reports, or
 *   null without a toggle.
 */
function getToggleCount(shadow) {
  const toggle = shadow.querySelector(".resume-section-toggle");
  return toggle ? JSON.parse(toggle.dataset.l10nArgs).count : null;
}

/**
 * Checks that a section without cards shows the empty state for the reason.
 *
 * @param {string} emptyReason - Why there are no cards.
 * @param {string} headingId - Expected Fluent ID of the heading
 * @param {string} descriptionId - Expected Fluent ID of the description
 */
async function assertEmptyState(emptyReason, headingId, descriptionId) {
  const el = await createResumeSection(gSharedDoc, [], { emptyReason });
  const shadow = el.shadowRoot;

  Assert.equal(
    shadow.querySelector(".resume-section-grid"),
    null,
    `Cards grid should not render for emptyReason "${emptyReason}"`
  );
  Assert.equal(
    shadow.querySelector(".resume-section-empty-heading").dataset.l10nId,
    headingId,
    `Heading should match emptyReason "${emptyReason}"`
  );
  Assert.equal(
    shadow.querySelector(".resume-section-empty-description").dataset.l10nId,
    descriptionId,
    `Description should match emptyReason "${emptyReason}"`
  );
}
