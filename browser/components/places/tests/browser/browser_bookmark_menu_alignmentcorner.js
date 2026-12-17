/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(async function test_bookmarks_menu_alignmentcorner() {
  CustomizableUI.addWidgetToArea(
    "bookmarks-menu-button",
    CustomizableUI.AREA_NAVBAR
  );
  registerCleanupFunction(() => CustomizableUI.reset());

  const button = document.getElementById("bookmarks-menu-button");
  const popup = document.getElementById("BMB_bookmarksPopup");

  let positioned = BrowserTestUtils.waitForEvent(popup, "popuppositioned");
  let shown = BrowserTestUtils.waitForPopupEvent(popup, "shown");
  EventUtils.synthesizeMouseAtCenter(button, {});
  let event = await positioned;
  await shown;

  ok(event.isAnchored, "The bookmarks menu is anchored to its button");
  Assert.equal(
    popup.getAttribute("alignmentcorner"),
    "topright",
    "The bookmarks menu scales out of the corner next to its button"
  );

  let hidden = BrowserTestUtils.waitForPopupEvent(popup, "hidden");
  popup.hidePopup();
  await hidden;
});
