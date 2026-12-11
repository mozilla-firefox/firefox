/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const Menu = require("resource://devtools/client/framework/menu.js");
const MenuItem = require("resource://devtools/client/framework/menu-item.js");

/**
 * Helper function for opening context menu.
 *
 * @param {Array} items
 *        List of menu items.
 * @param {object} options:
 * @property {Element} button
 *           Button element used to open the menu.
 * @property {number} screenX
 *           Screen x coordinate of the menu on the screen.
 * @property {number} screenY
 *           Screen y coordinate of the menu on the screen.
 * @property {number} accesskeyConflictsBug
 *           Passed to the Menu and its submenus, see menu.js.
 */
function createMenu(items, accesskeyConflictsBug) {
  const menu = new Menu({ accesskeyConflictsBug });
  items.forEach(item => {
    if (item == "-") {
      item = { type: "separator" };
    }

    const menuItem = new MenuItem(item);
    const subItems = item.submenu;

    if (subItems) {
      menuItem.submenu = createMenu(subItems, accesskeyConflictsBug);
    }

    menu.append(menuItem);
  });
  return menu;
}

function showMenu(items, options) {
  if (items.length === 0) {
    return;
  }

  // Build the menu object from provided menu items.
  const menu = createMenu(items, options.accesskeyConflictsBug);

  // Calculate position on the screen according to
  // the parent button if available.
  if (options.button) {
    menu.popupAtTarget(options.button);
  } else {
    const screenX = options.screenX;
    const screenY = options.screenY;
    menu.popup(screenX, screenY, window.document);
  }
}

module.exports = {
  showMenu,
};
