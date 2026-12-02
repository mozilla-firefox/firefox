/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const DevToolsUtils = require("resource://devtools/shared/DevToolsUtils.js");
const EventEmitter = require("resource://devtools/shared/event-emitter.js");

/**
 * A partial implementation of the Menu API provided by electron:
 * https://github.com/electron/electron/blob/master/docs/api/menu.md.
 *
 * Extra features:
 *  - Emits an 'open' and 'close' event when the menu is opened/closed
 */
class Menu extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} [options.id] (non standard)
   *        Needed so tests can confirm the XUL implementation is working
   * @param {number} [options.accesskeyConflictsBug]
   *        The bug tracking this menu's known accesskey conflicts. It is set as
   *        the popup's accesskey-conflicts-bug attribute, which makes the
   *        automation check skip the menu.
   */
  constructor({ id = null, accesskeyConflictsBug = null } = {}) {
    super();

    this.menuitems = [];
    this.id = id;
    this.accesskeyConflictsBug = accesskeyConflictsBug;
  }

  get items() {
    return this.menuitems;
  }

  /**
   * Add an item to the end of the Menu
   *
   * @param {MenuItem} menuItem
   */
  append(menuItem) {
    this.menuitems.push(menuItem);
  }

  /**
   * Remove all items from the Menu
   */
  clear() {
    this.menuitems = [];
  }

  /**
   * Add an item to a specified position in the menu
   *
   * @param {int} _pos
   * @param {MenuItem} _menuItem
   */
  insert(_pos, _menuItem) {
    throw Error("Not implemented");
  }

  /**
   * Show the Menu next to the provided target. Anchor point is bottom-left.
   *
   * @param {Element} target
   *        The element to use as anchor.
   */
  popupAtTarget(target) {
    const rect = target.getBoundingClientRect();
    const doc = target.ownerDocument;
    const defaultView = doc.defaultView;
    const x = rect.left + defaultView.mozInnerScreenX;
    const y = rect.bottom + defaultView.mozInnerScreenY;

    this.popup(x, y, doc);
  }

  /**
   * Hide an existing menu, if there's any.
   *
   * @param {Document} doc
   *        The document that should own the context menu.
   */
  hide(doc) {
    const win = doc.defaultView;
    doc = DevToolsUtils.getTopWindow(win).document;
    const popup = doc.querySelector('popupset menupopup[menu-api="true"]');
    if (!popup) {
      return;
    }
    popup.hidePopup();
  }

  /**
   * Show the Menu at a specified location on the screen
   *
   * Missing features:
   *   - browserWindow - BrowserWindow (optional) - Default is null.
   *   - positioningItem Number - (optional) OS X
   *
   * @param {int} screenX
   * @param {int} screenY
   * @param {Document} doc
   *        The document that should own the context menu.
   */
  popup(screenX, screenY, doc) {
    // See bug 1285229, on Windows, opening the same popup multiple times in a
    // row ends up duplicating the popup. The newly inserted popup doesn't
    // dismiss the old one. So remove any previously displayed popup before
    // opening a new one.
    this.hide(doc);

    // The context-menu will be created in the topmost window to preserve keyboard
    // navigation (see Bug 1543940).
    // Keep a reference on the window owning the menu to hide the popup on unload.
    const win = doc.defaultView;
    const topWin = DevToolsUtils.getTopWindow(win);

    // Convert coordinates from win's CSS coordinate space to topWin's
    const winToTopWinCssScale = win.devicePixelRatio / topWin.devicePixelRatio;
    screenX = screenX * winToTopWinCssScale;
    screenY = screenY * winToTopWinCssScale;

    doc = topWin.document;

    let popupset = doc.querySelector("popupset");
    if (!popupset) {
      popupset = doc.createXULElement("popupset");
      doc.documentElement.appendChild(popupset);
    }

    const popup = doc.createXULElement("menupopup");
    popup.setAttribute("menu-api", "true");
    popup.setAttribute("consumeoutsideclicks", "false");
    popup.setAttribute("escapecontentshell", "true");
    if (this.accesskeyConflictsBug) {
      popup.setAttribute("accesskey-conflicts-bug", this.accesskeyConflictsBug);
    }

    if (this.id) {
      popup.id = this.id;
    }

    // Use an AbortController to clean up all event listeners when the popup
    // is hidden. This prevents leaked references from menuitem closures
    // (which capture devtools window objects) keeping windows alive.
    const ac = new AbortController();
    const { signal } = ac;

    this.#createMenuItems(popup, signal);

    // The context menu will be created in the topmost chrome window. Hide it manually when
    // the owner document is unloaded.
    const onWindowUnload = () => popup.hidePopup();
    win.addEventListener("unload", onWindowUnload, { signal });

    // Remove the menu from the DOM once it's hidden.
    // Registered with { signal } so that ac.abort() also removes this
    // listener, breaking reference chains through the closure.
    popup.addEventListener(
      "popuphidden",
      e => {
        if (e.target === popup) {
          popup.remove();
          this.emit("close");
          ac.abort();
        }
      },
      { signal }
    );

    popup.addEventListener(
      "popupshown",
      e => {
        if (e.target === popup) {
          this.emit("open");
        }
      },
      { signal }
    );

    popupset.appendChild(popup);
    popup.openPopupAtScreen(screenX, screenY, true);
  }

  #createMenuItems(parent, signal) {
    const doc = parent.ownerDocument;
    this.menuitems.forEach(item => {
      if (!item.visible) {
        return;
      }

      if (item.submenu) {
        const menupopup = doc.createXULElement("menupopup");
        menupopup.setAttribute("escapecontentshell", "true");
        if (item.submenu.accesskeyConflictsBug) {
          menupopup.setAttribute(
            "accesskey-conflicts-bug",
            item.submenu.accesskeyConflictsBug
          );
        }

        item.submenu.#createMenuItems(menupopup, signal);

        const menu = doc.createXULElement("menu");
        menu.appendChild(menupopup);
        applyItemAttributesToNode(item, menu);
        parent.appendChild(menu);
      } else if (item.type === "separator") {
        const menusep = doc.createXULElement("menuseparator");
        parent.appendChild(menusep);
      } else {
        const menuitem = doc.createXULElement("menuitem");
        applyItemAttributesToNode(item, menuitem);

        menuitem.addEventListener(
          "command",
          () => {
            item.click();
          },
          { signal }
        );
        menuitem.addEventListener(
          "DOMMenuItemActive",
          () => {
            item.hover();
          },
          { signal }
        );

        parent.appendChild(menuitem);
      }
    });
  }
}

function applyItemAttributesToNode(item, node) {
  if (item.l10nID) {
    node.ownerDocument.l10n.setAttributes(node, item.l10nID, item.l10nArgs);
  } else {
    node.setAttribute("label", item.label);
    if (item.accesskey) {
      node.setAttribute("accesskey", item.accesskey);
    }
  }
  if (item.accelerator) {
    node.setAttribute("acceltext", item.accelerator);
  }
  if (item.type === "checkbox") {
    node.setAttribute("type", "checkbox");
  }
  if (item.type === "radio") {
    node.setAttribute("type", "radio");
  }
  if (item.disabled) {
    node.setAttribute("disabled", "true");
  }
  if (item.checked) {
    node.setAttribute("checked", "true");
  }
  if (item.image) {
    node.setAttribute("image", item.image);
  }
  if (item.id) {
    node.id = item.id;
  }
}

module.exports = Menu;
