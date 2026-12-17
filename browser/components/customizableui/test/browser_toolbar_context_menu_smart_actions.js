/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

async function openToolbarContextMenu() {
  const menu = document.getElementById("toolbar-context-menu");
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  EventUtils.synthesizeMouseAtCenter(
    document.getElementById("stop-reload-button"),
    { type: "contextmenu" }
  );
  await shown;
  return menu;
}

async function closeToolbarContextMenu(menu) {
  const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
  menu.hidePopup();
  await hidden;
}

const ENABLED_PREF = "browser.smartwindow.actionsToolbar.enabled";

add_task(async function test_smart_actions_toolbar_items() {
  await SpecialPowers.pushPrefEnv({ set: [[ENABLED_PREF, true]] });
  const sandbox = sinon.createSandbox();
  registerCleanupFunction(() => sandbox.restore());
  sandbox
    .stub(SmartActionsToolbar, "fillToolbarMenu")
    .callsFake((popup, before) => {
      const item = document.createXULElement("menu");
      item.id = "test-smart-actions-item";
      item.setAttribute("toolbarId", "smart-actions-toolbar");
      popup.insertBefore(item, before);
    });

  for (const time of ["first", "second"]) {
    const menu = await openToolbarContextMenu();
    const items = menu.querySelectorAll("#test-smart-actions-item");
    Assert.equal(items.length, 1, `Has the item once the ${time} time`);
    Assert.equal(
      items[0].previousElementSibling.id,
      "toggle_PersonalToolbar",
      "Follows the other toolbars"
    );
    await closeToolbarContextMenu(menu);
  }
  sandbox.restore();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_smart_actions_toolbar_off() {
  await SpecialPowers.pushPrefEnv({ set: [[ENABLED_PREF, false]] });
  const sandbox = sinon.createSandbox();
  registerCleanupFunction(() => sandbox.restore());
  const fillToolbarMenu = sandbox.stub(SmartActionsToolbar, "fillToolbarMenu");

  const menu = await openToolbarContextMenu();
  await closeToolbarContextMenu(menu);

  Assert.ok(fillToolbarMenu.notCalled, "Leaves the menu alone while it's off");
  sandbox.restore();
  await SpecialPowers.popPrefEnv();
});
