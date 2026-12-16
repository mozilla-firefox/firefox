/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

Services.scriptloader.loadSubScript(
  getRootDirectory(gTestPath) + "head_EyeDropper.js",
  this
);

add_task(async function open_with_already_aborted_signal() {
  await BrowserTestUtils.withNewTab(PAGE_URL, async browser => {
    const pickedResult = new EyeDropperOverlay(browser).open({
      signal: AbortSignal.abort(),
    });

    is(await pickedResult, null, "Nothing was picked");
    ok(!getActiveEyeDropperForTests(window), "The eyedropper is not opened");
  });
});

add_task(async function one_eyedropper_per_window() {
  await BrowserTestUtils.withNewTab(PAGE_URL, async browser => {
    const { pickedResult: firstResult } = await openEyeDropper(browser);
    const firstEyeDropper = getActiveEyeDropperForTests(window);
    ok(firstEyeDropper, "The eyedropper is opened");

    const { pickedResult: secondResult } = await openEyeDropper(browser);
    is(
      await firstResult,
      null,
      "Opening another eyedropper dismisses the first one"
    );
    const secondEyeDropper = getActiveEyeDropperForTests(window);
    isnot(firstEyeDropper, secondEyeDropper, "Should open different instance");

    EventUtils.synthesizeKey("KEY_Escape");

    is(await secondResult, null, "Nothing was picked");
  });
});

add_task(async function open_only_once() {
  await BrowserTestUtils.withNewTab(PAGE_URL, async browser => {
    const eyeDropper = new EyeDropperOverlay(browser);
    const pickedResult = eyeDropper.open();
    await waitForEyeDropperOpen(browser.ownerDocument);
    ok(getActiveEyeDropperForTests(window), "The eyedropper is opened");

    await Assert.rejects(
      eyeDropper.open(),
      /can only be called once/,
      "Opening again while the eyedropper is shown is rejected"
    );
    is(
      getActiveEyeDropperForTests(window),
      eyeDropper,
      "The eyedropper that was opened is still shown"
    );

    EventUtils.synthesizeKey("KEY_Escape");
    is(await pickedResult, null, "Nothing was picked");
    ok(!getActiveEyeDropperForTests(window), "The eyedropper is not opened");

    await Assert.rejects(
      eyeDropper.open(),
      /can only be called once/,
      "Opening again after the eyedropper was dismissed is rejected"
    );
  });
});

add_task(async function eyedropper_initial_position() {
  await BrowserTestUtils.withNewTab(PAGE_URL, async browser => {
    info("Open the eyedropper with the cursor over the page");
    EventUtils.synthesizeMouse(browser, 300, 150, { type: "mousemove" });
    let { eyeDropper, pickedResult } = await openEyeDropper(browser);

    info("Check magnifier position");
    await checkMagnifierPosition(eyeDropper, browser, 300, 150);

    EventUtils.synthesizeKey("KEY_Escape");
    is(await pickedResult, null, "Nothing was picked");

    info("Open the eyedropper with the cursor over the browser UI");
    EventUtils.synthesizeMouseAtCenter(document.getElementById("nav-bar"), {
      type: "mousemove",
    });
    ({ eyeDropper, pickedResult } = await openEyeDropper(browser));

    info("Check magnifier position");
    await checkMagnifierPosition(eyeDropper, browser);

    EventUtils.synthesizeKey("KEY_Escape");
    is(await pickedResult, null, "Nothing was picked");
  });
});

add_task(async function eyedropper_update_with_mousemove() {
  await BrowserTestUtils.withNewTab(PAGE_URL, async browser => {
    EventUtils.synthesizeMouse(browser, 100, 100, { type: "mousemove" });

    const { eyeDropper, pickedResult } = await openEyeDropper(browser);

    info("check the displayed color on initial position");
    await checkMagnifierPosition(eyeDropper, browser, 100, 100);
    await checkEyeDropperDisplayedColor(eyeDropper, RED);

    for (const [x, y, color] of [
      [300, 100, GREEN],
      [100, 300, BLUE],
      [300, 300, YELLOW],
      [100, 100, RED],
    ]) {
      info(`Move cursor to (${x}, ${y}) and check the displayed color`);
      EventUtils.synthesizeMouse(browser, x, y, { type: "mousemove" });
      await checkMagnifierPosition(eyeDropper, browser, x, y);
      await checkEyeDropperDisplayedColor(eyeDropper, color);
    }

    EventUtils.synthesizeKey("KEY_Escape");
    is(await pickedResult, null, "Nothing was picked");
  });
});

