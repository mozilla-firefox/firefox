/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Drives delete the way a reader does: click the trash button, confirm in the
// dialog, and check that the page and its conversation are actually gone from
// both databases and that the tab is sent home. The store-level tests in
// test_AITabDelete.js cover the SQL; this covers the wiring between the
// component, the actor pair and the two stores.
//
// Everything runs in a real Smart Window, shared through useSharedAIWindow()
// from head-common.js. Setting browser.smartwindow.enabled on an ordinary window is
// not enough: the tab reconciliation swaps the tab out from under a running
// content task, and the home page load hands off to about:newtab.

const { AIStorage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AIStorage.sys.mjs"
);
const { ConversationStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ConversationStore.sys.mjs"
);

const AITAB_PREF = "browser.smartwindow.aitab.enabled";
const CONV_ID = "conv-delete-flow";
const SLUG = "delete_flow";
const PAGE_URL = `about:smartpage?page=${SLUG}`;
const BYSTANDER_SLUG = "bystander_page";

useFilePrefs([[AITAB_PREF, true]]);

const tabs = useTabs();

describe("AI Tab page actions", () => {
  useMockEngine();

  beforeEach(seedPage);

  afterEach(async () => {
    await AITabStore.deleteBySlug(SLUG);
    await AITabStore.deleteBySlug(BYSTANDER_SLUG);
    await ConversationStore.deleteConversationById(CONV_ID);
  });

  describe("in a page tab of the shared window", () => {
    const page = useSharedAIWindow();
    let browser;

    beforeEach(async () => {
      browser = null;
      browser = await openSeededPage(page.win);
    });

    describe("from the delete dialog", () => {
      let dialogWindow;

      beforeEach(async () => {
        dialogWindow = null;
        await pressDeleteButton(browser);
        dialogWindow = await waitForDeleteDialog(browser);
      });

      afterEach(() => {
        page.win.gBrowser.getTabDialogBox(browser).abortAllDialogs();
      });

      it("keeps the page and its conversation when cancelled", async () => {
        const replied = SpecialPowers.spawn(browser, [], async () => {
          const aitabPage = content.document.querySelector("aitab-page");
          const { detail } = await ContentTaskUtils.waitForEvent(
            aitabPage,
            "AITab:DeletePage:Response"
          );
          Assert.ok(
            detail.cancelled,
            "The page hears the delete was cancelled"
          );
          Assert.equal(
            aitabPage.wrappedJSObject.status,
            "ready",
            "Cancelling leaves the page showing"
          );
        });

        await answerDeleteDialog(browser, { confirm: false });
        await replied;

        Assert.ok(
          await AITabStore.getBySlug(SLUG),
          "Cancelling leaves the page in place"
        );
        Assert.ok(
          await ConversationStore.findConversationById(CONV_ID),
          "Cancelling leaves the conversation in place"
        );
        Assert.equal(
          browser.currentURI.spec,
          PAGE_URL,
          "Cancelling does not navigate away"
        );
      });

      it("deletes the page and its conversation and sends the tab home when confirmed", async () => {
        Assert.ok(
          await AITabStore.getBySlug(SLUG),
          "The page exists to begin with"
        );
        Assert.ok(
          await ConversationStore.findConversationById(CONV_ID),
          "The conversation exists to begin with"
        );
        const navigated = BrowserTestUtils.browserLoaded(
          browser,
          false,
          AIWINDOW_URL
        );

        await answerDeleteDialog(browser, { confirm: true });

        await TestUtils.waitForCondition(
          async () => !(await AITabStore.getBySlug(SLUG)),
          "The page is deleted from the page store"
        );
        Assert.equal(
          await ConversationStore.findConversationById(CONV_ID),
          null,
          "The conversation that produced the page is deleted too"
        );

        await navigated;
        Assert.equal(
          browser.currentURI.spec,
          AIWINDOW_URL,
          "The tab is sent back to the Smart Window home page"
        );
      });

      it("is not scaled by the page's zoom", async () => {
        const chromeScale = page.win.devicePixelRatio;
        page.win.ZoomManager.setZoomForBrowser(browser, 2);
        onTestFinished(() =>
          page.win.ZoomManager.setZoomForBrowser(browser, 1)
        );

        await SpecialPowers.spawn(browser, [chromeScale], async scale => {
          await ContentTaskUtils.waitForCondition(
            () => content.devicePixelRatio > scale,
            "The page is zoomed in"
          );
        });
        Assert.equal(
          dialogWindow.devicePixelRatio,
          chromeScale,
          "The dialog keeps the browser's own scale"
        );
      });

      it("focuses Cancel and offers Delete as the destructive action", () => {
        const { document } = dialogWindow;
        Assert.equal(
          document.activeElement,
          document.querySelector(".aitab-delete-cancel"),
          "Cancel has focus, so Enter keeps the page"
        );
        Assert.equal(
          document.querySelector(".aitab-delete-confirm").type,
          "destructive",
          "Delete is styled as a destructive action"
        );
      });

      it("tells screen readers what it is asking", async () => {
        const { document } = dialogWindow;
        const accService = Cc["@mozilla.org/accessibilityService;1"].getService(
          Ci.nsIAccessibilityService
        );
        let accessible;
        await TestUtils.waitForCondition(() => {
          accessible = accService.getAccessibleFor(document);
          return accessible?.name && accessible.description;
        }, "The dialog has an accessible name and description");

        Assert.equal(
          accessible.role,
          Ci.nsIAccessibleRole.ROLE_DIALOG,
          "It is exposed as a dialog"
        );
        Assert.equal(
          accessible.name,
          document.querySelector("h2").textContent,
          "Its name is the question"
        );
        Assert.equal(
          accessible.description.trim(),
          document.querySelector("p").textContent,
          "Its description says what deleting removes"
        );
      });

      it("shows no focus ring on Cancel when asked with the mouse", () => {
        const cancelButton = dialogWindow.document.querySelector(
          ".aitab-delete-cancel"
        );

        Assert.ok(
          !cancelButton.buttonEl.matches(":focus-visible"),
          "A mouse user sees no focus ring"
        );
      });
    });

    it("shows a focus ring on Cancel when asked from the keyboard", async () => {
      await pressDeleteButton(browser, { keyboard: true });
      onTestFinished(() =>
        page.win.gBrowser.getTabDialogBox(browser).abortAllDialogs()
      );

      const dialogWindow = await waitForDeleteDialog(browser);

      const cancelButton = dialogWindow.document.querySelector(
        ".aitab-delete-cancel"
      );
      Assert.ok(
        cancelButton.buttonEl.matches(":focus-visible"),
        "A keyboard user sees where focus landed"
      );
    });

    describe("when the trash button is pressed twice", () => {
      const sandbox = useSandbox();

      it("still shows a failed delete", async () => {
        sandbox
          .stub(AITabStore, "deleteBySlug")
          .rejects(new Error("simulated store failure"));
        await pressDeleteButton(browser, { keyboard: true, times: 2 });

        await answerDeleteDialog(browser, { confirm: true });

        await SpecialPowers.spawn(browser, [], async () => {
          const aitabPage = content.document.querySelector("aitab-page");
          await ContentTaskUtils.waitForCondition(
            () => aitabPage.wrappedJSObject.status == "error",
            "The failed delete shows the error state"
          );
        });
      });
    });

    describe("when new tabs do not focus the smartbar", () => {
      usePrefs([["browser.smartwindow.newtab.focusSmartbar", false]]);

      it("focuses the smartbar once a delete sends the tab home", async () => {
        const navigated = BrowserTestUtils.browserLoaded(
          browser,
          false,
          AIWINDOW_URL
        );
        await deletePageThroughActor(browser);
        await navigated;

        await SpecialPowers.spawn(browser, [], async () => {
          await ContentTaskUtils.waitForCondition(
            () =>
              content.document.querySelector("ai-window")?.smartbar?.focused,
            "Smartbar receives focus when returning home after deleting a page"
          );
        });
      });
    });

    describe("with the ai: scheme enabled", () => {
      let prefsPushed = false;

      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["network.ai-scheme.enabled", true]],
        });
        prefsPushed = true;
      });

      afterEach(async () => {
        if (prefsPushed) {
          prefsPushed = false;
          await SpecialPowers.popPrefEnv();
        }
      });

      it("clears the ai: origin of the deleted page", async () => {
        await AIStorage.put(
          SLUG,
          "/index.aitab",
          "{}",
          "application/vnd.mozilla.aitab+json"
        );
        const result = await deletePageThroughActor(browser);
        Assert.ok(result.success, "The delete reports success");

        const channel = NetUtil.newChannel({
          uri: `ai://${SLUG}/`,
          loadUsingSystemPrincipal: true,
        });
        const status = await new Promise(resolve =>
          NetUtil.asyncFetch(channel, (stream, aStatus) => resolve(aStatus))
        );
        Assert.ok(
          !Components.isSuccessCode(status),
          "The ai: origin of the deleted page is empty"
        );
      });
    });

    describe("with history", () => {
      beforeEach(async () => {
        await PlacesUtils.history.clear();
      });

      afterEach(async () => {
        await PlacesUtils.history.clear();
      });

      it("removes only the deleted page from history", async () => {
        const bystanderURL = `about:smartpage?page=${BYSTANDER_SLUG}`;
        await PlacesTestUtils.addVisits([PAGE_URL, bystanderURL]);
        const result = await deletePageThroughActor(browser);

        Assert.ok(result.success, "The delete reports success");
        Assert.ok(
          !(await PlacesUtils.history.hasVisits(PAGE_URL)),
          "The deleted page is removed from history"
        );
        Assert.ok(
          await PlacesUtils.history.hasVisits(bystanderURL),
          "History for a different generated page is kept"
        );
      });
    });

    it("deletes the page the tab shows, not one named by content", async () => {
      // The parent reads the page name from the tab's own URL, so a name
      // supplied by the child is ignored. Without that, a compromised content
      // process could aim a delete at a page the user is not looking at.
      await AITabStore.create({
        convId: "conv-bystander",
        slug: BYSTANDER_SLUG,
        title: "Not the open page",
      });
      const result = await deletePageThroughActor(browser, {
        pageName: BYSTANDER_SLUG,
      });

      Assert.ok(result.success, "The delete reports success");
      Assert.equal(
        await AITabStore.getBySlug(SLUG),
        null,
        "The page the tab is actually showing is the one deleted"
      );
      Assert.ok(
        await AITabStore.getBySlug(BYSTANDER_SLUG),
        "The page named by content is untouched"
      );
    });

    describe("opening a link", () => {
      const ALLOWED = "https://example.com/allowed";

      // A link's href comes from the model, so this check is what keeps model
      // output from becoming a document: without it, data: renders
      // model-supplied markup in a tab of its own. Nothing below AITabParent
      // checks the scheme.
      it("refuses an about: link", async () => {
        await assertLinkRefused(browser, "about:robots", ALLOWED);
      });

      it("refuses a javascript: link", async () => {
        await assertLinkRefused(browser, "javascript:alert(1)", ALLOWED);
      });

      it("refuses a data: link", async () => {
        await assertLinkRefused(browser, "data:text/html,x", ALLOWED);
      });

      it("refuses a file: link", async () => {
        await assertLinkRefused(browser, "file:///etc/passwd", ALLOWED);
      });
    });
  });

  // Closing the window is the scenario under test, so it cannot be the shared
  // one.
  describe("when the page's window closes midway through a delete", () => {
    const sandbox = useSandbox();
    let pageWin;
    let releaseDelete;

    beforeEach(async () => {
      await PlacesUtils.history.clear();
    });

    afterEach(async () => {
      if (pageWin && !pageWin.closed) {
        await BrowserTestUtils.closeWindow(pageWin);
      }
      releaseDelete?.();
      pageWin = null;
      releaseDelete = null;
      await PlacesUtils.history.clear();
    });

    it("still removes the page from history", async () => {
      await PlacesTestUtils.addVisits([PAGE_URL]);
      const { promise: stalled, resolve } = Promise.withResolvers();
      releaseDelete = resolve;
      const conversationDelete = sandbox
        .stub(ConversationStore, "deleteConversationById")
        .returns(stalled);
      pageWin = await openAIWindow();
      const browser = await openSeededPage(pageWin);
      const deleting = deletePageThroughActor(browser);
      await TestUtils.waitForCondition(
        () => conversationDelete.called,
        "The delete reaches the conversation store"
      );

      await BrowserTestUtils.closeWindow(pageWin);
      releaseDelete();

      const result = await deleting;
      Assert.ok(result.success, "The delete still reports success");
      Assert.ok(
        !(await PlacesUtils.history.hasVisits(PAGE_URL)),
        "The page is removed from history even though its tab closed"
      );
    });
  });
});

