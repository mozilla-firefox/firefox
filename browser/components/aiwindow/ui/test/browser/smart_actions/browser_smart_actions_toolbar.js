/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart actions toolbar", () => {
  const page = useToolbarWindow();
  let pageUrl;
  let request;
  let button;

  beforeEach(async () => {
    pageUrl = newPageUrl();
    await loadInTab(page.tab, pageUrl);
    ({ request, button } = await respondWithSuggestion(page));
  });

  const sandbox = useSandbox();

  it("requests suggestions for the current page", () => {
    Assert.ok(
      JSON.stringify(request).includes(pageUrl),
      "The model request names the current page"
    );
  });

  it("asks about the page in the sidebar's chat", async () => {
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
      { type: "currentTab", url: pageUrl, label: page.tab.label },
    ]);
    Assert.equal(
      Glean.smartWindow.chatSubmit.testGetValue()?.at(-1)?.extra.submit_type,
      "toolbar",
      "The chat is recorded as submitted from the toolbar"
    );
  });

  it("follows tab switches", async () => {
    await page.openTab(OTHER_URL);
    const other = await page.engine.captureRequest({
      purpose: "chat",
    });
    Assert.ok(
      JSON.stringify(other.request).includes(OTHER_URL),
      "The new tab's page is requested"
    );
    other.respond(chatActions("Other suggestion"));
    await waitForToolbar(
      page.win,
      () => suggestionLabels(page.win)[0] === "Other suggestion",
      "Waiting for the new tab's suggestion"
    );

    await BrowserTestUtils.switchTab(page.win.gBrowser, page.tab);
    const { request: back } = await respondWithSuggestion(page);
    Assert.ok(
      JSON.stringify(back).includes(pageUrl),
      "Switching back requests the first tab's page"
    );
    Assert.deepEqual(
      suggestionLabels(page.win),
      [SUGGESTION],
      "Shows the first tab's suggestion again"
    );
  });

  it("cancels the request for a page it leaves", async () => {
    await loadInTab(page.tab, newPageUrl());
    const stale = await page.engine.captureRequest({ purpose: "chat" });

    await loadInTab(page.tab, OTHER_URL);

    Assert.throws(
      () => stale.respond(chatActions()),
      /Could not find a request/,
      "The model request was canceled"
    );
    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    respond(chatActions());
    await waitForToolbar(
      page.win,
      () => !isToolbarShown(page.win),
      "Waiting for the toolbar to hide"
    );
  });

  it("hides when there are no suggestions", async () => {
    await loadInTab(page.tab, OTHER_URL);
    const { respond } = await page.engine.captureRequest({
      purpose: "chat",
    });
    Assert.ok(
      page.win.document.querySelector(
        `#${TOOLBAR_ID} [data-l10n-id="smart-actions-loading"]`
      ),
      "Shows the loading text"
    );
    respond(chatActions());
    await waitForToolbar(
      page.win,
      () => !isToolbarShown(page.win),
      "Waiting for the toolbar to hide"
    );
  });
});
