/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { CustomKeys } = ChromeUtils.importESModule(
  "moz-src:///browser/components/customkeys/CustomKeys.sys.mjs"
);

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [
      [VERTICAL_TABS_PREF, true],
      [SIDEBAR_VISIBILITY_PREF, "always-show"],
      ["sidebar.main.tools", "history"],
    ],
  });
});

// The tool tooltips show the shortcut, so a tool whose shortcut was cleared
// uses its label as the tooltip.
add_task(async function test_tool_tooltip_without_shortcut() {
  const sidebar = SidebarController.sidebarMain;
  await sidebar.updateComplete;
  const button = await TestUtils.waitForCondition(
    () =>
      sidebar.shadowRoot.querySelector('moz-button[view="viewHistorySidebar"]'),
    "Waiting for the History button"
  );
  await button.updateComplete;
  const shortcut = ShortcutUtils.prettifyShortcut(
    document.getElementById("key_gotoHistory")
  );
  ok(button.title.includes(shortcut), "The History tooltip shows the shortcut");

  registerCleanupFunction(() => CustomKeys.resetKey("key_gotoHistory"));
  CustomKeys.clearKey("key_gotoHistory");
  await sidebar.updateComplete;
  await button.updateComplete;
  const label = button.ariaLabel;
  ok(label, "The History button has a label");
  is(button.title, label, "The History tooltip is its label");

  CustomKeys.resetKey("key_gotoHistory");
  await sidebar.updateComplete;
  await button.updateComplete;
  ok(
    button.title.includes(shortcut),
    "The History tooltip shows the shortcut again"
  );
});
