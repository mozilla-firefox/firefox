/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Show in Folder has to reveal a bookmark whose row lives in a virtual-list
 * chunk that starts out scrolled out of view, which only happens once a folder
 * holds more items than a single chunk.
 */
"use strict";

const TEST_URL = "https://example.org/";
// Comfortably more than the largest virtual-list chunk, so a folder added
// after the filler lands in a chunk that is never intersected at the initial
// scroll position.
const FILLER_COUNT = 200;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["sidebar.updatedBookmarks.enabled", true]],
  });
  registerCleanupFunction(async () => {
    await PlacesUtils.bookmarks.eraseEverything();
  });
});

function findRow(list, guid) {
  if (!list) {
    return null;
  }
  for (const row of list.rowEls ?? []) {
    if (row.guid === guid) {
      return row;
    }
  }
  for (const details of list.folderEls ?? []) {
    const found = findRow(details.querySelector("sidebar-bookmark-list"), guid);
    if (found) {
      return found;
    }
  }
  return null;
}

async function fillFolder(parentGuid, prefix) {
  await PlacesUtils.bookmarks.insertTree({
    guid: parentGuid,
    children: Array.from({ length: FILLER_COUNT }, (_, i) => ({
      title: `${prefix} ${i}`,
      url: `https://example.com/${prefix}/${i}`,
    })),
  });
}

/**
 * Search for a bookmark, reveal it with Show in Folder, and check that its row
 * ends up rendered, selected and scrolled into view.
 *
 * @param {string} title The title of the bookmark to reveal.
 * @param {string} guid The guid of the bookmark to reveal.
 */
async function revealAndVerify(title, guid) {
  await SidebarTestUtils.showPanel(window, "viewBookmarksSidebar");
  const { contentDocument, contentWindow } = SidebarController.browser;
  const component = contentDocument.querySelector("sidebar-bookmarks");
  await component.updateComplete;

  info(`Search for ${title}.`);
  EventUtils.synthesizeMouseAtCenter(component.searchInput, {}, contentWindow);
  EventUtils.sendString(title, contentWindow);
  await BrowserTestUtils.waitForMutationCondition(
    component.shadowRoot,
    { childList: true, subtree: true },
    () => component.searchResults?.length === 1
  );

  const resultsList = component.bookmarkList;
  await BrowserTestUtils.waitForMutationCondition(
    resultsList.shadowRoot,
    { childList: true, subtree: true },
    () => resultsList.rowEls[0]?.guid === guid
  );

  info("Activate Show in Folder.");
  const contextMenu = SidebarController.currentContextMenu;
  await openAndWaitForContextMenu(
    contextMenu,
    resultsList.rowEls[0].mainEl,
    () => {}
  );
  const promiseHidden = BrowserTestUtils.waitForPopupEvent(
    contextMenu,
    "hidden"
  );
  contextMenu.activateItem(
    document.getElementById("sidebar-bookmarks-context-show-in-folder")
  );
  await promiseHidden;

  await TestUtils.waitForCondition(
    () => component.searchQuery === "",
    "Search is cleared after Show in Folder."
  );

  const tabList = component.bookmarkList;
  await TestUtils.waitForCondition(
    () => findRow(tabList, guid),
    "The bookmark row renders even though its chunk starts out of view."
  );
  const revealedRow = findRow(tabList, guid);
  await TestUtils.waitForCondition(
    () => revealedRow.selected,
    "The bookmark row is selected after Show in Folder."
  );

  // Scrolling makes further chunks render, which can shift the row's position
  // once their placeholder heights are replaced by real ones.
  for (let i = 0; i < 20; i++) {
    await new Promise(resolve => contentWindow.requestAnimationFrame(resolve));
  }

  const scroller = component.shadowRoot.querySelector(
    ".sidebar-panel-scrollable-content"
  );
  const scrollerRect = scroller.getBoundingClientRect();
  const rowRect = revealedRow.getBoundingClientRect();
  Assert.greaterOrEqual(
    Math.round(rowRect.top),
    Math.round(scrollerRect.top),
    "The revealed row is fully below the top of the scrollable area."
  );
  Assert.lessOrEqual(
    Math.round(rowRect.bottom),
    Math.round(scrollerRect.bottom),
    "The revealed row is fully above the bottom of the scrollable area."
  );
}

