/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/gfx/layers/apz/test/mochitest/apz_test_utils.js",
  this
);

Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/gfx/layers/apz/test/mochitest/apz_test_native_event_utils.js",
  this
);

async function waitForWhile() {
  await new Promise(resolve => {
    requestIdleCallback(resolve, { timeout: 300 });
  });
  await new Promise(r => requestAnimationFrame(r));
}

async function closeContextMenu(contextMenu) {
  const popupHidden = BrowserTestUtils.waitForEvent(contextMenu, "popuphidden");
  contextMenu.hidePopup();
  await popupHidden;
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.gesture.swipe.left", "Browser:BackOrBackDuplicate"],
      ["browser.gesture.swipe.right", "Browser:ForwardOrForwardDuplicate"],
      ["widget.disable-swipe-tracker", false],
      ["widget.swipe.touchscreen.enabled", true],
      ["widget.swipe.velocity-twitch-tolerance", 0.0000001],
      ["widget.swipe.success-velocity-contribution", 0.0],
      ["widget.swipe.pixel-size", 100.0],
      ["apz.touch_start_tolerance", 0.0],
      ["apz.touch_move_tolerance", 0.0],
      ["apz.overscroll.enabled", true],
      ["ui.click_hold_context_menus.delay", 0],
      // This makes the popup have no shadow and not cover the touch start
      // point. Otherwise the swipe gesture events would be dispatched to
      // the context menu and the swipe wouldn't start regardless of the
      // touch block state.
      ["ui.GtkCSDTransparencyAvailable", 0],
    ],
  });
});

// Whether a swipe after a long-tap starts depends on when APZ receives the
// long-tap response and whether the context menu opens:
//
// | APZ receives the response    | Context menu opens | Page prevents it |
// |------------------------------|--------------------|------------------|
// | before the first touchmove   | no swipe (1)       | swipe (2)        |
// | between touchmoves           | no swipe (3)       | swipe (4)        |
// | after touchend               | no swipe (5)       | swipe (6)        |
//
// (1) test_swipe_after_contextmenu_does_not_navigate
// (2) test_swipe_after_prevented_contextmenu_navigates
// (3) test_swipe_after_contextmenu_opens_during_gesture_does_not_navigate
// (4) test_swipe_after_contextmenu_prevented_during_gesture_navigates
// (5) test_swipe_while_waiting_for_long_tap_response_does_not_navigate
// (6) test_swipe_while_waiting_for_prevented_long_tap_response_navigates

// A long-press opens the context menu before the finger is lifted. Moving the
// finger after that shouldn't start a swipe.
add_task(async function test_swipe_after_contextmenu_does_not_navigate() {
  const firstPage = "about:about";
  const URL_ROOT = getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content/",
    "http://mochi.test:8888/"
  );
  const secondPage = URL_ROOT + "helper_touchscreen_swipe_navigation.html";
  const tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, firstPage);

  BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, secondPage);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, secondPage);
  ok(tab.linkedBrowser.webNavigation.canGoBack, "Back navigation is available");

  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    await content.wrappedJSObject.promiseApzFlushedRepaints();
  });

  let swipeStarted = false;
  const onSwipeStart = () => (swipeStarted = true);
  window.addEventListener("MozSwipeGestureStart", onSwipeStart, true);

  const contextMenu = document.getElementById("contentAreaContextMenu");
  const popupShown = BrowserTestUtils.waitForEvent(contextMenu, "popupshown");

  const { TOUCH_CONTACT, TOUCH_REMOVE } = SpecialPowers.DOMWindowUtils;
  await synthesizeNativeTouch(tab.linkedBrowser, 100, 100, TOUCH_CONTACT);
  await popupShown;

  await synthesizeNativeTouch(tab.linkedBrowser, 200, 100, TOUCH_CONTACT);
  await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_CONTACT);
  await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_REMOVE);

  try {
    await waitForWhile();
    ok(!swipeStarted, "The swipe doesn't start after the context menu opens");
    is(
      tab.linkedBrowser.currentURI.spec,
      secondPage,
      "The swipe after the context menu opens doesn't navigate"
    );
  } finally {
    window.removeEventListener("MozSwipeGestureStart", onSwipeStart, true);
  }

  await closeContextMenu(contextMenu);
  BrowserTestUtils.removeTab(tab);
});

