/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { DigestManager } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs"
);
const { DIGEST_DISMISSED, DIGEST_HIGHLIGHT_CLEARED, DigestActivity } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/modules/DigestActivity.sys.mjs"
  );
const { DIGEST_STATUS, DIGEST_SCHEDULE_TYPE } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestConstants.sys.mjs"
);

const PROMPTS_PAGE =
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/starters/test_smartwindow_prompts_page.html";

/**
 * @param {Array<object>} prompts
 * @returns {Promise<{tab: MozTabbrowserTab, el: HTMLElement}>}
 */
async function openPromptsPage(prompts) {
  const tab = await gTabs.open(PROMPTS_PAGE);
  const doc = tab.linkedBrowser.contentDocument;
  await tab.linkedBrowser.contentWindow.customElements.whenDefined(
    "smartwindow-prompts"
  );
  const el = doc.createElement("smartwindow-prompts");
  el.mode = "fullpage";
  el.prompts = prompts;
  doc.body.appendChild(el);
  await el.updateComplete;
  const digestEl = el.shadowRoot.querySelector("smartwindow-digest-prompt");
  await digestEl?.updateComplete;
  return { tab, el };
}

function isHighlighted(digestEl) {
  return digestEl
    .querySelector(".sw-prompt-button")
    .classList.contains("sw-digest-highlighted");
}

const gTabs = useTabs();

// A cleared highlight lasts the session, so each test gets its own digest id.
let gDigestId;

function digestPrompt(overrides = {}) {
  return {
    title: "Morning News",
    type: "digest",
    id: gDigestId,
    highlightExpiresAt: 0,
    ...overrides,
  };
}

/**
 * Opens the test page with a single digest pill in a prompts row.
 *
 * @param {object} [overrides] - Overrides for the digest prompt
 * @returns {Promise<{tab: MozTabbrowserTab, el: HTMLElement, digestEl: HTMLElement}>}
 */
async function renderDigestPrompt(overrides) {
  const { tab, el } = await openPromptsPage([digestPrompt(overrides)]);
  const digestEl = el.shadowRoot.querySelector("smartwindow-digest-prompt");
  return { tab, el, digestEl };
}

/**
 * Hovers a digest pill to reveal its dismiss button, then clicks it.
 *
 * @param {MozTabbrowserTab} tab
 * @param {HTMLElement} digestEl
 */
async function clickDismissButton(tab, digestEl) {
  const win = tab.linkedBrowser.contentWindow;
  const dismiss = digestEl.querySelector(".sw-prompt-dismiss");
  EventUtils.synthesizeMouseAtCenter(digestEl, { type: "mousemove" }, win);
  await waitForDismissOpacity(dismiss, "1");
  await waitForRenderedWidth(dismiss);
  EventUtils.synthesizeMouseAtCenter(dismiss, {}, win);
}

/**
 * Waits for the dismiss button's opacity transition.
 *
 * @param {HTMLElement} button
 * @param {string} opacity
 */
async function waitForDismissOpacity(button, opacity) {
  await Promise.all(
    button
      .getAnimations()
      .filter(animation => animation.transitionProperty === "opacity")
      .map(animation => animation.finished)
  );
  Assert.equal(
    button.documentGlobal.getComputedStyle(button).opacity,
    opacity,
    "The dismiss button has the expected opacity"
  );
}

/**
 * Saves a digest, for tests where the pill reads it back from DigestManager.
 *
 * @param {object} [options]
 * @param {boolean} [options.enabled] - Save it enabled, not suggested.
 * @returns {Promise<object>} The saved digest.
 */
function storeDigest({ enabled = false } = {}) {
  return DigestManager.createDigest(
    {
      memory_id: "mem.test",
      title: "Morning News",
      description: "News from this morning.",
      schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
    },
    { enableNow: enabled }
  );
}

/**
 * Right-clicks a digest pill and waits for its menu.
 *
 * @param {MozTabbrowserTab} tab
 * @param {HTMLElement} digestEl
 * @param {object} [eventOptions] - Extra options for the contextmenu event.
 * @returns {Promise<HTMLElement[]>} The menu's items.
 */
