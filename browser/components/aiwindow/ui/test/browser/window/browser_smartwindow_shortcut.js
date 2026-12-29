/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Ctrl+L in a Smart Window", () => {
  let win;

  const page = useSharedAIWindow();

  beforeEach(() => {
    win = page.win;
  });

  it("focuses the URL bar on a web page", async () => {
    await BrowserTestUtils.openNewForegroundTab(win.gBrowser, "about:blank");
    AIWindowUI.closeSidebar(win);
    await waitForSidebarClosed(win);

    win.gBrowser.selectedTab.focus();
    const focused = BrowserTestUtils.waitForEvent(
      win.gURLBar.inputField,
      "focus"
    );
    EventUtils.synthesizeKey("l", { accelKey: true }, win);
    await focused;
    Assert.equal(
      win.document.activeElement,
      win.gURLBar.inputField,
      "URL bar should be focused after Ctrl+L in AI window on random page."
    );
  });

  it("focuses the Smartbar on the Smart Window page", async () => {
    const browser = win.gBrowser.selectedBrowser;
    const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);

    win.gBrowser.selectedTab.focus();
    EventUtils.synthesizeKey("l", { accelKey: true }, win);

    Assert.equal(
      win.document.activeElement,
      browser,
      "Browser should be focused after Ctrl+L in AI window on AI page."
    );
    Assert.ok(
      // Note: using focusedElement rather than document.activeElement,
      // because the use of shadowroots means document.activeElement is
      // actually the <ai-window> element here.
      smartbar.inputField.shadowRoot.contains(Services.focus.focusedElement),
      "Smartbar input should be focused after Ctrl+L in AI window on AI page."
    );
  });
});
