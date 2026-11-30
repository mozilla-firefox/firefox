/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const kContentFileUrl =
  kBaseUrlForContent + "simple_navigator_clipboard_readText.html";

const kPrincipal =
  Services.scriptSecurityManager.createContentPrincipalFromOrigin(
    "https://example.com"
  );

function promiseReadTextWithoutUserActivation(aBrowser) {
  return SpecialPowers.spawn(aBrowser, [], () => {
    const script = content.document.createElement("script");
    script.textContent = `
      navigator.clipboard.readText().then(
        text => {
          document.getElementById("readTextResultId").textContent =
            "Resolved: " + text;
        },
        () => {
          document.getElementById("readTextResultId").textContent = "Rejected.";
        }
      );`;
    content.document.body.append(script);
  });
}

async function readTextWithoutPasteButton(aBrowser, aUserActivation = true) {
  const onPopupShown = () => ok(false, "'Paste' button should not be shown.");
  document.addEventListener("popupshown", onPopupShown);

  const readTextResult = promiseMutatedTextContentFromContentElement(
    aBrowser,
    "readTextResultId"
  );
  if (aUserActivation) {
    await promiseClickContentElement(aBrowser, "invokeReadTextOnceId");
  } else {
    await promiseReadTextWithoutUserActivation(aBrowser);
  }
  const result = await readTextResult;

  document.removeEventListener("popupshown", onPopupShown);
  return result;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["test.events.async.enabled", true]],
  });
});

add_task(async function test_allow_permission() {
  const clipboardText = await promiseWritingRandomTextToClipboard();
  Services.perms.addFromPrincipal(
    kPrincipal,
    "clipboard-read",
    Services.perms.ALLOW_ACTION
  );

  await BrowserTestUtils.withNewTab(kContentFileUrl, async function (browser) {
    is(
      await readTextWithoutPasteButton(browser),
      "Resolved: " + clipboardText,
      "readText() resolves without the 'Paste' button."
    );
  });

  Services.perms.removeFromPrincipal(kPrincipal, "clipboard-read");
});

add_task(async function test_allow_permission_without_user_activation() {
  await promiseWritingRandomTextToClipboard();
  Services.perms.addFromPrincipal(
    kPrincipal,
    "clipboard-read",
    Services.perms.ALLOW_ACTION
  );

  await BrowserTestUtils.withNewTab(kContentFileUrl, async function (browser) {
    is(
      await readTextWithoutPasteButton(browser, false),
      "Rejected.",
      "readText() still requires user activation."
    );
  });

  Services.perms.removeFromPrincipal(kPrincipal, "clipboard-read");
});

add_task(async function test_deny_permission() {
  await promiseWritingRandomTextToClipboard();
  Services.perms.addFromPrincipal(
    kPrincipal,
    "clipboard-read",
    Services.perms.DENY_ACTION
  );

  await BrowserTestUtils.withNewTab(kContentFileUrl, async function (browser) {
    is(
      await readTextWithoutPasteButton(browser),
      "Rejected.",
      "readText() is rejected without the 'Paste' button."
    );
  });

  Services.perms.removeFromPrincipal(kPrincipal, "clipboard-read");
});

add_task(async function test_default_deny() {
  await promiseWritingRandomTextToClipboard();
  await SpecialPowers.pushPrefEnv({
    set: [["permissions.default.clipboard-read", Services.perms.DENY_ACTION]],
  });

  await BrowserTestUtils.withNewTab(kContentFileUrl, async function (browser) {
    is(
      await readTextWithoutPasteButton(browser),
      "Rejected.",
      "readText() is rejected by the default without the 'Paste' button."
    );
  });

  await SpecialPowers.popPrefEnv();
});
