/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

let gAccService = Cc["@mozilla.org/accessibilityService;1"].getService(
  Ci.nsIAccessibilityService
);

registerCleanupFunction(() => {
  gAccService = null;
});

async function accessibleInfo(node) {
  let acc;
  await TestUtils.waitForCondition(
    () => (acc = gAccService.getAccessibleFor(node)),
    `${node.id || node.localName} has an accessible`
  );
  return {
    role: gAccService.getStringRole(acc.role),
    name: acc.name,
  };
}

/**
 * Check that the selection menu and its buttons are exposed to assistive
 * technology with a name and a role.
 */
add_task(async function test_selection_menu_accessibles() {
  await SpecialPowers.pushPrefEnv({ set: MORE_ACTIONS_PREFS });

  await BrowserTestUtils.withNewTab("data:text/plain,hi", async browser => {
    const panel = await showSelectionMenu(browser);

    Assert.deepEqual(
      await accessibleInfo(panel.querySelector(".panel-subview-body")),
      { role: "grouping", name: "Actions for selected text" },
      "The buttons are in a named group"
    );

    const expected = {
      "copy-action-button": /^Copy selected text$/,
      "search-action-button": /^Search .+ for “hi”$/,
      "ai-action-button": /^Ask about this text$/,
      "more-actions-button": /^More options$/,
    };
    for (const [id, name] of Object.entries(expected)) {
      const info = await accessibleInfo(document.getElementById(id).buttonEl);
      Assert.equal(info.role, "pushbutton", `${id} is a button`);
      Assert.stringMatches(info.name, name, `${id} has the expected name`);
    }

    const moreActionsPanel = await openMoreActions();
    Assert.deepEqual(
      await accessibleInfo(
        moreActionsPanel.querySelector(".panel-subview-body")
      ),
      { role: "grouping", name: "Choose which actions to show" },
      "The more actions panel is a named group"
    );

    const hidden = BrowserTestUtils.waitForEvent(
      moreActionsPanel,
      "popuphidden"
    );
    moreActionsPanel.hidePopup();
    await hidden;
    await hideSelectionMenu(panel);
  });

  await SpecialPowers.popPrefEnv();
});