/**
 * Recreates the stored page and its conversation from scratch. Leaving a
 * previous test's rows behind makes create() throw, which would turn one
 * failure into several.
 */
async function seedPage() {
  await AITabStore.deleteBySlug(SLUG);
  await ConversationStore.deleteConversationById(CONV_ID);
  await ConversationStore.updateConversation(
    new Conversation({ id: CONV_ID, feature: "aitab" })
  );
  await AITabStore.create({
    convId: "conv-delete-flow-chat",
    toolConvId: CONV_ID,
    slug: SLUG,
    title: "Delete me",
  });
}

/**
 * Opens the seeded page in the window's selected tab.
 *
 * The selected tab, already on the Smart Window home, is navigated rather than
 * a new one opened: a new tab starts at about:blank, which Smart Window's
 * reconciliation redirects to the AI Window home, tearing down the page
 * mid-test.
 *
 * @param {ChromeWindow} targetWin - Smart Window to open the page in.
 * @returns {Promise<MozBrowser>} The browser showing the page.
 */
async function openSeededPage(targetWin) {
  const browser = targetWin.gBrowser.selectedBrowser;
  BrowserTestUtils.startLoadingURIString(browser, PAGE_URL);
  await BrowserTestUtils.browserLoaded(browser, false, PAGE_URL);
  return browser;
}

