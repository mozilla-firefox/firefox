/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

let mockCA = makeMockContentAnalysis();

add_setup(async function test_setup() {
  mockCA = await mockContentAnalysisService(mockCA);
});

const CHAT_PROVIDER_URL = "http://localhost:8080/";
const CLIPBOARD_TEXT_STRING = "Some GenAI shortcut text";

function setClipboardData(clipboardString) {
  const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(
    Ci.nsITransferable
  );
  trans.init(null);
  trans.addDataFlavor("text/plain");
  const str = Cc["@mozilla.org/supports-string;1"].createInstance(
    Ci.nsISupportsString
  );
  str.data = clipboardString;
  trans.setTransferData("text/plain", str);

  // Write to clipboard.
  Services.clipboard.setData(trans, null, Ci.nsIClipboard.kGlobalClipboard);
}

function assertContentAnalysisRequest(
  request,
  expectedText,
  expectedUserActionId,
  expectedRequestsCount
) {
  is(
    request.url.spec,
    CHAT_PROVIDER_URL,
    "request has correct (chat provider) URL"
  );
  is(
    request.analysisType,
    Ci.nsIContentAnalysisRequest.eBulkDataEntry,
    "request has correct analysisType"
  );
  is(
    request.reason,
    Ci.nsIContentAnalysisRequest.eClipboardPaste,
    "request has correct reason"
  );
  is(
    request.operationTypeForDisplay,
    Ci.nsIContentAnalysisRequest.ePasteClipboard,
    "request has correct operationTypeForDisplay"
  );
  is(request.filePath, null, "request filePath should match");
  is(request.textContent, expectedText, "request textContent should match");
  is(
    request.userActionRequestsCount,
    expectedRequestsCount,
    "request userActionRequestsCount should match"
  );
  is(
    request.userActionId,
    expectedUserActionId,
    "request userActionId should match"
  );
  ok(request.userActionId.length, "request userActionId should not be empty");
  is(request.getPrintData().length, 0, "request should have no print data");
  ok(!!request.requestToken.length, "request requestToken should not be empty");
}

add_task(async function testClipboardPasteIntoChatShortcut() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.highlightToSearch.featureGate", false],
      ["browser.ml.chat.shortcuts", true],
      ["browser.ml.chat.shortcuts.custom", true],
      ["browser.ml.chat.provider", CHAT_PROVIDER_URL],
    ],
  });

  mockCA.setupForTest(true);

  setClipboardData(CLIPBOARD_TEXT_STRING);

  await BrowserTestUtils.withNewTab("data:text/plain,hi", async browser => {
    await SimpleTest.promiseFocus(browser);
    const selectPromise = SpecialPowers.spawn(browser, [], () => {
      ContentTaskUtils.waitForCondition(() => content.getSelection());
    });
    goDoCommand("cmd_selectAll");
    await selectPromise;
    BrowserTestUtils.synthesizeMouse(
      browser,
      60,
      10,
      { type: "mouseup" },
      browser
    );

    await TestUtils.waitForCondition(() => {
      const panelElement = document.getElementById(
        "selection-shortcut-action-panel"
      );
      return panelElement.getAttribute("panelopen") === "true";
    }, "Wait for shortcut action panel icon to show");
    const shortcuts = document.querySelector("#ai-action-button");
    const popup = document.getElementById("chat-shortcuts-options-panel");

    shortcuts.click();
    await BrowserTestUtils.waitForEvent(popup, "popupshown");

    const shortcutTextArea = document.querySelector(
      ".ask-chat-shortcuts-custom-prompt"
    );
    shortcutTextArea.value = "";
    shortcutTextArea.focus();
    // Note that we use the EventUtils version here because we're sending this to the
    // parent process, since the GenAI overlay isn't part of the page's content.
    EventUtils.synthesizeKey("v", { accelKey: true });

    await TestUtils.waitForCondition(() => {
      return shortcutTextArea.value === CLIPBOARD_TEXT_STRING;
    }, "Wait for chat shortcuts textarea to get pasted text");

    is(mockCA.calls.length, 1, "Correct number of calls to Content Analysis");
    assertContentAnalysisRequest(
      mockCA.calls[0],
      CLIPBOARD_TEXT_STRING,
      mockCA.calls[0].userActionId,
      1
    );
    mockCA.clearCalls();

    SidebarController.hide();
    await SpecialPowers.popPrefEnv();
  });
});