async function openMenu(tab, digestEl, eventOptions = {}) {
  const shown = BrowserTestUtils.waitForEvent(
    digestEl,
    "shown",
    false,
    e => e.target.localName == "smartwindow-panel-list"
  );
  EventUtils.synthesizeMouseAtCenter(
    digestEl.querySelector(".sw-prompt-button"),
    { type: "contextmenu", ...eventOptions },
    tab.linkedBrowser.contentWindow
  );
  await shown;
  return [
    ...digestEl
      .querySelector("smartwindow-panel-list")
      .shadowRoot.querySelectorAll("panel-item"),
  ];
}

/**
 * Opens a digest pill's menu and clicks one of its items.
 *
 * @param {MozTabbrowserTab} tab
 * @param {HTMLElement} digestEl
 * @param {string} id - The item's ID, such as "edit".
 */
async function chooseMenuItem(tab, digestEl, id) {
  const item = (await openMenu(tab, digestEl)).find(i => i.itemId === id);
  EventUtils.synthesizeMouseAtCenter(item, {}, tab.linkedBrowser.contentWindow);
}

// The delete modal holds its dialog in a smartwindow-confirmation-modal.
function dialogOf(modal) {
  return modal.shadowRoot.querySelector("dialog") ?? modal.modal?.dialog;
}

/**
 * Waits for a modal to be added to the page and open.
 *
 * @param {MozTabbrowserTab} tab
 * @param {string} localName - The modal's element name.
 * @returns {Promise<HTMLElement>} The modal.
 */
async function openedModal(tab, localName) {
  const doc = tab.linkedBrowser.contentDocument;
  const modal = await waitForChange(
    doc.body,
    () => doc.querySelector(localName),
    `${localName} is added to the page`
  );
  await modal.updateComplete;
  await modal.modal?.updateComplete;
  const dialog = dialogOf(modal);
  await waitForAttribute(
    dialog,
    "open",
    () => dialog.open,
    `${localName} opens`
  );
  return modal;
}