/**
 * Renders the page config and presses the trash button.
 *
 * @param {MozBrowser} browser
 * @param {object} [options]
 * @param {boolean} [options.keyboard] - Whether to press Enter on the focused
 *   button rather than click it.
 * @param {number} [options.times] - How many times to press it, all before the
 *   parent can answer the first.
 */
function pressDeleteButton(browser, { keyboard = false, times = 1 } = {}) {
  return SpecialPowers.spawn(
    browser,
    [PAGE_CONFIG, keyboard, times],
    async (config, useKeyboard, presses) => {
      await content.customElements.whenDefined("aitab-page");
      const page = content.document.querySelector("aitab-page");

      await ContentTaskUtils.waitForCondition(
        () => page.wrappedJSObject.status != "loading",
        "The page finishes its lookup"
      );

      page.wrappedJSObject.page = Cu.cloneInto(config, content);
      page.wrappedJSObject.status = "ready";
      await page.updateComplete;

      const header = page.shadowRoot.querySelector("aitab-header");
      Assert.ok(header, "The header renders");
      await header.updateComplete;

      const actions = header.shadowRoot.querySelector("aitab-page-actions");
      Assert.ok(actions, "The actions render inside the header");
      await actions.updateComplete;

      const deleteButton = actions.shadowRoot.querySelector(
        ".aitab-action-delete"
      );
      Assert.ok(deleteButton, "The delete button is present");

      // Each moz-button schedules its own first render, so awaiting the
      // parent's updateComplete is not enough: without this the button is still
      // 0x0 and a synthesized click lands on nothing.
      await deleteButton.wrappedJSObject.updateComplete;
      Assert.greater(
        deleteButton.getBoundingClientRect().width,
        0,
        "The delete button has a hit area, so a real click can reach it"
      );

      if (useKeyboard) {
        deleteButton.focus();
      }
      for (let i = 0; i < presses; i++) {
        if (useKeyboard) {
          EventUtils.synthesizeKey("KEY_Enter", {}, content);
        } else {
          EventUtils.synthesizeMouseAtCenter(deleteButton, {}, content);
        }
      }
    }
  );
}

