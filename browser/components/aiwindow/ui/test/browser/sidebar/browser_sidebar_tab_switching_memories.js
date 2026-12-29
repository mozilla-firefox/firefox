/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

describe("Sidebar memories toggle across tab switches", () => {
  const page = useSidebarTestWindow({ engine: true });
  let chatTab;

  beforeEach(async () => {
    ({ win } = page);
    chatTab = win.gBrowser.selectedTab;
    await chatAndBrowseAway(win, page.engine, "https://example.com/");
  });

  it("stays on for the conversation it was turned on for", async () => {
    const sidebarAIWindow = await waitForSidebarAIWindow(win);
    const memoriesButton = await waitForChange(
      sidebarAIWindow.shadowRoot,
      () => sidebarAIWindow.shadowRoot.querySelector("memories-icon-button"),
      "Wait for memories button to be available"
    );
    memoriesButton.click();
    await waitForAttribute(
      memoriesButton,
      "pressed",
      () => memoriesButton.pressed,
      "Memories button is pressed after clicking"
    );

    await openAIWindowPageTab(win);
    await waitForSidebarClosed(win);
    Assert.ok(
      !AIWindowUI.isSidebarOpen(win),
      "Sidebar closes on a new Smart Window tab"
    );
    await BrowserTestUtils.switchTab(win.gBrowser, chatTab);

    await BrowserTestUtils.waitForMutationCondition(
      sidebarAIWindow.shadowRoot,
      {
        attributes: true,
        attributeFilter: ["pressed"],
        childList: true,
        subtree: true,
      },
      () =>
        sidebarAIWindow.shadowRoot.querySelector("memories-icon-button")
          ?.pressed,
      { msg: "Memories button is still pressed after switching back" }
    );
  });
});
