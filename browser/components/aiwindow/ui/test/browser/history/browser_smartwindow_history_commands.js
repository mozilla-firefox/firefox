/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("History commands", () => {
  describe("in a Smart Window", () => {
    let sandbox;
    let openTab;

    beforeEach(() => {
      sandbox = sinon.createSandbox();
      openTab = sandbox.stub(win.FirefoxViewHandler, "openTab");
    });

    afterEach(() => {
      sandbox?.restore();
      sandbox = null;
    });

    it("opens the Firefox View history section from Show All History", () => {
      win.document.getElementById("Browser:ShowAllHistory").doCommand();

      Assert.ok(
        openTab.calledOnce,
        "FirefoxViewHandler.openTab should be called"
      );
      Assert.equal(
        openTab.firstCall.args[0],
        "history",
        "ShowAllHistory cmd in Smart Window should open Fx View history section"
      );
    });

    it("opens the Firefox View chats section from Chats History", () => {
      win.document.getElementById("Tools:ChatsHistory").doCommand();

      Assert.ok(
        openTab.calledOnce,
        "FirefoxViewHandler.openTab should be called"
      );
      Assert.equal(
        openTab.firstCall.args[0],
        "chats",
        "ChatsHistory cmd should open Fx View chats section"
      );
    });
  });

  describe("in a Classic Window", () => {
    it("opens the Library from Show All History", async () => {
      const libraryOpened = BrowserTestUtils.domWindowOpened(
        null,
        async libraryWin => {
          await BrowserTestUtils.waitForEvent(libraryWin, "load");
          return (
            libraryWin.document.documentURI ===
            "chrome://browser/content/places/places.xhtml"
          );
        }
      );

      document.getElementById("Browser:ShowAllHistory").doCommand();

      const libraryWin = await libraryOpened;
      Assert.ok(
        libraryWin,
        "ShowAllHistory cmd in Classic Window should still open the Library as before"
      );

      await BrowserTestUtils.closeWindow(libraryWin);
    });
  });
});