/**
 * Asks the page to open a refused link followed by an allowed one, and checks
 * that only the allowed one opened a tab.
 *
 * The allowed link is sent last and waited on. Messages are handled in order,
 * so once its tab exists the refused one has been processed too, which avoids
 * waiting an arbitrary amount of time for something not to happen.
 *
 * @param {MozBrowser} browser - Browser showing the page.
 * @param {string} refusedURL - Link that must not open a tab.
 * @param {string} allowedURL - http(s) link that opens a tab.
 */
async function assertLinkRefused(browser, refusedURL, allowedURL) {
  const tabsBefore = countTabs();

  await SpecialPowers.spawn(browser, [[refusedURL, allowedURL]], async urls => {
    const page = content.document.querySelector("aitab-page");
    for (const url of urls) {
      page.dispatchEvent(
        new content.CustomEvent("AITab:OpenLink", {
          bubbles: true,
          detail: Cu.cloneInto({ url }, content),
        })
      );
    }
  });

  tabs.track(
    await TestUtils.waitForCondition(
      () => findTabShowing(allowedURL),
      "The allowed link opens a tab"
    )
  );
  Assert.equal(
    countTabs(),
    tabsBefore + 1,
    `Only the http(s) link opened a tab, not ${refusedURL}`
  );
}

/**
 * Finds the tab showing `url` in any window, or null.
 *
 * Every window is searched because the link is opened by openWebLinkIn()
 * against topChromeWindow, and the chip asks for preferSwitchToTab, which lets
 * switchToTabHavingURI() reuse a tab in another window rather than open one.
 *
 * @param {string} url
 * @returns {?object} The tab showing url.
 */
function findTabShowing(url) {
  for (const browserWin of Services.wm.getEnumerator("navigator:browser")) {
    const tab = browserWin.gBrowser?.tabs.find(
      t => t.linkedBrowser?.currentURI?.spec == url
    );
    if (tab) {
      return tab;
    }
  }
  return null;
}

/**
 * Counts open tabs across every window, for the same reason findTabShowing
 * searches them all: a link may open in a window other than the one under
 * test.
 *
 * @returns {number}
 */
function countTabs() {
  let total = 0;
  for (const browserWin of Services.wm.getEnumerator("navigator:browser")) {
    total += browserWin.gBrowser?.tabs.length ?? 0;
  }
  return total;
}