describe("smartwindow-digest-prompt", () => {
  let tab, el, digestEl;
  const sandbox = useSandbox();

  beforeEach(() => {
    gDigestId = `catch-up-${Services.uuid.generateUUID()}`;
  });

  it("should render as a prompt button in the row", async () => {
    ({ tab, el, digestEl } = await renderDigestPrompt());

    Assert.ok(
      el.shadowRoot.querySelector(".sw-prompt-button"),
      "The digest pill should be found as a prompt button in the row"
    );
  });

  it("should show the digest's title as the label", async () => {
    ({ tab, el, digestEl } = await renderDigestPrompt());

    Assert.equal(
      digestEl.querySelector(".sw-prompt-button").textContent.trim(),
      "Morning News",
      "The pill label should be the digest's title"
    );
  });

  it("should truncate a long title with an ellipsis", async () => {
    ({ tab, el, digestEl } = await renderDigestPrompt({
      title: "A very long digest title ".repeat(10),
    }));
    const win = tab.linkedBrowser.contentWindow;
    const button = digestEl.querySelector(".sw-prompt-button");
    const title = digestEl.querySelector(".sw-digest-prompt-title");

    Assert.equal(
      win.getComputedStyle(button).whiteSpace,
      "nowrap",
      "The title should stay on one line"
    );
    Assert.equal(
      win.getComputedStyle(title).textOverflow,
      "ellipsis",
      "An overflowing title should end in an ellipsis"
    );
  });

  it("should show the dismiss button only on hover", async () => {
    ({ tab, el, digestEl } = await renderDigestPrompt());
    const win = tab.linkedBrowser.contentWindow;
    const dismiss = digestEl.querySelector(".sw-prompt-dismiss");

    // Start with the pointer away from the pill.
    EventUtils.synthesizeMouseAtPoint(1, 1, { type: "mousemove" }, win);
    await waitForDismissOpacity(dismiss, "0");
    Assert.equal(
      win.getComputedStyle(dismiss).pointerEvents,
      "none",
      "The dismiss button should not be clickable before hover"
    );

    EventUtils.synthesizeMouseAtCenter(digestEl, { type: "mousemove" }, win);
    await waitForDismissOpacity(dismiss, "1");
    Assert.equal(
      win.getComputedStyle(dismiss).pointerEvents,
      "auto",
      "The dismiss button should be clickable on hover"
    );
  });

  describe("delete button", () => {
    beforeEach(async () => {
      await deleteAllDigests();
    });

    afterEach(async () => {
      await deleteAllDigests();
    });

    it("should show the delete icon on an enabled digest and open the confirmation modal with the delete card", async () => {
      const digest = await storeDigest({ enabled: true });
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      const button = digestEl.querySelector(".sw-prompt-dismiss");

      Assert.equal(
        button.querySelector(".sw-prompt-dismiss-icon").getAttribute("src"),
        "chrome://global/skin/icons/delete.svg",
        "An enabled digest shows the delete icon"
      );
      Assert.equal(
        button.getAttribute("data-l10n-id"),
        "aiwindow-digest-delete",
        "An enabled digest's button is named Delete"
      );

      await clickDismissButton(tab, digestEl);
      const modal = await openedModal(tab, "smartwindow-digest-delete-modal");
      Assert.ok(
        modal.shadowRoot.querySelector("smartwindow-confirmation-card"),
        "The confirmation modal shows the delete card"
      );
      Assert.equal(
        (await DigestManager.getDigestById(digest.id)).status,
        DIGEST_STATUS.ENABLED,
        "The digest stays on until the delete is confirmed"
      );
    });

    it("should show the close icon on a suggested digest", async () => {
      ({ tab, el, digestEl } = await renderDigestPrompt({
        status: DIGEST_STATUS.SUGGESTED,
      }));
      const button = digestEl.querySelector(".sw-prompt-dismiss");

      Assert.equal(
        button.querySelector(".sw-prompt-dismiss-icon").getAttribute("src"),
        "chrome://global/skin/icons/close.svg",
        "A suggested digest shows the close icon"
      );
      Assert.equal(
        button.getAttribute("data-l10n-id"),
        "aiwindow-digest-dismiss",
        "A suggested digest's button is named Dismiss"
      );
    });
  });

  describe("highlight", () => {
    it("should be highlighted before its expiry", async () => {
      ({ tab, el, digestEl } = await renderDigestPrompt({
        highlightExpiresAt: Date.now() + 60_000,
      }));

      Assert.ok(isHighlighted(digestEl), "The pill should be highlighted");
    });

    it("should not be highlighted without an expiry", async () => {
      ({ tab, el, digestEl } = await renderDigestPrompt());

      Assert.ok(!isHighlighted(digestEl), "The pill should not be highlighted");
    });

    it("should end the highlight once its expiry passes", async () => {
      // Start with an expiry no machine can reach before the check, then
      // bring it close, as the page does when the highlight's end changes.
      ({ tab, el, digestEl } = await renderDigestPrompt({
        highlightExpiresAt: Date.now() + 60_000,
      }));
      Assert.ok(isHighlighted(digestEl), "The pill should start highlighted");

      el.prompts = [digestPrompt({ highlightExpiresAt: Date.now() + 100 })];
      await el.updateComplete;
      digestEl = el.shadowRoot.querySelector("smartwindow-digest-prompt");
      await BrowserTestUtils.waitForMutationCondition(
        digestEl,
        {
          attributes: true,
          attributeFilter: ["class"],
          childList: true,
          subtree: true,
        },
        () => !isHighlighted(digestEl)
      );
    });
  });

  describe("when its tab closes", () => {
    const observerCount = () =>
      [...Services.obs.enumerateObservers(DIGEST_HIGHLIGHT_CLEARED)].length;

    it("should stop observing highlight changes", async () => {
      const before = observerCount();
      ({ tab, el, digestEl } = await renderDigestPrompt());
      Assert.equal(observerCount(), before + 1, "The pill starts observing");

      const unloaded = BrowserTestUtils.waitForEvent(
        tab.linkedBrowser.contentWindow,
        "unload"
      );
      BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
      await unloaded;
      Assert.equal(
        observerCount(),
        before,
        "The pill stops observing once its tab is gone"
      );
    });
  });

  describe("when clicked", () => {
    beforeEach(async () => {
      ({ tab, el, digestEl } = await renderDigestPrompt({
        highlightExpiresAt: Date.now() + 60_000,
      }));
    });

    it("should send the digest's id", async () => {
      const selected = BrowserTestUtils.waitForEvent(
        el,
        "SmartWindowPrompt:prompt-selected"
      );
      EventUtils.synthesizeMouseAtCenter(
        digestEl.querySelector(".sw-prompt-button"),
        {},
        tab.linkedBrowser.contentWindow
      );
      const { detail } = await selected;

      Assert.deepEqual(
        { ...detail },
        {
          text: "Morning News",
          type: "digest",
          id: gDigestId,
        },
        "The click should send the digest's id"
      );
    });

    it("should end the highlight", async () => {
      EventUtils.synthesizeMouseAtCenter(
        digestEl.querySelector(".sw-prompt-button"),
        {},
        tab.linkedBrowser.contentWindow
      );
      await digestEl.updateComplete;

      Assert.ok(!isHighlighted(digestEl), "Clicking should end the highlight");
    });

    it("should end the highlight on the same digest's pill in other tabs", async () => {
      const other = await renderDigestPrompt({
        highlightExpiresAt: Date.now() + 60_000,
      });
      await BrowserTestUtils.switchTab(gBrowser, tab);
      Assert.ok(
        isHighlighted(other.digestEl),
        "The other tab's pill should start highlighted"
      );

      EventUtils.synthesizeMouseAtCenter(
        digestEl.querySelector(".sw-prompt-button"),
        {},
        tab.linkedBrowser.contentWindow
      );
      await BrowserTestUtils.waitForMutationCondition(
        other.digestEl,
        {
          attributes: true,
          attributeFilter: ["class"],
          childList: true,
          subtree: true,
        },
        () => !isHighlighted(other.digestEl)
      );
    });
  });

  describe("DigestActivity", () => {
    it("should highlight a digest for 20 minutes after it is enabled", () => {
      const before = Date.now();
      DigestActivity.markEnabled("enabled");
      const expiresAt = DigestActivity.getHighlightExpiresAt({ id: "enabled" });

      Assert.greaterOrEqual(
        expiresAt,
        before + 20 * 60 * 1000,
        "The highlight lasts 20 minutes from when the digest was enabled"
      );
      Assert.lessOrEqual(
        expiresAt,
        Date.now() + 20 * 60 * 1000,
        "The highlight starts when the digest is enabled"
      );
    });

    it("should not highlight a digest that was not enabled this session", () => {
      Assert.equal(
        DigestActivity.getHighlightExpiresAt({ id: "not-enabled" }),
        0,
        "A suggested digest, or one enabled before a restart, is not highlighted"
      );
    });

    it("should not highlight a digest once cleared", () => {
      DigestActivity.markEnabled("cleared");
      DigestActivity.clearHighlight("cleared");

      Assert.equal(
        DigestActivity.getHighlightExpiresAt({ id: "cleared" }),
        0,
        "A cleared digest should not be highlighted"
      );
    });
  });

  describe("when dismissed", () => {
    let digest;

    beforeEach(async () => {
      await deleteAllDigests();
      digest = await DigestManager.createDigest({
        memory_id: "mem.test",
        title: "Morning News",
        description: "News from this morning.",
        schedule: { type: DIGEST_SCHEDULE_TYPE.ON_DEMAND },
      });
      ({ tab, el, digestEl } = await renderDigestPrompt({ id: digest.id }));
    });

    afterEach(async () => {
      await deleteAllDigests();
    });

    it("should fire prompt-dismissed without selecting the prompt", async () => {
      let selectedFired = false;
      el.addEventListener("SmartWindowPrompt:prompt-selected", () => {
        selectedFired = true;
      });
      const dismissed = BrowserTestUtils.waitForEvent(
        el,
        "SmartWindowPrompt:prompt-dismissed"
      );

      await clickDismissButton(tab, digestEl);
      const { detail } = await dismissed;

      Assert.deepEqual(
        { ...detail },
        { type: "digest", id: digest.id },
        "The dismiss event should carry the digest type and id"
      );
      Assert.ok(!selectedFired, "Dismissing should not also select the prompt");
    });

    it("should disable the digest", async () => {
      const disableDigest = sandbox.spy(DigestManager, "disableDigest");
      const dismissed = BrowserTestUtils.waitForEvent(
        el,
        "SmartWindowPrompt:prompt-dismissed"
      );

      await clickDismissButton(tab, digestEl);
      await dismissed;

      await assertDigestDisabled(digest.id, disableDigest);
    });
  });

  describe("context menu", () => {
    beforeEach(async () => {
      await deleteAllDigests();
    });

    afterEach(async () => {
      await deleteAllDigests();
    });

    it("should offer only Dismiss for a suggested digest", async () => {
      const digest = await storeDigest();
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      Assert.deepEqual(
        (await openMenu(tab, digestEl)).map(item => item.itemId),
        ["dismiss"],
        "A suggestion can only be dismissed"
      );
    });

    it("should offer Edit and Delete for an enabled digest", async () => {
      const digest = await storeDigest({ enabled: true });
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      Assert.deepEqual(
        (await openMenu(tab, digestEl)).map(item => item.itemId),
        ["edit", "delete"],
        "An enabled digest can be edited or deleted"
      );
    });

    it("should focus the menu when opened with the keyboard", async () => {
      const digest = await storeDigest({ enabled: true });
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      const button = digestEl.querySelector(".sw-prompt-button");
      const [firstItem] = await openMenu(tab, digestEl, {
        inputSource: MouseEvent.MOZ_SOURCE_KEYBOARD,
      });

      if (!firstItem.matches(":focus")) {
        await BrowserTestUtils.waitForEvent(firstItem, "focus");
      }
      Assert.ok(firstItem.matches(":focus"), "Focus moves to the first item");
      Assert.greater(
        firstItem.getBoundingClientRect().top,
        button.getBoundingClientRect().top,
        "The menu opens below the prompt, not at the event's position"
      );

      const focused = BrowserTestUtils.waitForEvent(button, "focus");
      EventUtils.synthesizeKey(
        "KEY_Escape",
        {},
        tab.linkedBrowser.contentWindow
      );
      await focused;
      Assert.ok(button.matches(":focus"), "Focus returns to the prompt");
    });

    it("should open the form to edit an enabled digest", async () => {
      const digest = await storeDigest({ enabled: true });
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      await chooseMenuItem(tab, digestEl, "edit");

      const modal = await openedModal(tab, "smartwindow-digest-modal");
      const form = modal.shadowRoot.querySelector("smartwindow-digest-form");
      Assert.equal(form.digest.id, digest.id, "The form is for this digest");
      Assert.equal(form.mode, "edit", "The form edits the digest");
    });

    it("should dismiss a suggested digest without confirming", async () => {
      const digest = await storeDigest();
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      const disableDigest = sandbox.spy(DigestManager, "disableDigest");
      const dismissed = BrowserTestUtils.waitForEvent(
        el,
        "SmartWindowPrompt:prompt-dismissed"
      );
      await chooseMenuItem(tab, digestEl, "dismiss");
      await dismissed;

      await assertDigestDisabled(digest.id, disableDigest);
      Assert.ok(
        !tab.linkedBrowser.contentDocument.querySelector(
          "smartwindow-digest-delete-modal"
        ),
        "No confirmation is asked for"
      );
    });

    it("should delete an enabled digest once confirmed", async () => {
      const digest = await storeDigest({ enabled: true });
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      await chooseMenuItem(tab, digestEl, "delete");

      const modal = await openedModal(tab, "smartwindow-digest-delete-modal");
      const confirm = modal.shadowRoot
        .querySelector("smartwindow-confirmation-card")
        .shadowRoot.querySelector(".confirm-button");
      const pillRemoved = TestUtils.topicObserved(
        DIGEST_DISMISSED,
        (_subject, id) => id === digest.id
      );
      await waitForRenderedWidth(confirm);
      EventUtils.synthesizeMouseAtCenter(
        confirm,
        {},
        tab.linkedBrowser.contentWindow
      );
      await pillRemoved;

      Assert.equal(
        (await DigestManager.getDigestById(digest.id)).status,
        DIGEST_STATUS.DISABLED,
        "The digest is turned off"
      );
    });

    it("should keep an enabled digest when the delete is cancelled", async () => {
      const digest = await storeDigest({ enabled: true });
      ({ tab, el, digestEl } = await renderDigestPrompt(digest));
      await chooseMenuItem(tab, digestEl, "delete");

      const modal = await openedModal(tab, "smartwindow-digest-delete-modal");
      EventUtils.synthesizeKey(
        "KEY_Escape",
        {},
        tab.linkedBrowser.contentWindow
      );
      const dialog = dialogOf(modal);
      await waitForAttribute(
        dialog,
        "open",
        () => !dialog.open,
        "Escape closes the confirmation"
      );

      Assert.equal(
        (await DigestManager.getDigestById(digest.id)).status,
        DIGEST_STATUS.ENABLED,
        "The digest stays on"
      );
    });
  });

  describe("when dismissed in a Smart Window", () => {
    /**
     * Opens a Smart Window with a digest pill first in its starter row.
     *
     * @param {string} id - The digest's ID
     * @returns {Promise<{win: Window, promptsEl: HTMLElement}>}
     */
    async function openWindowWithDigestPill(id) {
      const win = await openAIWindow();
      onTestFinished(() => BrowserTestUtils.closeWindow(win));
      const pageTab = win.gBrowser.selectedTab;
      const aiWindow = AIWindowUI.findAiWindow(pageTab.linkedBrowser);
      // startersResolved can be set while a hidden window's load still runs,
      // and that load would replace the injected pill when it publishes.
      if (!aiWindow.conversation.transientStarters) {
        const { outcome } = await promiseStartersSettled(
          win,
          detail =>
            detail.mode === "fullpage" &&
            detail.tab === pageTab &&
            detail.conversationId === aiWindow.conversationId
        );
        if (outcome !== "published") {
          throw new Error(
            `Expected the starter set to publish, got ${outcome}`
          );
        }
      }
      await aiWindow.updateComplete;
      const promptsEl = aiWindow.shadowRoot.querySelector(
        "smartwindow-prompts"
      );

      // Update this when prompt is integrated into ai-window
      const starters = [digestPrompt({ id }), ...promptsEl.prompts];
      aiWindow.conversation.transientStarters = starters;
      promptsEl.prompts = starters;
      await promptsEl.updateComplete;
      const pill = promptsEl.shadowRoot.querySelector(
        "smartwindow-digest-prompt"
      );
      await pill.updateComplete;
      Assert.ok(pill, "The digest pill should be in the row");
      return { win, promptsEl };
    }

    /**
     * @param {Window} win
     * @param {HTMLElement} promptsEl
     */
    async function dismissDigestPill(win, promptsEl) {
      const winContent = win.gBrowser.selectedBrowser.contentWindow;
      const pill = promptsEl.shadowRoot.querySelector(
        "smartwindow-digest-prompt"
      );
      const dismiss = pill.querySelector(".sw-prompt-dismiss");
      EventUtils.synthesizeMouseAtCenter(
        pill,
        { type: "mousemove" },
        winContent
      );
      await waitForDismissOpacity(dismiss, "1");
      EventUtils.synthesizeMouseAtCenter(dismiss, {}, winContent);
    }

    it("should remove the pill from the row", async () => {
      const { win, promptsEl } =
        await openWindowWithDigestPill("dismiss-in-window");

      await dismissDigestPill(win, promptsEl);

      await waitForChange(
        promptsEl.shadowRoot,
        () => !promptsEl.shadowRoot.querySelector("smartwindow-digest-prompt"),
        "Dismissing should remove the digest pill from the row"
      );
      Assert.ok(
        promptsEl.shadowRoot.querySelectorAll(".sw-prompt-button").length,
        "The other starters should stay in the row"
      );
    });

    it("should remove the pill from other windows", async () => {
      const first = await openWindowWithDigestPill("dismiss-everywhere");
      const second = await openWindowWithDigestPill("dismiss-everywhere");
      await SimpleTest.promiseFocus(first.win);

      await dismissDigestPill(first.win, first.promptsEl);

      await waitForChange(
        second.promptsEl.shadowRoot,
        () =>
          !second.promptsEl.shadowRoot.querySelector(
            "smartwindow-digest-prompt"
          ),
        "Dismissing should remove the digest pill from the other window"
      );
    });
  });
});

/**
 * Awaits the production disable operation that follows the dismiss event.
 *
 * @param {string} id - The dismissed digest.
 * @param {SinonSpy} disableDigest
 */
async function assertDigestDisabled(id, disableDigest) {
  const call = disableDigest.withArgs(id).firstCall;
  if (!call) {
    throw new Error(`No disable operation for dismissed digest ${id}`);
  }
  await call.returnValue;
  Assert.equal(
    (await DigestManager.getDigestById(id)).status,
    DIGEST_STATUS.DISABLED,
    "Dismissing the pill disables the digest"
  );
}
