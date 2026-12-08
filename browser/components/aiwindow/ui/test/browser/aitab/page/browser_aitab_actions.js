/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Drives delete the way a reader does: click the trash button, confirm in the
// dialog, and check that the page and its conversation are actually gone from
// both databases and that the tab is sent home. The store-level tests in
// test_AITabDelete.js cover the SQL; this covers the wiring between the
// component, the actor pair and the two stores.
//
// Everything runs in a real Smart Window, shared through openSharedAIWindow()
// from head.js. Setting browser.smartwindow.enabled on an ordinary window is
// not enough: the tab reconciliation swaps the tab out from under a running
// content task, and the home page load hands off to about:newtab.

const { AIStorage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AIStorage.sys.mjs"
);
const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
);
const { ConversationStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ConversationStore.sys.mjs"
);
const { Conversation } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs"
);
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

// AIWINDOW_URL, openAIWindow, openSharedAIWindow and openOnlyAIWindowTab come
// from head.js.

const AITAB_PREF = "browser.smartwindow.aitab.enabled";
const CONV_ID = "conv-delete-flow";
const SLUG = "delete_flow";
const PAGE_URL = `about:smartpage?page=${SLUG}`;
const BYSTANDER_SLUG = "bystander_page";

let gMockEngineManager;
let win;

add_setup(async function () {
  gMockEngineManager = new MockEngineManager();
  registerCleanupFunction(() => gMockEngineManager.cleanupMocks());
  await SpecialPowers.pushPrefEnv({ set: [[AITAB_PREF, true]] });
  win = await openSharedAIWindow();
});

describe("AI Tab page actions", () => {
  beforeEach(seedPage);

  afterEach(async () => {
    await AITabStore.deleteBySlug(SLUG);
    await AITabStore.deleteBySlug(BYSTANDER_SLUG);
    await ConversationStore.deleteConversationById(CONV_ID);
  });

  describe("in a page tab of the shared window", () => {
    let browser;

    beforeEach(async () => {
      browser = null;
      await openOnlyAIWindowTab(win);
      browser = await openSeededPage(win);
    });

    describe("from the delete dialog", () => {
      beforeEach(() => openDeleteDialog(browser));

      it("keeps the page and its conversation when cancelled", async () => {
        await SpecialPowers.spawn(browser, [], async () => {
          const actions = content.document
            .querySelector("aitab-page")
            .shadowRoot.querySelector("aitab-header")
            .shadowRoot.querySelector("aitab-page-actions");

          const cancelButton = actions.shadowRoot.querySelector(
            ".aitab-delete-cancel"
          );
          Assert.ok(cancelButton, "The dialog offers a way out");

          EventUtils.synthesizeMouseAtCenter(cancelButton, {}, content);
          await ContentTaskUtils.waitForCondition(
            () => !actions.shadowRoot.querySelector("dialog[open]"),
            "The dialog closes"
          );
        });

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

        await SpecialPowers.spawn(browser, [], async () => {
          const actions = content.document
            .querySelector("aitab-page")
            .shadowRoot.querySelector("aitab-header")
            .shadowRoot.querySelector("aitab-page-actions");

          const confirmButton = actions.shadowRoot.querySelector(
            ".aitab-delete-confirm"
          );
          Assert.ok(
            confirmButton,
            "The dialog offers a destructive confirm button"
          );
          EventUtils.synthesizeMouseAtCenter(confirmButton, {}, content);
        });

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
    });

    describe("when new tabs do not focus the smartbar", () => {
      let prefsPushed = false;

      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["browser.smartwindow.newtab.focusSmartbar", false]],
        });
        prefsPushed = true;
      });

      afterEach(async () => {
        if (prefsPushed) {
          prefsPushed = false;
          await SpecialPowers.popPrefEnv();
        }
      });

      it("focuses the smartbar once a delete sends the tab home", async () => {
        const navigated = BrowserTestUtils.browserLoaded(
          browser,
          false,
          AIWINDOW_URL
        );
        const actor =
          browser.browsingContext.currentWindowGlobal.getActor("AITab");

        await actor.receiveMessage({ name: "AITab:DeletePage" });
        await navigated;

        await SpecialPowers.spawn(browser, [], async () => {
          await ContentTaskUtils.waitForCondition(
            () =>
              content.document
                .querySelector("ai-window")
                ?.shadowRoot?.querySelector("#ai-window-smartbar")?.focused,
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
        const actor =
          browser.browsingContext.currentWindowGlobal.getActor("AITab");

        const result = await actor.receiveMessage({
          name: "AITab:DeletePage",
        });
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
        const actor =
          browser.browsingContext.currentWindowGlobal.getActor("AITab");

        const result = await actor.receiveMessage({
          name: "AITab:DeletePage",
        });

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
      const actor =
        browser.browsingContext.currentWindowGlobal.getActor("AITab");

      const result = await actor.receiveMessage({
        name: "AITab:DeletePage",
        data: { pageName: BYSTANDER_SLUG },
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

      afterEach(() => {
        const tab = findTabShowing(ALLOWED);
        if (tab) {
          BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
        }
      });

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
    let pageWin;
    let sandbox;
    let releaseDelete;

    beforeEach(async () => {
      pageWin = null;
      sandbox = null;
      releaseDelete = null;
      await PlacesUtils.history.clear();
    });

    afterEach(async () => {
      if (pageWin && !pageWin.closed) {
        await BrowserTestUtils.closeWindow(pageWin);
      }
      releaseDelete?.();
      sandbox?.restore();
      await PlacesUtils.history.clear();
    });

    it("still removes the page from history", async () => {
      await PlacesTestUtils.addVisits([PAGE_URL]);
      sandbox = sinon.createSandbox();
      const { promise: stalled, resolve } = Promise.withResolvers();
      releaseDelete = resolve;
      const conversationDelete = sandbox
        .stub(ConversationStore, "deleteConversationById")
        .returns(stalled);
      pageWin = await openAIWindow();
      const browser = await openSeededPage(pageWin);
      const actor =
        browser.browsingContext.currentWindowGlobal.getActor("AITab");

      const deleting = actor.receiveMessage({ name: "AITab:DeletePage" });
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
 * Renders the page config and clicks the trash button, leaving the
 * confirmation dialog open.
 *
 * @param {MozBrowser} browser
 */
function openDeleteDialog(browser) {
  return SpecialPowers.spawn(browser, [PAGE_CONFIG], async config => {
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
    Assert.ok(
      !actions.shadowRoot.querySelector("dialog[open]"),
      "No dialog is showing before the button is clicked"
    );

    // Each moz-button schedules its own first render, so awaiting the
    // parent's updateComplete is not enough: without this the button is still
    // 0x0 and a synthesized click lands on nothing.
    await deleteButton.wrappedJSObject.updateComplete;
    Assert.greater(
      deleteButton.getBoundingClientRect().width,
      0,
      "The delete button has a hit area, so a real click can reach it"
    );

    EventUtils.synthesizeMouseAtCenter(deleteButton, {}, content);
    await ContentTaskUtils.waitForCondition(
      () => actions.shadowRoot?.querySelector("dialog[open]"),
      "The confirmation dialog opens"
    );
  });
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

  await TestUtils.waitForCondition(
    () => findTabShowing(allowedURL),
    "The allowed link opens a tab"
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
