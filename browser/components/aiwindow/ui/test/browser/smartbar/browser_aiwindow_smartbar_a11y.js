/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that the Smartbar's accessibility tree matches the address bar's: the
 * host is a group holding the controls, and neither the background nor the
 * input container contributes an accessible of its own.
 */

"use strict";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.search.suggest.enabled", false]],
  });
});

/**
 * Asserts the Smartbar's accessibility tree.
 *
 * @param {MozBrowser} browser
 * @param {boolean} viewOpen
 *   Whether the results view is expected to be open.
 */
async function assertSmartbarA11yTree(browser, viewOpen) {
  await SpecialPowers.spawn(browser, [viewOpen], async expectViewOpen => {
    const accService = Cc["@mozilla.org/accessibilityService;1"].getService(
      Ci.nsIAccessibilityService
    );
    const aiWindow = content.document.querySelector("ai-window");
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindow.shadowRoot?.querySelector("#ai-window-smartbar"),
      "Wait for Smartbar to be rendered"
    );
    const combobox =
      smartbar.inputField.shadowRoot.querySelector("[role=combobox]");

    let smartbarAcc, comboboxAcc;
    await ContentTaskUtils.waitForCondition(() => {
      smartbarAcc = accService.getAccessibleFor(smartbar);
      comboboxAcc = accService.getAccessibleFor(combobox);
      return smartbarAcc && comboboxAcc;
    }, "Wait for the Smartbar and its input to be accessible");

    Assert.equal(
      smartbarAcc.role,
      Ci.nsIAccessibleRole.ROLE_GROUPING,
      "The Smartbar host is a group"
    );
    Assert.ok(
      !accService.getAccessibleFor(
        smartbar.querySelector(".urlbar-background")
      ),
      "The background is not in the tree"
    );
    Assert.ok(
      !accService.getAccessibleFor(
        smartbar.querySelector(".urlbar-input-container")
      ),
      "The input container is not in the tree"
    );
    Assert.equal(
      comboboxAcc.role,
      Ci.nsIAccessibleRole.ROLE_EDITCOMBOBOX,
      "The input is an editable combobox"
    );
    // The multiline editor exposes wrappers of its own: its host keeps an
    // accessible because of aria-controls, and its mount is a scroll container.
    const editor = smartbar.inputField;
    let ancestorAcc = comboboxAcc.parent;
    while (
      ancestorAcc &&
      ancestorAcc != smartbarAcc &&
      (ancestorAcc.DOMNode == editor ||
        ancestorAcc.DOMNode.getRootNode() == editor.shadowRoot)
    ) {
      ancestorAcc = ancestorAcc.parent;
    }
    Assert.equal(
      ancestorAcc,
      smartbarAcc,
      "Only the editor's own wrappers sit between the input and the Smartbar group"
    );

    const viewAcc = accService.getAccessibleFor(smartbar.view.panel);
    if (!expectViewOpen) {
      Assert.ok(!viewAcc, "The closed results view is not in the tree");
      return;
    }
    Assert.equal(
      viewAcc?.role,
      Ci.nsIAccessibleRole.ROLE_GROUPING,
      "The results view is a group"
    );
    Assert.equal(
      viewAcc.parent,
      smartbarAcc,
      "The results view sits directly in the Smartbar group"
    );
    const listboxAcc = accService.getAccessibleFor(
      smartbar.view.panel.querySelector(".urlbarView-results")
    );
    Assert.equal(
      listboxAcc?.role,
      Ci.nsIAccessibleRole.ROLE_LISTBOX,
      "The results list is a listbox"
    );
    Assert.equal(
      listboxAcc.parent,
      viewAcc,
      "The results list sits in the results view"
    );
  });
}

add_task(async function test_smartbar_a11y_tree() {
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  await assertSmartbarA11yTree(browser, false);

  await BrowserTestUtils.closeWindow(win);
});

add_task(async function test_smartbar_a11y_tree_with_results() {
  const win = await openAIWindow();
  const browser = win.gBrowser.selectedBrowser;

  await promiseSmartbarSuggestionsOpen(browser, () =>
    typeInSmartbar(browser, "test")
  );
  await assertSmartbarA11yTree(browser, true);

  await BrowserTestUtils.closeWindow(win);
});
