/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * The column layout CardSections uses for keyboard navigation follows the
 * column count Nova's container queries set (--sections-col-count), without
 * any focus, when the stories' container changes width (bug 2091515).
 *
 * A card the new layout hides can't keep the section's tab stop, or Tab can't
 * reach the section. The test puts the tab stop on such a card, moves focus
 * out of the section, widens the container, and waits for the stop to move to
 * a card that's shown.
 *
 * It sets the container's width from the page rather than resizing the
 * window: the content process learns a new window size asynchronously, and how
 * many columns a window width gives depends on the platform.
 */

const SECTIONS_FEED_URL =
  "https://example.com/browser/browser/extensions/newtab/test/browser/newtab_sections.json";

add_task(async function test_tab_stop_follows_column_count_on_resize() {
  sinon
    .stub(DiscoveryStreamFeed.prototype, "generateFeedUrl")
    .returns(SECTIONS_FEED_URL);
  registerCleanupFunction(() => sinon.restore());
  // The feed records the sections it shows here.
  registerCleanupFunction(() =>
    Services.prefs.clearUserPref(
      "browser.newtabpage.activity-stream.discoverystream.sections.interestPicker.visibleSections"
    )
  );

  await SpecialPowers.pushPrefEnv({
    set: [
      // @nova-cleanup(remove-pref): Drop this pref; Nova is the only layout.
      ["browser.newtabpage.activity-stream.nova.enabled", true],
      [
        "browser.newtabpage.activity-stream.discoverystream.sections.enabled",
        true,
      ],
      [
        "browser.newtabpage.activity-stream.discoverystream.config",
        JSON.stringify({
          collapsible: true,
          enabled: true,
          personalized: true,
        }),
      ],
      [
        "browser.newtabpage.activity-stream.discoverystream.endpoints",
        "https://example.com",
      ],
    ],
  });

  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:newtab",
    false
  );
  registerCleanupFunction(() => BrowserTestUtils.removeTab(tab));
  const browser = tab.linkedBrowser;
  await waitForPreloaded(browser);
  // Focus events only fire in a focused document.
  await SimpleTest.promiseFocus(window);
  browser.focus();

  await SpecialPowers.spawn(browser, [], async () => {
    const { document } = content;
    const wrapper = () => document.querySelector(".ds-section-wrapper");
    await ContentTaskUtils.waitForCondition(
      () => wrapper()?.querySelectorAll("article.ds-card .ds-card-link").length,
      "Sections cards render"
    );

    // The element whose width the column count's container queries measure.
    let container = wrapper().parentElement;
    while (
      container &&
      !content
        .getComputedStyle(container)
        .containerName.split(" ")
        .includes("content-grid")
    ) {
      container = container.parentElement;
    }
    Assert.ok(container, "The stories are in a content-grid container");

    const columnCount = () =>
      content
        .getComputedStyle(wrapper())
        .getPropertyValue("--sections-col-count")
        .trim();
    const setContainerWidth = async (width, expectedCount) => {
      container.style.inlineSize = `${width}px`;
      container.style.maxInlineSize = "none";
      await ContentTaskUtils.waitForCondition(
        () => columnCount() === expectedCount,
        `A ${width}px container gives ${expectedCount} columns`
      );
    };

    await setContainerWidth(900, "2");

    // A card shown at two columns and hidden at three.
    const card = [...wrapper().querySelectorAll("article.ds-card")].find(
      c =>
        c.classList.contains("col-3-hidden") &&
        !c.classList.contains("col-2-hidden")
    );
    Assert.ok(card, "The layout has a card that three columns hide");
    Assert.ok(card.getClientRects().length, "Two columns show that card");

    const link = card.querySelector(".ds-card-link");
    link.focus();
    await ContentTaskUtils.waitForCondition(
      () => link.tabIndex === 0,
      "The focused card holds the tab stop"
    );
    // Move focus out of the section; the stop stays on the card.
    link.blur();

    await setContainerWidth(1200, "3");
    Assert.ok(
      !card.getClientRects().length,
      "Three columns hide the card holding the tab stop"
    );

    const grid = card.closest(".ds-section-grid");
    const stops = () =>
      [...grid.querySelectorAll("article.ds-card")].filter(
        c => c.querySelector(".ds-card-link")?.tabIndex === 0
      );
    await ContentTaskUtils.waitForCondition(
      () => stops().length === 1 && stops()[0].getClientRects().length,
      "The tab stop moves to a shown card, with no focus in the section"
    );
    Assert.notEqual(
      stops()[0],
      card,
      "The hidden card no longer holds the tab stop"
    );
  });

  await SpecialPowers.popPrefEnv();
});
