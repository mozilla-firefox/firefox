"use strict";

const PAGE =
  "data:text/html," +
  encodeURIComponent(`<!doctype html>
<button id="open" commandfor="dialog" command="show-modal">Open</button>
<dialog id="dialog" closedby="any">
  <button commandfor="dialog" command="close">Close</button>
</dialog>`);

const NativeKeyConstants = {};
Services.scriptloader.loadSubScript(
  "chrome://mochikit/content/tests/SimpleTest/NativeKeyCodes.js",
  NativeKeyConstants
);

function pressEscape() {
  if (AppConstants.platform == "macosx") {
    EventUtils.synthesizeNativeKey(
      EventUtils.KEYBOARD_LAYOUT_EN_US,
      NativeKeyConstants.MAC_VK_Escape,
      {},
      "\u001b",
      "\u001b"
    );
  } else {
    EventUtils.synthesizeKey("KEY_Escape");
  }
}

function recordEscapesReachingChrome() {
  const escapes = [];
  const listener = event => {
    if (event.key == "Escape" && event.isReplyEventFromRemoteContent) {
      escapes.push({ fullScreen: window.fullScreen });
    }
  };
  window.addEventListener("keypress", listener, { mozSystemGroup: true });
  registerCleanupFunction(() =>
    window.removeEventListener("keypress", listener, { mozSystemGroup: true })
  );
  return escapes;
}

async function openDialogWithKeyboard(browser) {
  await SpecialPowers.spawn(browser, [], () => {
    content.document.getElementById("open").focus();
  });
  await BrowserTestUtils.synthesizeKey("KEY_Enter", {}, browser);
  await SpecialPowers.spawn(browser, [], () =>
    ContentTaskUtils.waitForCondition(
      () => content.document.getElementById("dialog").open,
      "dialog opened"
    )
  );
}

async function closeDialogWithEscape(browser) {
  pressEscape();
  await SpecialPowers.spawn(browser, [], () =>
    ContentTaskUtils.waitForCondition(
      () => !content.document.getElementById("dialog").open,
      "Escape closed the dialog"
    )
  );
}

async function pressEscapeWithNothingToClose(escapes) {
  const escapesBefore = escapes.length;
  pressEscape();
  await TestUtils.waitForCondition(
    () => escapes.length > escapesBefore,
    "Escape with nothing to close reached chrome"
  );
}

add_task(async function test_escape_closing_dialog_is_not_handled_by_chrome() {
  await BrowserTestUtils.withNewTab(PAGE, async browser => {
    const escapes = recordEscapesReachingChrome();
    await openDialogWithKeyboard(browser);
    await closeDialogWithEscape(browser);
    Assert.deepEqual(
      escapes,
      [],
      "Escape that closed the dialog did not reach chrome"
    );

    await pressEscapeWithNothingToClose(escapes);
  });
});

add_task(async function test_escape_closing_dialog_keeps_window_fullscreen() {
  if (AppConstants.platform != "macosx") {
    ok(true, "Escape exits window fullscreen only on macOS");
    return;
  }

  const transitionEnd = () =>
    TestUtils.topicObserved("macos-native-fullscreen-transition-end");

  registerCleanupFunction(async () => {
    if (window.fullScreen) {
      const onExited = transitionEnd();
      window.fullScreen = false;
      await onExited;
    }
  });

  await BrowserTestUtils.withNewTab(PAGE, async browser => {
    const onEntered = transitionEnd();
    document.getElementById("View:FullScreen").doCommand();
    await onEntered;
    await SimpleTest.promiseFocus(window);
    ok(window.fullScreen, "window entered fullscreen");

    const escapes = recordEscapesReachingChrome();
    await openDialogWithKeyboard(browser);
    await closeDialogWithEscape(browser);
    Assert.deepEqual(
      escapes,
      [],
      "Escape that closed the dialog did not reach chrome to exit fullscreen"
    );
    if (escapes.length) {
      return;
    }

    const onExited = transitionEnd();
    await pressEscapeWithNothingToClose(escapes);
    Assert.deepEqual(
      escapes,
      [{ fullScreen: true }],
      "window was still fullscreen when the next Escape reached chrome"
    );
    await onExited;
    ok(!window.fullScreen, "Escape with nothing to close exits fullscreen");
  });
});
