/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PromptTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PromptTestUtils.sys.mjs"
);

const FORM_URL =
  "https://example.com/document-builder.sjs?html=" +
  encodeURIComponent(
    `<form method="post" action="/document-builder.sjs?html=posted">
       <input name="key" value="value">
     </form>`
  );

add_task(async function test_confirmRepost_prompt() {
  await BrowserTestUtils.withNewTab(FORM_URL, async browser => {
    const loaded = BrowserTestUtils.browserLoaded(browser);
    await SpecialPowers.spawn(browser, [], () => {
      content.document.forms[0].submit();
    });
    await loaded;

    const promptPromise = PromptTestUtils.waitForPrompt(browser, {
      modalType: Services.prompt.MODAL_TYPE_CONTENT,
      promptType: "confirmEx",
    });
    browser.reload();
    const prompt = await promptPromise;

    Assert.stringContains(
      prompt.ui.infoBody.textContent,
      "must send information that will repeat any action",
      "The prompt explains that the form data will be sent again"
    );
    is(prompt.ui.button0.label, "Resend", "Resend button label");

    await PromptTestUtils.handlePrompt(prompt, { buttonNumClick: 1 });
  });
});
