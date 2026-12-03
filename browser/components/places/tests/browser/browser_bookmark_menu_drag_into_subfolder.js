/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(async function drag_wide_bookmark_into_open_subfolder() {
  await ensureBookmarksToolbarIsVisibleAndPopulated();
  registerCleanupFunction(() => PlacesUtils.bookmarks.eraseEverything());

  let outer = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid,
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title: "Outer",
  });
  let inner = await PlacesUtils.bookmarks.insert({
    parentGuid: outer.guid,
    type: PlacesUtils.bookmarks.TYPE_FOLDER,
    title: "Inner",
  });
  let wide = await PlacesUtils.bookmarks.insert({
    parentGuid: outer.guid,
    url: "https://example.com/",
    title: "Wide bookmark ".repeat(12),
  });

  let outerButton = await TestUtils.waitForCondition(
    () => getToolbarNodeForItemGuid(outer.guid),
    "Wait for the folder on the toolbar"
  );
  let outerPopup = outerButton.menupopup;
  registerCleanupFunction(async () => {
    if (outerPopup.state != "closed") {
      let hidden = BrowserTestUtils.waitForPopupEvent(outerPopup, "hidden");
      outerPopup.hidePopup();
      await hidden;
    }
  });
  let shown = BrowserTestUtils.waitForPopupEvent(outerPopup, "shown");
  outerButton.open = true;
  await shown;

  let items = [...outerPopup.children].filter(c => c._placesNode);
  let innerMenu = items.find(c => c._placesNode.bookmarkGuid == inner.guid);
  let wideItem = items.find(c => c._placesNode.bookmarkGuid == wide.guid);
  let innerPopup = innerMenu.menupopup;
  shown = BrowserTestUtils.waitForPopupEvent(innerPopup, "shown");
  innerMenu.open = true;
  await shown;

  let outerWidth = outerPopup.getBoundingClientRect().width;
  let gap = () =>
    innerPopup.getBoundingClientRect().left -
    outerPopup.getBoundingClientRect().right;
  let initialGap = gap();

  // A real drag session can't target menupopup content in tests, so replay
  // the drag service's event order: dragend follows drop synchronously.
  let dt = new DataTransfer();
  let fire = (type, target) => {
    let rect = target.getBoundingClientRect();
    target.dispatchEvent(
      new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        dataTransfer: dt,
        clientX: rect.x + rect.width / 2,
        clientY: rect.y + rect.height / 2,
      })
    );
  };
  let moved = PlacesTestUtils.waitForNotification("bookmark-moved", events =>
    events.some(e => e.guid == wide.guid)
  );
  let dropTarget = innerPopup.firstElementChild;
  fire("dragstart", wideItem);
  fire("dragover", dropTarget);
  dt.dropEffect = "move";
  fire("drop", dropTarget);
  fire("dragend", wideItem);
  await moved;
  await BrowserTestUtils.waitForMutationCondition(
    outerPopup,
    { childList: true },
    () => !wideItem.isConnected
  );

  is(
    (await PlacesUtils.bookmarks.fetch(wide.guid)).parentGuid,
    inner.guid,
    "Bookmark moved into the subfolder"
  );
  is(innerPopup.state, "open", "Submenu is still open");
  is(
    outerPopup.getBoundingClientRect().width,
    outerWidth,
    "Menu keeps its width after the item left it"
  );
  is(gap(), initialGap, "Submenu stays beside the menu");

  let hidden = BrowserTestUtils.waitForPopupEvent(outerPopup, "hidden");
  outerPopup.hidePopup();
  await hidden;
  is(outerPopup.style.minWidth, "", "Closing the menu clears its min-width");
});
