/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(function testHasShortcut() {
  const key = document.createXULElement("key");
  ok(!ShortcutUtils.hasShortcut(key), "A key without a shortcut");
  key.setAttribute("modifiers", "accel");
  ok(!ShortcutUtils.hasShortcut(key), "Modifiers alone aren't a shortcut");
  key.setAttribute("key", "T");
  ok(ShortcutUtils.hasShortcut(key), "A key with a key attribute");
  key.removeAttribute("key");
  key.setAttribute("keycode", "VK_F5");
  ok(ShortcutUtils.hasShortcut(key), "A key with a keycode attribute");
});
