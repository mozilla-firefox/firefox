/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { DigestManager } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs"
);
const { DIGEST_ENABLED } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/DigestActivity.sys.mjs"
);

const PROMPTS_PAGE =
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/starters/test_smartwindow_prompts_page.html";

function suggestedDigest(title) {
  return DigestManager.createDigest({
    memory_id: `memory-${title}`,
    title,
    description: `Updates on ${title}`,
    domains: [],
    schedule: { type: "daily", hour: 9, minute: 0 },
  });
}

describe("smartwindow-digest-create-menu", () => {
  let tab, win, createMenu, suggestions;

  const button = () =>
    createMenu.querySelector(".sw-digest-create-menu-trigger");
  const panelList = () =>
    createMenu
      .querySelector("smartwindow-panel-list")
      .shadowRoot.querySelector("panel-list");
  const menuItems = () => [
    ...panelList().querySelectorAll("panel-item:not(.panel-section-header)"),
  ];

  /**
   * Opens the test page with a prompts row holding the create menu.
   *
   * @param {object[]} menuSuggestions - Suggestions the row was loaded with.
   */
  async function openCreateMenu(menuSuggestions) {
    tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, PROMPTS_PAGE);
    win = tab.linkedBrowser.contentWindow;
    await win.customElements.whenDefined("smartwindow-prompts");
    const prompts = win.document.createElement("smartwindow-prompts");
    prompts.mode = "fullpage";
    prompts.prompts = [
      { type: "digest-create", suggestions: menuSuggestions },
      { type: "chat", text: "Summarize my tabs" },
    ];
    win.document.body.appendChild(prompts);
    await prompts.updateComplete;
    createMenu = prompts.shadowRoot.querySelector(
      "smartwindow-digest-create-menu"
    );
    await createMenu.updateComplete;
  }

  async function clickButton() {
    await TestUtils.waitForCondition(
      () => button().getBoundingClientRect().width,
      "The button has rendered"
    );
    EventUtils.synthesizeMouseAtCenter(button(), {}, win);
  }

  async function openMenu() {
    const shown = BrowserTestUtils.waitForEvent(createMenu, "shown");
    await clickButton();
    await shown;
  }

  beforeEach(async () => {
    await deleteAllDigests();
    suggestions = [
      await suggestedDigest("Top news stories"),
      await suggestedDigest("Zero-waste cooking"),
    ];
  });

  afterEach(async () => {
    if (tab) {
      BrowserTestUtils.removeTab(tab);
    }
    tab = win = createMenu = suggestions = null;
    await deleteAllDigests();
  });

  it("is hidden without suggestions", async () => {
    await openCreateMenu([]);
    ok(BrowserTestUtils.isHidden(createMenu), "The button is hidden");
  });

  it("lists the suggestions when the button is clicked", async () => {
    await openCreateMenu(suggestions);
    await openMenu();

    Assert.deepEqual(
      menuItems().map(item => item.itemId),
      suggestions.map(({ id }) => id),
      "Each suggestion is a menu item"
    );
    is(
      button().buttonEl.getAttribute("aria-expanded"),
      "true",
      "The button reports the menu is open"
    );
    ok(
      panelList().querySelector("a[href='about:preferences#manageMemories']"),
      "The header links to memories"
    );
  });

  it("closes the menu when the button is clicked again", async () => {
    await openCreateMenu(suggestions);
    await openMenu();

    const hidden = BrowserTestUtils.waitForEvent(createMenu, "hidden");
    await clickButton();
    await hidden;
    await TestUtils.waitForTick();

    ok(!panelList().open, "The menu stays closed");
  });

  it("lists the suggestions again when reopened", async () => {
    await openCreateMenu(suggestions);
    await openMenu();

    const hidden = BrowserTestUtils.waitForEvent(createMenu, "hidden");
    await clickButton();
    await hidden;
    await openMenu();

    Assert.deepEqual(
      menuItems().map(item => item.itemId),
      suggestions.map(({ id }) => id),
      "Each suggestion is still a menu item"
    );
    ok(panelList().querySelector("[role='note']"), "The footer note is shown");
  });

  it("opens the digest modal and settings form for the chosen suggestion", async () => {
    await openCreateMenu(suggestions);
    await openMenu();

    const [, chosen] = menuItems();
    EventUtils.synthesizeMouseAtCenter(chosen, {}, win);

    const modal = await TestUtils.waitForCondition(
      () => win.document.body.querySelector("smartwindow-digest-modal"),
      "The digest modal is added"
    );
    await TestUtils.waitForCondition(
      () => modal.shadowRoot?.querySelector("dialog")?.open,
      "The digest modal opens"
    );
    is(modal.digest.id, suggestions[1].id, "The form is for that suggestion");
    is(modal.mode, "default", "The form creates the digest");
    ok(!panelList().open, "The menu closes");
  });

  it("leaves out suggestions that were enabled since the row loaded", async () => {
    await openCreateMenu(suggestions);
    await DigestManager.enableDigest(suggestions[0].id);

    await openMenu();

    Assert.deepEqual(
      menuItems().map(item => item.itemId),
      [suggestions[1].id],
      "Only the remaining suggestion is listed"
    );
  });

  it("hides on its own once its last suggestion is saved from the form", async () => {
    await DigestManager.enableDigest(suggestions[0].id);
    await openCreateMenu([suggestions[1]]);
    await openMenu();

    const [lastItem] = menuItems();
    EventUtils.synthesizeMouseAtCenter(lastItem, {}, win);
    const modal = await TestUtils.waitForCondition(
      () => win.document.body.querySelector("smartwindow-digest-modal"),
      "The digest modal is added"
    );
    const form = await TestUtils.waitForCondition(
      () => modal.shadowRoot?.querySelector("smartwindow-digest-form"),
      "The digest form renders"
    );
    await form.updateComplete;
    form.shadowRoot.querySelector(".description-input").focus();
    EventUtils.sendString("Zero-waste recipes", win);
    await form.updateComplete;

    const submit = form.shadowRoot.querySelector(".submit-button");
    submit.scrollIntoView({ block: "center" });
    await new Promise(resolve => win.requestAnimationFrame(resolve));
    const saved = BrowserTestUtils.waitForEvent(
      win.document,
      "digest-form:save-success"
    );
    EventUtils.synthesizeMouseAtCenter(submit, {}, win);
    await saved;

    await TestUtils.waitForCondition(
      () => BrowserTestUtils.isHidden(createMenu),
      "The button hides"
    );
  });

  it("opens memories settings from the header link", async () => {
    await openCreateMenu(suggestions);
    await openMenu();

    const settingsOpened = BrowserTestUtils.waitForNewTab(gBrowser, url =>
      /^about:(preferences|settings)/.test(url)
    );
    EventUtils.synthesizeMouseAtCenter(
      panelList().querySelector("a[href='about:preferences#manageMemories']"),
      {},
      win
    );
    const settingsTab = await settingsOpened;

    ok(!panelList().open, "The menu closes");
    BrowserTestUtils.removeTab(settingsTab);
  });

  it("stops observing digest changes when its tab closes", async () => {
    const observerCount = () =>
      [...Services.obs.enumerateObservers(DIGEST_ENABLED)].length;
    const before = observerCount();
    await openCreateMenu(suggestions);
    Assert.equal(observerCount(), before + 1, "The menu starts observing");

    const unloaded = BrowserTestUtils.waitForEvent(win, "unload");
    BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
    tab = null;
    await unloaded;
    Assert.equal(
      observerCount(),
      before,
      "The menu stops observing once its tab is gone"
    );
  });
});
