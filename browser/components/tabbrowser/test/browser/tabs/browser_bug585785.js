add_task(async function () {
  // Force-enable tab animations.
  await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 0]] });

  let tab = BrowserTestUtils.addTab(gBrowser);
  isnot(
    tab.getAttribute("fadein"),
    "true",
    "newly opened tab is yet to fade in"
  );

  // Try to remove the tab right before the opening animation's first frame
  await new Promise(resolve => window.requestAnimationFrame(resolve));

  is(tab.getAttribute("fadein"), "true", "tab opening animation initiated");

  info(window.getComputedStyle(tab).maxWidth);
  gBrowser.removeTab(tab, { animate: true });
  if (!tab.parentNode) {
    ok(
      true,
      "tab removed synchronously since the opening animation hasn't moved yet"
    );
    return;
  }

  info(
    "tab didn't close immediately, so the tab opening animation must have started moving"
  );
  info("waiting for the tab to close asynchronously");
  await BrowserTestUtils.waitForEvent(tab, "TabAnimationEnd");
  await TestUtils.waitForTick();
  ok(!tab.parentNode, "tab removed asynchronously");
});