// A long-press fires a contextmenu event, but the page prevents it, so the
// context menu doesn't open. Moving the finger after that should start a
// swipe.
add_task(async function test_swipe_after_prevented_contextmenu_navigates() {
  const firstPage = "about:about";
  const URL_ROOT = getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content/",
    "http://mochi.test:8888/"
  );
  const secondPage = URL_ROOT + "helper_touchscreen_swipe_navigation.html";
  const tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, firstPage);

  BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, secondPage);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, secondPage);
  ok(tab.linkedBrowser.webNavigation.canGoBack, "Back navigation is available");

  const contextMenuEventFired = BrowserTestUtils.waitForContentEvent(
    tab.linkedBrowser,
    "contextmenu",
    true
  );

  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    content.addEventListener("contextmenu", event => event.preventDefault(), {
      once: true,
    });
    await content.wrappedJSObject.promiseApzFlushedRepaints();
  });

  const started = BrowserTestUtils.browserStarted(tab.linkedBrowser, firstPage);
  const stopped = BrowserTestUtils.browserStopped(tab.linkedBrowser, firstPage);

  const { TOUCH_CONTACT, TOUCH_REMOVE } = SpecialPowers.DOMWindowUtils;
  await synthesizeNativeTouch(tab.linkedBrowser, 100, 100, TOUCH_CONTACT);
  await contextMenuEventFired;
  // Give APZ some time to receive the long-tap response.
  await waitForWhile();

  await synthesizeNativeTouch(tab.linkedBrowser, 200, 100, TOUCH_CONTACT);
  await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_CONTACT);
  await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_REMOVE);

  await Promise.all([started, stopped]);

  is(
    tab.linkedBrowser.currentURI.spec,
    firstPage,
    "The swipe after the prevented contextmenu navigates back"
  );

  BrowserTestUtils.removeTab(tab);
});

// The finger moves before content responds to the long-tap, and keeps moving
// after the context menu opens. The swipe shouldn't start.
add_task(
  async function test_swipe_after_contextmenu_opens_during_gesture_does_not_navigate() {
    const firstPage = "about:about";
    const URL_ROOT = getRootDirectory(gTestPath).replace(
      "chrome://mochitests/content/",
      "http://mochi.test:8888/"
    );
    const secondPage = URL_ROOT + "helper_touchscreen_swipe_navigation.html";
    const tab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      firstPage
    );

    BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, secondPage);
    await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, secondPage);
    ok(
      tab.linkedBrowser.webNavigation.canGoBack,
      "Back navigation is available"
    );

    const contextMenuEventFired = BrowserTestUtils.waitForContentEvent(
      tab.linkedBrowser,
      "contextmenu",
      true
    );

    // Keep content busy in the contextmenu listener so that content can't
    // respond to the long-tap while the finger moves.
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      content.addEventListener(
        "contextmenu",
        () => {
          const start = content.performance.now();
          while (content.performance.now() - start < 1500) {
            // Keep the content process busy while the parent sends inputs.
          }
        },
        { once: true }
      );
      await content.wrappedJSObject.promiseApzFlushedRepaints();
    });

    let swipeStarted = false;
    const onSwipeStart = () => (swipeStarted = true);
    window.addEventListener("MozSwipeGestureStart", onSwipeStart, true);

    const contextMenu = document.getElementById("contentAreaContextMenu");
    const popupShown = BrowserTestUtils.waitForEvent(contextMenu, "popupshown");

    const { TOUCH_CONTACT, TOUCH_REMOVE } = SpecialPowers.DOMWindowUtils;
    await synthesizeNativeTouch(tab.linkedBrowser, 100, 100, TOUCH_CONTACT);
    await contextMenuEventFired;

    // Move the finger while APZ is waiting for the response from the content.
    await synthesizeNativeTouch(tab.linkedBrowser, 200, 100, TOUCH_CONTACT);

    await popupShown;
    // Give APZ some time to receive the long-tap response.
    await waitForWhile();

    // Move the finger after APZ receives the response.
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_REMOVE);

    try {
      await waitForWhile();
      ok(
        !swipeStarted,
        "The swipe doesn't start when the context menu opens during the gesture"
      );
      is(
        tab.linkedBrowser.currentURI.spec,
        secondPage,
        "The swipe doesn't navigate when the context menu opens during the gesture"
      );
    } finally {
      window.removeEventListener("MozSwipeGestureStart", onSwipeStart, true);
    }

    await closeContextMenu(contextMenu);
    BrowserTestUtils.removeTab(tab);
  }
);

