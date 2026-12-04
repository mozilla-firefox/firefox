/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["sidebar.history.showAllHistory", true],
      ["sidebar.history.sortOption", "date"],
    ],
  });
});

registerCleanupFunction(async () => {
  await PlacesUtils.history.clear();
});

/**
 * Change the history sort option.
 *
 * @param {SidebarHistory} component
 * @param {"date" | "site"} sortOption
 */
async function sortBy(component, sortOption) {
  const sortMenuItem = {
    date: component._menuSortByDate,
    site: component._menuSortBySite,
  }[sortOption];
  if (!sortMenuItem.hasAttribute("checked")) {
    sortMenuItem.doCommand();
  }
  await TestUtils.waitForCondition(
    () => component.controller.historyCache.sortOption === sortOption,
    `History is sorted by ${sortOption}`
  );
  await component.updateComplete;
}

async function expandCard(card, contentWindow) {
  if (card.expanded) {
    return;
  }
  const expanded = BrowserTestUtils.waitForEvent(card, "toggle");
  EventUtils.synthesizeMouseAtCenter(card.summaryEl, {}, contentWindow);
  await expanded;
}

/**
 * Expand a container, loading its contents. Then, collapse that container,
 * ensuring that its contents are unloaded from memory.
 *
 * @param {string} sortOption
 */
async function testUnloadCollapsedContainer(sortOption) {
  await PlacesUtils.history.clear();
  await PlacesUtils.history.insert({
    url: "https://example.com/",
    visits: [{ date: new Date() }],
  });

  const { component, contentWindow } = await showHistorySidebar();
  await sortBy(component, sortOption);

  // Start with an expanded card.
  const cardEntry = component.controller.historyVisits[0];
  const container = cardEntry.container;
  const card = component.cards[0];
  await expandCard(card, contentWindow);
  const list = card.querySelector("sidebar-tab-list");
  await BrowserTestUtils.waitForMutationCondition(
    list.shadowRoot,
    { childList: true, subtree: true },
    () => list.rowEls.length === 1,
    { msg: "The expanded card has loaded and rendered its visit" }
  );
  Assert.equal(list.tabItems.length, 1, "Tab list holds one visit");
  Assert.equal(container.children.length, 1, "Container holds one visit");

  // Collapse the card.
  const collapsed = BrowserTestUtils.waitForEvent(card, "toggle");
  EventUtils.synthesizeMouseAtCenter(card.summaryEl, {}, contentWindow);
  await collapsed;
  await list.updateComplete;
  Assert.ok(!card.expanded, "The card is collapsed");

  // Ensure that the visit was freed from memory.
  Assert.deepEqual(list.tabItems, [], "Tab list no longer holds the visit");
  Assert.deepEqual(
    container.children,
    [],
    "Container no longer holds the visit"
  );

  SidebarTestUtils.closePanel(window);
}

add_task(async function test_unload_collapsed_date_container() {
  await testUnloadCollapsedContainer("date");
});

add_task(async function test_unload_collapsed_site_container() {
  await testUnloadCollapsedContainer("site");
});

/**
 * When the sort option is changed, or a search query is entered, existing
 * containers from the previously selected option should be unloaded.
 */
add_task(async function test_unload_stale_containers() {
  await PlacesUtils.history.clear();
  await PlacesUtils.history.insert({
    url: "https://example.com/",
    visits: [{ date: new Date() }],
  });

  const { component, contentWindow } = await showHistorySidebar();
  await sortBy(component, "date");
  const dateContainer = component.controller.historyVisits[0].container;
  await TestUtils.waitForCondition(
    () => dateContainer.isLoaded,
    "The expanded date container has loaded"
  );
  Assert.equal(
    dateContainer.children.length,
    1,
    "The date container holds the visit before switching sorts"
  );

  await sortBy(component, "site");
  Assert.deepEqual(
    dateContainer.children,
    [],
    "Replacing the date registry unloads its visits"
  );
  Assert.ok(!dateContainer.isLoaded, "The old date container is unloaded");

  const siteContainer = component.controller.historyVisits[0].container;
  await expandCard(component.cards[0], contentWindow);
  await TestUtils.waitForCondition(
    () => siteContainer.isLoaded,
    "The expanded site container has loaded"
  );
  Assert.equal(
    siteContainer.children.length,
    1,
    "The site container holds the visit before searching"
  );

  const searchQuery = "foo";
  EventUtils.synthesizeMouseAtCenter(
    component.searchTextbox,
    {},
    contentWindow
  );
  EventUtils.sendString(searchQuery, contentWindow);
  await TestUtils.waitForCondition(
    () => component.controller.historyCache.searchQuery === searchQuery,
    "History search results have loaded"
  );
  Assert.deepEqual(
    siteContainer.children,
    [],
    "Starting a search unloads the previous site's visits"
  );
  Assert.ok(!siteContainer.isLoaded, "The old site container is unloaded");

  SidebarTestUtils.closePanel(window);
});
