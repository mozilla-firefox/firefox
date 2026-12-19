/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
);

const VISIBLE_PREF = "browser.smartwindow.actionsToolbar.visible";

useFilePrefs([["browser.toolbars.bookmarks.visibility", "always"]]);

describe("Smart actions toolbar hiding", () => {
  const page = useToolbarWindow();
  const sandbox = useSandbox();

  beforeEach(async () => {
    await loadInTab(page.tab, newPageUrl());
    await waitForSuggestButton(page.win);
  });

  it("shows the suggestions toolbar below the bookmarks toolbar", () => {
    const doc = page.win.document;
    const bookmarks = doc.getElementById("PersonalToolbar");
    const bar = doc.getElementById(TOOLBAR_ID);

    Assert.ok(BrowserTestUtils.isVisible(bookmarks), "Bookmarks are visible");
    Assert.greaterOrEqual(
      bar.getBoundingClientRect().top,
      bookmarks.getBoundingClientRect().bottom,
      "The suggestions toolbar follows the bookmarks toolbar"
    );
  });

  it("hides in a Classic window", async () => {
    AIWindow.toggleAIWindow(page.win, false);
    Assert.ok(!isToolbarShown(page.win), "Hidden after switching to Classic");
    const update = sandbox.spy(SmartActionsToolbar, "update");
    await loadInTab(page.tab, OTHER_URL);
    Assert.ok(!isToolbarShown(page.win), "Stays hidden on another page");
    Assert.ok(update.notCalled, "Classic windows don't follow navigation");

    AIWindow.toggleAIWindow(page.win, true);
    await waitForSuggestButton(page.win);
  });

  it("hides in customize mode", async () => {
    const { gCustomizeMode, gNavToolbox } = page.win;
    const toolbar = page.win.document.getElementById(TOOLBAR_ID);
    const ready = BrowserTestUtils.waitForEvent(
      gNavToolbox,
      "customizationready"
    );
    gCustomizeMode.enter();
    await ready;
    Assert.ok(BrowserTestUtils.isHidden(toolbar), "Hidden while customizing");

    const done = BrowserTestUtils.waitForEvent(
      gNavToolbox,
      "aftercustomization"
    );
    gCustomizeMode.exit();
    await done;
    Assert.ok(BrowserTestUtils.isVisible(toolbar), "Shows again afterwards");
  });

  it("hides on the full-page assistant", async () => {
    await loadInTab(page.tab, AIWINDOW_URL);
    Assert.ok(!isToolbarShown(page.win), "Hidden on the full-page assistant");
  });

  describe("without Terms of Use consent", () => {
    usePrefs({ clear: [[CONSENT_PREF]] });

    it("hides without Terms of Use consent", async () => {
      await loadInTab(page.tab, OTHER_URL);
      Assert.ok(!isToolbarShown(page.win), "Hidden without consent");
    });
  });

  it("hides while its pref is off", async () => {
    await SpecialPowers.pushPrefEnv({ set: [[TOOLBAR_PREF, false]] });
    Assert.ok(!isToolbarShown(page.win), "Hidden when the pref is turned off");
    const update = sandbox.spy(SmartActionsToolbar, "update");
    await loadInTab(page.tab, OTHER_URL);
    Assert.ok(update.notCalled, "Doesn't follow navigation while off");
    await SpecialPowers.popPrefEnv();
    await waitForSuggestButton(page.win);
  });

  it("hides in every window while set to never show", async () => {
    const other = await openAIWindow();
    onTestFinished(() => BrowserTestUtils.closeWindow(other));
    await loadInTab(other.gBrowser.selectedTab, newPageUrl());
    await waitForSuggestButton(other);

    await SpecialPowers.pushPrefEnv({ set: [[VISIBLE_PREF, false]] });
    Assert.ok(!isToolbarShown(page.win), "Hidden in this window");
    Assert.ok(!isToolbarShown(other), "Hidden in the other window");
    const update = sandbox.spy(SmartActionsToolbar, "update");
    await loadInTab(page.tab, OTHER_URL);
    Assert.ok(update.notCalled, "Doesn't follow navigation while hidden");

    await SpecialPowers.popPrefEnv();
    await waitForSuggestButton(page.win);
  });

  it("hides while Smart Window is disabled", async () => {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.enabled", false]],
    });
    Assert.ok(
      !isToolbarShown(page.win),
      "Hidden when Smart Window is disabled"
    );
    await SpecialPowers.popPrefEnv();
    // Disabling switched the window to Classic.
    AIWindow.toggleAIWindow(page.win, true);
    await waitForSuggestButton(page.win);
  });
});
