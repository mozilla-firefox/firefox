/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SuggestionRequests } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs"
);

const TOOLBAR_KEY_NAV_PREF = "browser.toolbars.keyboard_navigation";

useFilePrefs([
  ["accessibility.tabfocus", 7],
  [TOOLBAR_KEY_NAV_PREF, true],
]);

describe("Smart actions toolbar", () => {
  const page = useToolbarWindow();
  let pageUrl;

  beforeEach(async () => {
    pageUrl = newPageUrl();
    await loadInTab(page.tab, pageUrl);
  });

  const sandbox = useSandbox();

  it("asks for suggestions when clicked, in place", async () => {
    await SimpleTest.promiseFocus(page.win);
    const button = await waitForSuggestButton(page.win);
    button.focus();
    button.click();

    const loading = await waitForSuggestButton(
      page.win,
      "smart-actions-suggest-loading"
    );
    Assert.equal(
      page.win.document.activeElement,
      loading,
      "The loading button keeps the focus"
    );
    Assert.equal(
      loading.ariaDisabled,
      "true",
      "The loading button tells screen readers it does nothing"
    );
    const { request, respond } = await page.engine.captureRequest({
      purpose: "chat",
    });
    Assert.ok(
      JSON.stringify(request).includes(pageUrl),
      "The model request names the current page"
    );
    respond(chatActions(SUGGESTION));
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).includes(SUGGESTION),
      "Waiting for the suggestion"
    );
    Assert.equal(
      page.win.document.activeElement.label,
      SUGGESTION,
      "The first suggestion takes the focus"
    );
    Assert.equal(
      page.win.document.activeElement.ariaDisabled,
      null,
      "The suggestion in the loading button's place is enabled"
    );
    Assert.ok(
      !isSuggestButtonShown(page.win),
      "The suggestions replace the button"
    );
  });

  it("gets native clicks rather than dragging the window", async () => {
    const { win } = page;
    await SimpleTest.promiseFocus(win);
    const button = await waitForSuggestButton(win);
    const toolbar = win.document.getElementById(TOOLBAR_ID);
    let clicked = false;
    // Stops the click before it runs the action.
    const onClick = event => {
      clicked = event.target == button;
      event.stopPropagation();
    };
    toolbar.addEventListener("click", onClick, { capture: true });

    await EventUtils.promiseNativeMouseEvent({
      type: "click",
      target: button,
      atCenter: true,
      win,
    });
    // Native events arrive in order, so the click has arrived by then.
    await EventUtils.promiseNativeMouseEventAndWaitForEvent({
      type: "mousemove",
      target: win.gBrowser.selectedBrowser,
      atCenter: true,
      win,
    });

    toolbar.removeEventListener("click", onClick, { capture: true });

    Assert.ok(clicked, "Windows sends the click to the button");
  });

  it("groups suggestions under a single toolbar tab stop", async () => {
    const { win } = page;
    const doc = win.document;
    const toolbar = doc.getElementById(TOOLBAR_ID);
    const [first, second] = await focusFirstSuggestion(page);

    EventUtils.synthesizeKey("KEY_ArrowRight", {}, win);

    Assert.equal(doc.activeElement, second, "Right moves to the next action");

    EventUtils.synthesizeKey("KEY_ArrowLeft", {}, win);

    Assert.equal(doc.activeElement, first, "Left moves to the previous action");

    EventUtils.synthesizeKey("KEY_Tab", {}, win);

    await TestUtils.waitForCondition(
      () => !toolbar.contains(doc.activeElement),
      "Tab leaves the toolbar"
    );

    EventUtils.synthesizeKey("KEY_Tab", { shiftKey: true }, win);

    await TestUtils.waitForCondition(
      () => doc.activeElement == first,
      "Shift+Tab enters the toolbar on the first action"
    );

    EventUtils.synthesizeKey("KEY_Tab", { shiftKey: true }, win);

    await TestUtils.waitForCondition(
      () => !toolbar.contains(doc.activeElement),
      "Shift+Tab leaves the toolbar"
    );

    EventUtils.synthesizeKey("KEY_Tab", {}, win);

    Assert.equal(doc.activeElement, first, "Tab enters on the first action");
  });

  describe("after turning off toolbar keyboard navigation", () => {
    let second;

    beforeEach(async () => {
      [, second] = await focusFirstSuggestion(page);
    });

    usePrefs([[TOOLBAR_KEY_NAV_PREF, false]]);

    it("tabs between existing suggestions", () => {
      const { win } = page;

      EventUtils.synthesizeKey("KEY_Tab", {}, win);

      Assert.equal(
        win.document.activeElement,
        second,
        "Actions are individually tabbable"
      );
    });
  });

  describe("when set to ask on its own", () => {
    usePrefs([[AUTO_SUGGEST_PREF, true]]);

    it("asks for suggestions on a new page", async () => {
      await loadInTab(page.tab, newPageUrl());

      await waitForSuggestButton(page.win, "smart-actions-suggest-loading");
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(chatActions(SUGGESTION));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the suggestion without a click"
      );
    });

    it("asks for a new tab's page and shows a page's again on switching back", async () => {
      await loadInTab(page.tab, newPageUrl());
      const first = await page.engine.captureRequest({
        purpose: "chat",
      });
      first.respond(chatActions(SUGGESTION));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the first page's suggestion"
      );
      await page.openTab(newPageUrl());
      const other = await page.engine.captureRequest({
        purpose: "chat",
      });
      other.respond(chatActions("Other suggestion"));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes("Other suggestion"),
        "Waiting for the new tab's suggestion"
      );

      await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);

      Assert.deepEqual(
        suggestionLabels(page.win),
        [SUGGESTION],
        "Shows the first page's suggestion again"
      );
    });

    it("asks again when the prompt changes", async () => {
      await respondWithSuggestion(page);

      await SpecialPowers.pushPrefEnv({
        set: [customPrompt("Suggest again for {url}")],
      });

      try {
        const { respond } = await page.engine.captureRequest({
          purpose: "chat",
        });
        respond(chatActions("Again"));
        await waitForToolbar(
          page.win,
          () => suggestionLabels(page.win).includes("Again"),
          "Waiting for the new prompt's suggestion without a click"
        );
      } finally {
        await SpecialPowers.popPrefEnv();
      }
      // Going back to the first prompt asks again, so answer that before the
      // next test's mock engine can get the request.
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(chatActions(SUGGESTION));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the suggestion after the prompt is restored"
      );
    });
  });

  it("asks about the page in the sidebar's chat", async () => {
    // A tab of its own, so the chat goes away with it.
    const chatTab = await page.openTab(pageUrl);
    const { button } = await respondWithSuggestion(page);
    const openSidebar = sandbox.spy(AIWindowUI, "openSidebar");
    Services.fog.testResetFOG();

    button.click();
    button.click();
    const { request: chatRequest } = await page.engine.captureRequest({
      purpose: "chat",
    });

    Assert.ok(
      openSidebar.calledOnce && openSidebar.firstCall.args[0] === page.win,
      "The sidebar opens once, however often it's clicked"
    );
    Assert.ok(
      JSON.stringify(chatRequest).includes(SUGGESTION),
      "The chat asks the suggestion"
    );
    const sidebarBrowser = page.win.document.getElementById(
      AIWindowUI.BROWSER_ID
    );
    const userMessage = getChatConversation(sidebarBrowser).messages.find(
      message => message.role === MESSAGE_ROLE.USER
    );
    Assert.equal(
      userMessage.pageUrl.href,
      pageUrl,
      "The chat is about the page"
    );
    Assert.deepEqual(userMessage.content.contextMentions, [
      { type: "currentTab", url: pageUrl, label: chatTab.label },
    ]);
    Assert.equal(
      Glean.smartWindow.chatSubmit.testGetValue()?.at(-1)?.extra.submit_type,
      "toolbar",
      "The chat is recorded as submitted from the toolbar"
    );
  });

  it("keeps a page's suggestions when switching back to it", async () => {
    await respondWithSuggestion(page);
    await page.openTab(OTHER_URL);
    await waitForSuggestButton(page.win);

    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).includes(SUGGESTION),
      "Waiting for the first tab's suggestion without asking again"
    );
  });

  describe("when set to keep no pages", () => {
    usePrefs([["browser.smartwindow.actionsToolbar.suggestionCache", 0]]);

    it("still shows the page's suggestions", async () => {
      await respondWithSuggestion(page);
    });
  });

  it("offers to ask again after a failure", async () => {
    (await waitForSuggestButton(page.win)).click();
    const { reject } = await page.engine.captureRequest({ purpose: "chat" });
    reject(new Error("The model is unavailable"));
    const retry = await waitForSuggestButton(
      page.win,
      "smart-actions-suggest-error"
    );

    retry.click();
    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    respond(chatActions(SUGGESTION));
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).includes(SUGGESTION),
      "Waiting for the suggestion after asking again"
    );
  });

  it("finishes a request sent before switching tabs", async () => {
    (await waitForSuggestButton(page.win)).click();
    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    await page.openTab(newPageUrl());

    respond(chatActions(SUGGESTION));
    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);

    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win).includes(SUGGESTION),
      "Waiting for the suggestion asked for before switching"
    );
  });

  describe("when set to keep two pages", () => {
    usePrefs([["browser.smartwindow.actionsToolbar.suggestionCache", 2]]);

    async function answer(url, label) {
      await loadInTab(page.tab, url);
      (await waitForSuggestButton(page.win)).click();
      const { respond } = await page.engine.captureRequest({
        purpose: "chat",
      });
      respond(JSON.stringify({ actions: [{ type: "chat", label }] }));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(label),
        `Waiting for ${label}`
      );
    }

    it("keeps the pages shown last", async () => {
      const [first, second, third] = [newPageUrl(), newPageUrl(), newPageUrl()];
      await answer(first, "First");
      await answer(second, "Second");
      await loadInTab(page.tab, first);
      Assert.deepEqual(suggestionLabels(page.win), ["First"], "Kept");

      await answer(third, "Third");
      await loadInTab(page.tab, first);
      Assert.deepEqual(
        suggestionLabels(page.win),
        ["First"],
        "Keeps the page shown again before the third"
      );
      await loadInTab(page.tab, second);
      await waitForSuggestButton(page.win);
    });
  });

  it("settles a delayed request when the cache drops it", async () => {
    const requests = new SuggestionRequests(
      () => 1,
      () => {}
    );
    const ask = sandbox.stub().resolves([]);
    let settled = false;
    requests.ask(pageUrl, page.tab, ask, 60_000).then(() => {
      settled = true;
    });

    requests.dropWaiting(OTHER_URL);

    await TestUtils.waitForCondition(
      () => settled,
      "Dropping a delayed request settles its completion"
    );
    Assert.ok(ask.notCalled, "The dropped request never reaches the model");
    Assert.equal(requests.get(pageUrl), null, "The cache dropped the request");
  });

  it("discards an answer when the source page changes its URL", async () => {
    const { linkedBrowser: browser } = page.tab;
    const nextPage = newPageUrl();
    const answer = Promise.withResolvers();
    const onSettled = sandbox.spy();
    const requests = new SuggestionRequests(() => 1, onSettled);
    const completion = requests.ask(pageUrl, page.tab, () => answer.promise);

    const locationChanged = BrowserTestUtils.waitForLocationChange(
      page.win.gBrowser,
      nextPage
    );
    await SpecialPowers.spawn(browser, [nextPage], url => {
      content.history.pushState(null, "", url);
    });
    await locationChanged;
    answer.resolve([{ type: "chat", label: SUGGESTION }]);
    await completion;

    Assert.equal(
      requests.get(pageUrl),
      null,
      "The answer for the old URL is dropped"
    );
    Assert.ok(
      onSettled.calledOnceWithExactly(pageUrl, null),
      "Settlement identifies the discarded request's page"
    );
  });

  it("cancels the request for a page that reloads", async () => {
    (await waitForSuggestButton(page.win)).click();
    const stale = await page.engine.captureRequest({ purpose: "chat" });

    await BrowserTestUtils.reloadTab(page.tab);

    Assert.throws(
      () => stale.respond(JSON.stringify({ actions: [] })),
      /Could not find a request/,
      "The model request was canceled"
    );
    await waitForSuggestButton(page.win);
  });

  it("cancels the request for a page it leaves", async () => {
    (await waitForSuggestButton(page.win)).click();
    const stale = await page.engine.captureRequest({ purpose: "chat" });

    await loadInTab(page.tab, OTHER_URL);

    Assert.throws(
      () => stale.respond(JSON.stringify({ actions: [] })),
      /Could not find a request/,
      "The model request was canceled"
    );
    await waitForSuggestButton(page.win);
  });

  it("says when there are no suggestions, in place", async () => {
    (await waitForSuggestButton(page.win)).click();
    const { respond } = await page.engine.captureRequest({
      purpose: "chat",
    });

    respond(chatActions());

    await waitForSuggestButton(page.win, "smart-actions-suggest-empty");
  });
});

/**
 * Renders two suggestions and focuses the first.
 *
 * @param {AIWindowTestPage} page - The shared Smart Window test page.
 * @returns {Promise<MozButton[]>} The two suggestion buttons in toolbar order.
 */
async function focusFirstSuggestion(page) {
  const { win } = page;
  await SimpleTest.promiseFocus(win);
  const { respond } = await askForSuggestions(page);
  respond(chatActions(SUGGESTION, "Tell me more"));
  const buttons = await waitForToolbar(
    win,
    () => {
      const shown = suggestionButtons(win);
      return shown.length == 2 && shown;
    },
    "Waiting for two suggestions"
  );
  await TestUtils.waitForCondition(
    () =>
      buttons.every(
        button => win.windowUtils.getBoundsWithoutFlushing(button).width > 0
      ),
    "The suggestion buttons have been laid out"
  );

  const [first] = buttons;
  first.focus();
  if (win.document.activeElement != first) {
    throw new Error("Could not focus the first suggestion");
  }
  return buttons;
}