// The finger moves before content responds to the long-tap, and keeps moving
// after the page prevents the contextmenu event. The swipe should start.
add_task(
  async function test_swipe_after_contextmenu_prevented_during_gesture_navigates() {
    const firstPage = "about:about";
    const URL_ROOT = getRootDirectory(gTestPath).replace(
      "chrome://mochitests/content/",
      "http://mochi.test:8888/"
    );
    const secondPage = URL_ROOT + "helper_touchscreen_swipe_navigation.html";
    const tab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      firstPage
    );

    BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, secondPage);
    await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, secondPage);
    ok(
      tab.linkedBrowser.webNavigation.canGoBack,
      "Back navigation is available"
    );

    const contextMenuEventFired = BrowserTestUtils.waitForContentEvent(
      tab.linkedBrowser,
      "contextmenu",
      true
    );

    // Keep content busy in the contextmenu listener so that content can't
    // respond to the long-tap while the finger moves.
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      content.wrappedJSObject.contextMenuHandled = new content.Promise(
        resolve => {
          content.addEventListener(
            "contextmenu",
            event => {
              const start = content.performance.now();
              while (content.performance.now() - start < 1500) {
                // Keep the content process busy while the parent sends inputs.
              }
              event.preventDefault();
              resolve();
            },
            { once: true }
          );
        }
      );
      await content.wrappedJSObject.promiseApzFlushedRepaints();
    });

    const started = BrowserTestUtils.browserStarted(
      tab.linkedBrowser,
      firstPage
    );
    const stopped = BrowserTestUtils.browserStopped(
      tab.linkedBrowser,
      firstPage
    );

    const { TOUCH_CONTACT, TOUCH_REMOVE } = SpecialPowers.DOMWindowUtils;
    await synthesizeNativeTouch(tab.linkedBrowser, 100, 100, TOUCH_CONTACT);
    await contextMenuEventFired;

    // Move the finger while APZ is waiting for the response from the content.
    await synthesizeNativeTouch(tab.linkedBrowser, 200, 100, TOUCH_CONTACT);

    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      await content.wrappedJSObject.contextMenuHandled;
    });
    // Give APZ some time to receive the long-tap response.
    await waitForWhile();

    // Move the finger after APZ receives the response.
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_REMOVE);

    await Promise.all([started, stopped]);

    is(
      tab.linkedBrowser.currentURI.spec,
      firstPage,
      "The swipe navigates back when the page prevents the contextmenu event during the gesture"
    );

    BrowserTestUtils.removeTab(tab);
  }
);

