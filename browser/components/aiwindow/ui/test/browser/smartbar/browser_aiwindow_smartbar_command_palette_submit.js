/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

useWatchCommand();

describe("Submitting a Smartbar command", () => {
  const page = useSharedAIWindow();
  let sidebarBrowser;

  beforeEach(async () => {
    ({ sidebarBrowser } = await page.openSidebar());
  });

  describe("with loads and searches stubbed", () => {
    beforeEach(async () => {
      await stubLoadURL(sidebarBrowser, { captureURL: true });
      await stubOpenSERP(sidebarBrowser);
      await typeInSmartbar(sidebarBrowser, "/wa");
      await waitForPanelOpen(sidebarBrowser);
    });

    it("does not complete the command on Ctrl+Enter", async () => {
      await pressEnterInSmartbar(sidebarBrowser, { ctrlKey: true });

      const { value } = await getSmartbarState(sidebarBrowser);
      Assert.ok(
        !value.startsWith("/watch "),
        "ctrlKey+Enter does not complete the command"
      );
    });

    it("does not complete the command on Alt+Enter", async () => {
      await pressEnterInSmartbar(sidebarBrowser, { altKey: true });

      const { value } = await getSmartbarState(sidebarBrowser);
      Assert.ok(
        !value.startsWith("/watch "),
        "altKey+Enter does not complete the command"
      );
    });

    it("does not complete the command on Meta+Enter", async () => {
      await pressEnterInSmartbar(sidebarBrowser, { metaKey: true });

      const { value } = await getSmartbarState(sidebarBrowser);
      Assert.ok(
        !value.startsWith("/watch "),
        "metaKey+Enter does not complete the command"
      );
    });
  });

  it("stops handling input for an unknown command", async () => {
    await typeInSmartbar(sidebarBrowser, "/wats");

    const { smartbar } = AIWindowUI.findAiWindow(sidebarBrowser);
    Assert.ok(
      !smartbar.inputField.isHandlingCommands,
      "Unknown '/wats' does not keep the command palette handling input"
    );
  });

  it("classifies a command with text as chat", async () => {
    await typeInSmartbar(sidebarBrowser, "/watch watch the price");

    await waitForSmartbarAction(sidebarBrowser, "chat");
  });

  it("does not navigate when a command with text is submitted", async () => {
    await stubLoadURL(sidebarBrowser, { captureURL: true });
    await typeInSmartbar(sidebarBrowser, "/watch watch the price");

    await submitSmartbar(sidebarBrowser, { action: null });

    const { called } = await getStubLoadURLResult(sidebarBrowser);
    Assert.ok(!called, "Submitting a '/command' does not navigate Go");
  });
});