// Synthesized touches go through APZ like real ones, so they reach the
// eyedropper asynchronously, and a tap gets its mouse events only from APZ.
async function withAsyncTouches(aTask) {
  await SpecialPowers.pushPrefEnv({
    set: [["test.events.async.enabled", true]],
  });
  try {
    await BrowserTestUtils.withNewTab(PAGE_URL, aTask);
  } finally {
    await SpecialPowers.popPrefEnv();
  }
}

add_task(async function eyedropper_update_with_touch() {
  await withAsyncTouches(async browser => {
    const { eyeDropper, pickedResult } = await openEyeDropper(browser);

    // The eyedropper's listener on the host runs before the one added here.
    const host = document.querySelector(".eyedropper-host");
    const touchAndWait = async (type, x, y) => {
      const pointerType = type == "touchstart" ? "pointerdown" : "pointermove";
      const pointerEvent = BrowserTestUtils.waitForEvent(host, pointerType);
      EventUtils.synthesizeTouch(browser, x, y, { type });
      await pointerEvent;
      await checkMagnifierPosition(eyeDropper, browser, x, y);
    };

    info("Touch the page and check the displayed color");
    await touchAndWait("touchstart", 100, 100);
    await checkEyeDropperDisplayedColor(eyeDropper, RED);

    for (const [x, y, color] of [
      [300, 100, GREEN],
      [100, 300, BLUE],
      [300, 300, YELLOW],
    ]) {
      info(`Move the finger to (${x}, ${y}) and check the displayed color`);
      await touchAndWait("touchmove", x, y);
      await checkEyeDropperDisplayedColor(eyeDropper, color);
    }
    const pointerUp = BrowserTestUtils.waitForEvent(host, "pointerup");
    EventUtils.synthesizeTouch(browser, 300, 300, { type: "touchend" });
    await pointerUp;

    EventUtils.synthesizeKey("KEY_Escape");
    is(await pickedResult, null, "Nothing was picked");
  });
});

add_task(async function eyedropper_pick_with_tap() {
  await withAsyncTouches(async browser => {
    await watchPageInput(browser);
    const { pickedResult } = await openEyeDropper(browser);

    AccessibilityUtils.setEnv({
      mustHaveAccessibleRule: false,
    });
    EventUtils.synthesizeTouch(browser, 300, 300, {});
    Assert.deepEqual(
      await pickedResult,
      YELLOW,
      "picked the color under the finger"
    );
    AccessibilityUtils.resetEnv();
    ok(!getActiveEyeDropperForTests(window), "The eyedropper should be closed");
    Assert.deepEqual(
      await readPageInput(browser),
      [],
      "The page did not see the interaction"
    );
  });
});

add_task(async function eyedropper_pick_with_mouse() {
  await BrowserTestUtils.withNewTab(PAGE_URL, async browser => {
    await watchPageInput(browser);
    const { eyeDropper, pickedResult } = await openEyeDropper(browser);

    EventUtils.synthesizeMouse(browser, 100, 100, { type: "mousemove" });
    await checkMagnifierPosition(eyeDropper, browser, 100, 100);
    await checkEyeDropperDisplayedColor(eyeDropper, RED);

    EventUtils.synthesizeMouse(browser, 300, 300, { type: "mousemove" });
    // XXX disable the accessibility for now.
    AccessibilityUtils.setEnv({
      mustHaveAccessibleRule: false,
    });
    EventUtils.synthesizeMouse(browser, 300, 300, {});
    AccessibilityUtils.resetEnv();
    Assert.deepEqual(
      await pickedResult,
      YELLOW,
      "picked the color under the cursor"
    );
    ok(!getActiveEyeDropperForTests(window), "The eyedropper should be closed");
    Assert.deepEqual(
      await readPageInput(browser),
      [],
      "The page did not see the interaction"
    );
  });
});