// The finger moves after APZ fires a long-tap but before content responds to
// it. The swipe has to wait for the response, because the context menu opened
// by the long-tap should prevent the swipe.
add_task(
  async function test_swipe_while_waiting_for_long_tap_response_does_not_navigate() {
    const firstPage = "about:about";
    const URL_ROOT = getRootDirectory(gTestPath).replace(
      "chrome://mochitests/content/",
      "http://mochi.test:8888/"
    );
    const secondPage = URL_ROOT + "helper_touchscreen_swipe_navigation.html";
    const tab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      firstPage
    );

    BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, secondPage);
    await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, secondPage);
    ok(
      tab.linkedBrowser.webNavigation.canGoBack,
      "Back navigation is available"
    );

    const contextMenuEventFired = BrowserTestUtils.waitForContentEvent(
      tab.linkedBrowser,
      "contextmenu",
      true
    );

    // Keep content busy in the contextmenu listener so that content can't
    // respond to the long-tap while the finger moves.
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      content.addEventListener(
        "contextmenu",
        () => {
          const start = content.performance.now();
          while (content.performance.now() - start < 1500) {
            // Keep the content process busy while the parent sends inputs.
          }
        },
        { once: true }
      );
      await content.wrappedJSObject.promiseApzFlushedRepaints();
    });

    let swipeStarted = false;
    const onSwipeStart = () => (swipeStarted = true);
    window.addEventListener("MozSwipeGestureStart", onSwipeStart, true);

    const contextMenu = document.getElementById("contentAreaContextMenu");
    const popupShown = BrowserTestUtils.waitForEvent(contextMenu, "popupshown");

    const { TOUCH_CONTACT, TOUCH_REMOVE } = SpecialPowers.DOMWindowUtils;
    await synthesizeNativeTouch(tab.linkedBrowser, 100, 100, TOUCH_CONTACT);
    await contextMenuEventFired;

    // Move the finger while APZ is waiting for the response from the content.
    await synthesizeNativeTouch(tab.linkedBrowser, 200, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_REMOVE);

    await popupShown;

    try {
      await waitForWhile();
      ok(
        !swipeStarted,
        "The swipe doesn't start while waiting for the long-tap response"
      );
      is(
        tab.linkedBrowser.currentURI.spec,
        secondPage,
        "The swipe while waiting for the long-tap response doesn't navigate"
      );
    } finally {
      window.removeEventListener("MozSwipeGestureStart", onSwipeStart, true);
    }

    await closeContextMenu(contextMenu);
    BrowserTestUtils.removeTab(tab);
  }
);

// The finger is lifted before content responds to the long-tap, and the page
// prevents the contextmenu event. The touchmove stays in APZ's queue until the
// long-tap result arrives, so APZ can still tell the widget that the swipe is
// allowed.
add_task(
  async function test_swipe_while_waiting_for_prevented_long_tap_response_navigates() {
    const firstPage = "about:about";
    const URL_ROOT = getRootDirectory(gTestPath).replace(
      "chrome://mochitests/content/",
      "http://mochi.test:8888/"
    );
    const secondPage = URL_ROOT + "helper_touchscreen_swipe_navigation.html";
    const tab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      firstPage
    );

    BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, secondPage);
    await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, secondPage);
    ok(
      tab.linkedBrowser.webNavigation.canGoBack,
      "Back navigation is available"
    );

    const contextMenuEventFired = BrowserTestUtils.waitForContentEvent(
      tab.linkedBrowser,
      "contextmenu",
      true
    );

    // Keep content busy in the contextmenu listener so that content can't
    // respond to the long-tap while the finger moves.
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      content.wrappedJSObject.contextMenuHandled = new content.Promise(
        resolve => {
          content.addEventListener(
            "contextmenu",
            event => {
              const start = content.performance.now();
              while (content.performance.now() - start < 1500) {
                // Keep the content process busy while the parent sends inputs.
              }
              event.preventDefault();
              resolve();
            },
            { once: true }
          );
        }
      );
      await content.wrappedJSObject.promiseApzFlushedRepaints();
    });

    const started = BrowserTestUtils.browserStarted(
      tab.linkedBrowser,
      firstPage
    );
    const stopped = BrowserTestUtils.browserStopped(
      tab.linkedBrowser,
      firstPage
    );

    const { TOUCH_CONTACT, TOUCH_REMOVE } = SpecialPowers.DOMWindowUtils;
    await synthesizeNativeTouch(tab.linkedBrowser, 100, 100, TOUCH_CONTACT);
    await contextMenuEventFired;

    // Move the finger while APZ is waiting for the response from the content.
    await synthesizeNativeTouch(tab.linkedBrowser, 200, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_REMOVE);

    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      await content.wrappedJSObject.contextMenuHandled;
    });

    await Promise.all([started, stopped]);

    is(
      tab.linkedBrowser.currentURI.spec,
      firstPage,
      "The swipe navigates back when the page prevents the contextmenu event after the gesture"
    );

    BrowserTestUtils.removeTab(tab);
  }
);

