/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const VISIBILITY_PREF = "browser.toolbars.bookmarks.visibility";

describe("Smart Window bookmarks toolbar", () => {
  useTelemetry();

  describe("with the toolbar shown on the new tab", () => {
    usePrefs([[VISIBILITY_PREF, "newtab"]]);

    it("shows the toolbar on the new tab and hides it elsewhere", async () => {
      const win = await openAIWindow();
      onTestFinished(() => BrowserTestUtils.closeWindow(win));
      const toolbar = win.document.getElementById("PersonalToolbar");

      await waitForAttribute(
        toolbar,
        "collapsed",
        () => !toolbar.collapsed,
        "Wait for the toolbar to show"
      );
      Assert.ok(
        !toolbar.collapsed,
        "Toolbar is shown on the Smart Window new tab"
      );

      // Navigating away from the new tab hides the toolbar again.
      BrowserTestUtils.startLoadingURIString(
        win.gBrowser.selectedBrowser,
        "https://example.com/"
      );
      await BrowserTestUtils.browserLoaded(
        win.gBrowser.selectedBrowser,
        false,
        "https://example.com/"
      );
      await waitForAttribute(
        toolbar,
        "collapsed",
        () => toolbar.collapsed,
        "Wait for the toolbar to hide"
      );
      Assert.ok(toolbar.collapsed, "Toolbar is hidden off the new tab");
    });

    it("records 'opened' when a bookmark is opened from the new tab", async () => {
      const bookmark = await PlacesUtils.bookmarks.insert({
        parentGuid: PlacesUtils.bookmarks.toolbarGuid,
        title: "Test Toolbar Bookmark",
        url: "https://example.com/",
      });
      onTestFinished(() => PlacesUtils.bookmarks.remove(bookmark));

      const win = await openAIWindow();
      onTestFinished(() => BrowserTestUtils.closeWindow(win));
      const toolbar = win.document.getElementById("PersonalToolbar");
      await waitForAttribute(
        toolbar,
        "collapsed",
        () => !toolbar.collapsed,
        "Wait for the toolbar to show"
      );

      const bookmarkSelector = `#PlacesToolbarItems toolbarbutton[label="Test Toolbar Bookmark"]`;
      await BrowserTestUtils.waitForMutationCondition(
        toolbar,
        {
          attributes: true,
          attributeFilter: ["label"],
          childList: true,
          subtree: true,
        },
        () => win.document.querySelector(bookmarkSelector)
      );
      const button = win.document.querySelector(bookmarkSelector);

      EventUtils.synthesizeMouseAtCenter(button, {}, win);

      await TestUtils.waitForCondition(
        () => (Glean.smartWindow.bookmarkbar.opened.testGetValue() ?? 0) >= 1,
        "smart_window.bookmarkbar 'opened' should be recorded"
      );
      Assert.greaterOrEqual(
        Glean.smartWindow.bookmarkbar.opened.testGetValue() ?? 0,
        1,
        "'opened' is recorded when opening a toolbar bookmark from the new tab"
      );
    });
  });

  describe("before first run is completed", () => {
    usePrefs([
      [VISIBILITY_PREF, "newtab"],
      ["browser.smartwindow.firstrun.hasCompleted", false],
    ]);

    it("does not show the toolbar on the firstrun page", async () => {
      const win = await openAIWindow({ waitForTabURL: FIRSTRUN_URL });
      onTestFinished(() => BrowserTestUtils.closeWindow(win));
      const toolbar = win.document.getElementById("PersonalToolbar");

      // The location change applies the toolbar visibility right before it marks
      // the window as showing first run.
      const root = win.document.documentElement;
      await waitForAttribute(
        root,
        "aiwindow-first-run",
        () => root.hasAttribute("aiwindow-first-run"),
        "Wait for the window to show first run"
      );

      Assert.ok(
        toolbar.collapsed,
        "Bookmarks toolbar should not show on the Smart Window firstrun page"
      );
    });
  });

  describe("with the toolbar always shown", () => {
    usePrefs([[VISIBILITY_PREF, "always"]]);

    it("does not record 'opened' when the setting is not 'newtab'", async () => {
      const bookmark = await PlacesUtils.bookmarks.insert({
        parentGuid: PlacesUtils.bookmarks.toolbarGuid,
        title: "Test Toolbar Bookmark",
        url: "https://example.com/",
      });
      onTestFinished(() => PlacesUtils.bookmarks.remove(bookmark));

      const win = await openAIWindow();
      onTestFinished(() => BrowserTestUtils.closeWindow(win));
      const toolbar = win.document.getElementById("PersonalToolbar");
      await waitForAttribute(
        toolbar,
        "collapsed",
        () => !toolbar.collapsed,
        "Wait for the toolbar to show"
      );

      const bookmarkSelector = `#PlacesToolbarItems toolbarbutton[label="Test Toolbar Bookmark"]`;
      await BrowserTestUtils.waitForMutationCondition(
        toolbar,
        {
          attributes: true,
          attributeFilter: ["label"],
          childList: true,
          subtree: true,
        },
        () => win.document.querySelector(bookmarkSelector)
      );
      const button = win.document.querySelector(bookmarkSelector);

      // Opening the bookmark navigates the tab; awaiting the load guarantees
      // onCommand has run before we assert nothing was recorded.
      const loaded = BrowserTestUtils.browserLoaded(
        win.gBrowser.selectedBrowser,
        false,
        "https://example.com/"
      );
      EventUtils.synthesizeMouseAtCenter(button, {}, win);
      await loaded;

      Assert.equal(
        Glean.smartWindow.bookmarkbar.opened.testGetValue() ?? 0,
        0,
        "'opened' is not recorded when the toolbar is in 'always' mode"
      );
    });
  });
});
