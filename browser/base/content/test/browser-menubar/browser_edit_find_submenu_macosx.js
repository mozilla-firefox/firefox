/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

add_task(async function test_editMenu_findSubmenu() {
  let findMenu = document.getElementById("menu_findMenu");
  is(
    findMenu.parentNode.id,
    "menu_EditPopup",
    "Find submenu is in the Edit menu"
  );

  let items = [
    ["menu_find", "key_find", "cmd_find"],
    ["menu_findAgain", "key_findAgain", "cmd_findAgain"],
    ["menu_findPrevious", "key_findPrevious", "cmd_findPrevious"],
    ["menu_findSelection", "key_findSelection", "cmd_findSelection"],
  ];
  Assert.deepEqual(
    Array.from(document.getElementById("menu_findPopup").children, el => el.id),
    items.map(([id]) => id),
    "Find submenu has the expected items in order"
  );
  for (let [id, key, command] of items) {
    let menuitem = document.getElementById(id);
    is(menuitem.getAttribute("key"), key, `${id} uses ${key}`);
    is(menuitem.getAttribute("command"), command, `${id} uses ${command}`);
  }
});

add_task(async function test_hiddenWindow_findCommandsDisabled() {
  let doc = Services.appShell.hiddenDOMWindow.document;
  for (let id of [
    "cmd_find",
    "cmd_findAgain",
    "cmd_findPrevious",
    "cmd_findSelection",
  ]) {
    ok(
      doc.getElementById(id).hasAttribute("disabled"),
      `${id} is disabled without a browser window`
    );
  }
});

add_task(async function test_editMenu_useSelectionForFind() {
  let menuitem = document.getElementById("menu_findSelection");

  await BrowserTestUtils.withNewTab(
    "data:text/html,<p id='p'>needle haystack</p>",
    async browser => {
      await SpecialPowers.spawn(browser, [], () => {
        let range = content.document.createRange();
        range.setStart(content.document.getElementById("p").firstChild, 0);
        range.setEnd(content.document.getElementById("p").firstChild, 6);
        content.getSelection().removeAllRanges();
        content.getSelection().addRange(range);
      });

      menuitem.doCommand();

      let findbar = await gBrowser.getFindBar();
      await TestUtils.waitForCondition(
        () => findbar._findField.value == "needle",
        "Find field is filled with the selection"
      );
      ok(findbar.hidden, "Find bar stays closed");
    }
  );
});