add_task(async function test_show_in_folder_reveals_virtualized_row() {
  await fillFolder(PlacesUtils.bookmarks.toolbarGuid, "filler");
  const folder = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title: "Outer",
  });
  const bookmark = await PlacesUtils.bookmarks.insert({
    parentGuid: folder.guid,
    url: TEST_URL,
    title: "FindMeVirtualized",
  });

  await revealAndVerify("FindMeVirtualized", bookmark.guid);

  await PlacesUtils.bookmarks.eraseEverything();
  SidebarTestUtils.closePanel(window);
});

add_task(async function test_show_in_folder_reveals_nested_virtualized_row() {
  // Every level of the path needs its own out-of-view chunk rendered before
  // the next level down can be found.
  await fillFolder(PlacesUtils.bookmarks.toolbarGuid, "outerfiller");
  const outer = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title: "Outer",
  });
  await fillFolder(outer.guid, "innerfiller");
  const inner = await PlacesUtils.bookmarks.insert({
    parentGuid: outer.guid,
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title: "Inner",
  });
  const bookmark = await PlacesUtils.bookmarks.insert({
    parentGuid: inner.guid,
    url: TEST_URL,
    title: "FindMeNested",
  });

  await revealAndVerify("FindMeNested", bookmark.guid);

  await PlacesUtils.bookmarks.eraseEverything();
  SidebarTestUtils.closePanel(window);
});

add_task(async function test_placeholder_height_matches_expanded_folder() {
  await fillFolder(PlacesUtils.bookmarks.toolbarGuid, "filler");
  const [folder] = await PlacesUtils.bookmarks.insertTree({
    guid: PlacesUtils.bookmarks.toolbarGuid,
    children: [
      {
        type: PlacesUtils.bookmarks.TYPE_FOLDER,
        title: "Expanded",
        children: Array.from({ length: 10 }, (_, i) => ({
          title: `child ${i}`,
          url: `https://example.com/child/${i}`,
        })),
      },
    ],
  });
  SidebarController._state.bookmarksExpandedFolders = [
    PlacesUtils.bookmarks.toolbarGuid,
    folder.guid,
  ];

  await SidebarTestUtils.showPanel(window, "viewBookmarksSidebar");
  const { contentDocument, contentWindow } = SidebarController.browser;
  const component = contentDocument.querySelector("sidebar-bookmarks");
  await component.updateComplete;

  const toolbarList = await TestUtils.waitForCondition(
    () =>
      [...(component.bookmarkList?.folderEls ?? [])]
        .find(details => details.guid === PlacesUtils.bookmarks.toolbarGuid)
        ?.querySelector("sidebar-bookmark-list"),
    "The toolbar folder's list renders."
  );
  const rootVirtualList = await TestUtils.waitForCondition(
    () =>
      toolbarList.rootVirtualListEl?.children.length > 1 &&
      toolbarList.rootVirtualListEl,
    "The toolbar folder's list is split into several chunks."
  );
  const lastChunk = rootVirtualList.lastElementChild;
  ok(
    !lastChunk.isVisible && !lastChunk.isAlwaysVisible,
    "The chunk holding the expanded folder starts out as a placeholder."
  );
  await TestUtils.waitForCondition(
    () => lastChunk.rowGap > 0,
    "The row gap between items has been measured."
  );
  const placeholderHeight = parseFloat(lastChunk.style.height);

  lastChunk.scrollIntoView();
  await TestUtils.waitForCondition(
    () => lastChunk.isVisible,
    "The chunk renders once scrolled into view."
  );
  // Chunk size scales with the window height, so the folder can sit far below
  // the top of its chunk. Its own list only renders once it's in view.
  const details = await TestUtils.waitForCondition(
    () => lastChunk.querySelector("details"),
    "The expanded folder renders."
  );
  details.scrollIntoView();
  await TestUtils.waitForCondition(
    () => details.querySelector("sidebar-bookmark-list")?.rowEls.length === 10,
    "The expanded folder's children render."
  );
  for (let i = 0; i < 2; i++) {
    await new Promise(resolve => contentWindow.requestAnimationFrame(resolve));
  }

  // Folder labels are shorter than rows, which the estimate doesn't know.
  const labelShortfall =
    lastChunk.itemHeightEstimate -
    lastChunk.querySelector("summary").getBoundingClientRect().height;
  Assert.equal(
    Math.round(lastChunk.getBoundingClientRect().height + labelShortfall),
    Math.round(placeholderHeight),
    "The placeholder height accounts for the gaps inside the expanded folder."
  );

  await PlacesUtils.bookmarks.eraseEverything();
  SidebarTestUtils.closePanel(window);
});
