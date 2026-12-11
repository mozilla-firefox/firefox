/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Waits for the browser's visibility state to match the expected value and
 * returns whether the document lets its images animate.
 *
 * @param {Browser} browser
 *   The browser to check.
 * @param {boolean} visible
 *   Whether to wait for the visible or hidden state.
 * @returns {Promise<boolean>}
 *   The imageAnimationState value after entering the expected state.
 */
async function getAnimationStateAfterVisibilityChange(browser, visible) {
  return SpecialPowers.spawn(browser, [visible], async isVisible => {
    await ContentTaskUtils.waitForCondition(() => {
      return isVisible
        ? content.document.visibilityState == "visible"
        : content.document.visibilityState != "visible";
    });
    return content.document.imageAnimationState;
  });
}

/**
 * Tests that image animations are stopped when about:newtab is backgrounded
 * and resumed when it is foregrounded.
 */
add_task(async function test_newtab_animation_stopped_when_backgrounded() {
  let newtab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:newtab",
    false
  );

  let foregroundTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "https://example.com"
  );

  let browser = newtab.linkedBrowser;

  let animating = await getAnimationStateAfterVisibilityChange(browser, false);

  Assert.equal(
    animating,
    false,
    "Animation should be stopped when newtab is backgrounded"
  );

  await BrowserTestUtils.switchTab(gBrowser, newtab);

  animating = await getAnimationStateAfterVisibilityChange(browser, true);

  Assert.equal(
    animating,
    true,
    "Animation should resume when newtab is foregrounded"
  );

  await BrowserTestUtils.switchTab(gBrowser, foregroundTab);

  animating = await getAnimationStateAfterVisibilityChange(browser, false);

  Assert.equal(
    animating,
    false,
    "Animation should be stopped again when newtab is backgrounded"
  );

  BrowserTestUtils.removeTab(foregroundTab);
  BrowserTestUtils.removeTab(newtab);
});

/**
 * Tests that a backgrounded about:newtab only stops its own animations, so a
 * wallpaper image it shares with a visible about:newtab keeps animating.
 */
add_task(async function test_newtab_animation_kept_while_another_is_visible() {
  let firstNewtab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:newtab",
    false
  );
  let secondNewtab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:newtab",
    false
  );

  Assert.ok(
    !(await getAnimationStateAfterVisibilityChange(
      firstNewtab.linkedBrowser,
      false
    )),
    "Animation should stop in the hidden newtab"
  );
  Assert.ok(
    await getAnimationStateAfterVisibilityChange(
      secondNewtab.linkedBrowser,
      true
    ),
    "Animation should continue in the visible newtab"
  );

  await BrowserTestUtils.switchTab(gBrowser, firstNewtab);

  Assert.ok(
    await getAnimationStateAfterVisibilityChange(
      firstNewtab.linkedBrowser,
      true
    ),
    "Animation should resume when the newtab is foregrounded again"
  );
  Assert.ok(
    !(await getAnimationStateAfterVisibilityChange(
      secondNewtab.linkedBrowser,
      false
    )),
    "Animation should stop in the newly hidden newtab"
  );

  BrowserTestUtils.removeTab(secondNewtab);
  BrowserTestUtils.removeTab(firstNewtab);
});