// Same as test_swipe_while_waiting_for_prevented_long_tap_response_navigates,
// but the long-tap times out instead of content responding to it. The swipe
// shouldn't start, because APZ doesn't know whether the context menu will open.
// It shouldn't start later on another input, e.g. a wheel, either.
add_task(
  async function test_swipe_while_long_tap_response_times_out_does_not_navigate() {
    await SpecialPowers.pushPrefEnv({
      // Shorter than the busy loop below, so that the long-tap times out.
      set: [["apz.content_response_timeout", 1000]],
    });

    const firstPage = "about:about";
    const URL_ROOT = getRootDirectory(gTestPath).replace(
      "chrome://mochitests/content/",
      "http://mochi.test:8888/"
    );
    const secondPage = URL_ROOT + "helper_touchscreen_swipe_navigation.html";
    const tab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      firstPage
    );

    BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, secondPage);
    await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, secondPage);
    ok(
      tab.linkedBrowser.webNavigation.canGoBack,
      "Back navigation is available"
    );

    const contextMenuEventFired = BrowserTestUtils.waitForContentEvent(
      tab.linkedBrowser,
      "contextmenu",
      true
    );

    // Keep content busy in the contextmenu listener longer than the content
    // response timeout. The page prevents the contextmenu event so that the
    // context menu doesn't open after the busy loop.
    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      content.wrappedJSObject.contextMenuHandled = new content.Promise(
        resolve => {
          content.addEventListener(
            "contextmenu",
            event => {
              const start = content.performance.now();
              while (content.performance.now() - start < 1500) {
                // Keep the content process busy while the long-tap times out.
              }
              event.preventDefault();
              resolve();
            },
            { once: true }
          );
        }
      );
      await content.wrappedJSObject.promiseApzFlushedRepaints();
    });

    let swipeStarted = false;
    const onSwipeStart = () => (swipeStarted = true);
    window.addEventListener("MozSwipeGestureStart", onSwipeStart, true);

    const { TOUCH_CONTACT, TOUCH_REMOVE } = SpecialPowers.DOMWindowUtils;
    await synthesizeNativeTouch(tab.linkedBrowser, 100, 100, TOUCH_CONTACT);
    await contextMenuEventFired;

    // Move and lift the finger before the long-tap times out, so that no touch
    // input follows the timeout.
    await synthesizeNativeTouch(tab.linkedBrowser, 200, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_CONTACT);
    await synthesizeNativeTouch(tab.linkedBrowser, 300, 100, TOUCH_REMOVE);

    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      await content.wrappedJSObject.contextMenuHandled;
    });

    // Input of any type runs the queue of APZ.
    await synthesizeNativeWheel(tab.linkedBrowser, 100, 100, 0, -1);

    try {
      await waitForWhile();
      ok(!swipeStarted, "The swipe doesn't start when the long-tap times out");
      is(
        tab.linkedBrowser.currentURI.spec,
        secondPage,
        "The swipe doesn't navigate when the long-tap times out"
      );
    } finally {
      window.removeEventListener("MozSwipeGestureStart", onSwipeStart, true);
    }

    BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
);
