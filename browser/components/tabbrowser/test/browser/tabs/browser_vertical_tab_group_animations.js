/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SidebarTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/SidebarTestUtils.sys.mjs"
);
SidebarTestUtils.init(this);

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.tabs.groups.enabled", true],
      ["browser.tabs.groups.animation.enabled", true],
      ["sidebar.revamp", true],
      ["sidebar.verticalTabs", true],
      ["ui.prefersReducedMotion", 0],
    ],
  });
  await SidebarTestUtils.waitForTabstripOrientation(window, "vertical");
});

/**
 * Runs a task with grouped tabs, then removes the group.
 *
 * @param {function(MozTabbrowserTabGroup, MozTabbrowserTab[]): Promise<void>} task
 * @param {object} [options]
 * @param {boolean} [options.selectTab=false]
 *   Whether a tab in the group should be selected.
 * @returns {Promise<void>}
 */
async function withTabGroup(task, { selectTab = false } = {}) {
  const tabs = Array.from({ length: 3 }, () =>
    BrowserTestUtils.addTab(gBrowser, "about:blank", { skipAnimation: true })
  );
  const group = gBrowser.addTabGroup(tabs);
  try {
    if (selectTab) {
      await BrowserTestUtils.switchTab(gBrowser, tabs[0]);
    }
    await window.promiseDocumentFlushed(() => {});
    await task(group, tabs);
  } finally {
    await TabGroupTestUtils.removeTabGroup(group);
  }
}

/**
 * Gets the grid row transitions on the group's tabs.
 *
 * @param {MozTabbrowserTabGroup} group
 * @returns {CSSTransition[]}
 */
function getHeightAnimations(group) {
  return group.tabs.flatMap(tab =>
    tab
      .getAnimations()
      .filter(
        animation =>
          CSSTransition.isInstance(animation) &&
          animation.transitionProperty == "grid-template-rows"
      )
  );
}

/**
 * Gets the grid row transitions on the group's overflow counter.
 *
 * @param {MozTabbrowserTabGroup} group
 * @returns {CSSTransition[]}
 */
function getCounterAnimations(group) {
  return group.overflowContainer
    .getAnimations()
    .filter(
      animation =>
        CSSTransition.isInstance(animation) &&
        animation.transitionProperty == "grid-template-rows"
    );
}

/**
 * Gets the padding transition on the group's label.
 *
 * @param {MozTabbrowserTabGroup} group
 * @returns {CSSTransition}
 */
function getLabelPaddingAnimation(group) {
  return group.labelElement
    .closest(".tab-group-label-container")
    .getAnimations()
    .find(
      animation =>
        CSSTransition.isInstance(animation) &&
        animation.transitionProperty == "padding-bottom"
    );
}

/**
 * Pauses each tab's height transition and waits for the pause to take effect.
 *
 * @param {MozTabbrowserTabGroup} group
 * @returns {Promise<CSSTransition[]>}
 */
async function pauseHeightAnimations(group) {
  const animations = getHeightAnimations(group);
  const backgroundTabs = group.tabs.filter(
    tab => !tab.matches("[visuallyselected], [multiselected]")
  );
  Assert.equal(
    animations.length,
    backgroundTabs.length,
    "Each background tab has a height transition"
  );
  for (const animation of animations) {
    animation.pause();
  }
  await Promise.all(animations.map(animation => animation.ready));
  return animations;
}

/**
 * Pauses the counter's height transition and waits for the pause to take effect.
 *
 * @param {MozTabbrowserTabGroup} group
 * @returns {Promise<CSSTransition>}
 */
async function pauseCounterAnimation(group) {
  const [animation] = getCounterAnimations(group);
  Assert.ok(animation, "The overflow counter has a height transition");
  animation.pause();
  await animation.ready;
  return animation;
}

add_task(async function test_expand_and_collapse() {
  await withTabGroup(async (group, tabs) => {
    const tabMaxHeight = tabs[0].getBoundingClientRect().height;
    const label = group.labelElement.closest(".tab-group-label-container");
    const labelMaxPadding = parseFloat(getComputedStyle(label).paddingBlockEnd);
    for (const collapsed of [true, false]) {
      // Start collapsing or expanding the group's elements (tabs + label).
      let animationComplete = false;
      const completed = BrowserTestUtils.waitForEvent(
        group,
        "TabGroupAnimationComplete"
      ).then(() => (animationComplete = true));
      group.collapsed = collapsed;

      // Pause animations halfway to inspect.
      const tabAnimations = await pauseHeightAnimations(group);
      const labelAnimation = getLabelPaddingAnimation(group);
      Assert.ok(labelAnimation, "The label spacing has a transition");
      labelAnimation.pause();
      await labelAnimation.ready;
      labelAnimation.currentTime =
        labelAnimation.effect.getComputedTiming().duration / 2;
      for (const tabAnimation of tabAnimations) {
        tabAnimation.currentTime =
          tabAnimation.effect.getComputedTiming().duration / 2;
      }
      const labelPadding = parseFloat(getComputedStyle(label).paddingBlockEnd);
      Assert.greater(labelPadding, 0, "The label retains intermediate spacing");
      Assert.less(
        labelPadding,
        labelMaxPadding,
        "The label spacing is between its expanded and collapsed values"
      );
      const height = tabs[0].getBoundingClientRect().height;
      Assert.greater(
        height,
        0,
        "The tabs remain rendered during the transition"
      );
      Assert.less(
        height,
        tabMaxHeight,
        "The tabs occupy an intermediate height"
      );
      // Complete the animations.
      for (const tabAnimation of tabAnimations) {
        tabAnimation.finish();
      }
      await TestUtils.waitForTick();
      Assert.ok(
        !animationComplete,
        "The group waits for the label spacing transition"
      );
      labelAnimation.finish();
      await completed;
      for (const tab of tabs) {
        Assert.ok(
          collapsed
            ? BrowserTestUtils.isHidden(tab)
            : BrowserTestUtils.isVisible(tab),
          "Tab visibility matches the completed group state"
        );
      }
      Assert.equal(
        getHeightAnimations(group).length,
        0,
        "No height transition remains"
      );
    }
  });
});

add_task(async function test_expand_and_collapse_with_selected_tab() {
  await withTabGroup(
    async (group, tabs) => {
      const selectedTabHeight = tabs[0].getBoundingClientRect().height;
      const counter = group.overflowContainer;

      // Even when hidden, the overflow count is localized and rendered.
      // Wait for that process to complete, so that we are stable before
      // toggling the collapsed state.
      await BrowserTestUtils.waitForMutationCondition(
        group.overflowCountLabel,
        { characterData: true },
        ({ textContent }) => !!textContent,
        { msg: "Overflow count is rendered" }
      );

      for (const collapsed of [true, false]) {
        // Start collapsing or expanding the group's elements (tabs + overflow counter).
        const counterMaxHeight = counter.getBoundingClientRect().height;
        let animationComplete = false;
        const completed = BrowserTestUtils.waitForEvent(
          group,
          "TabGroupAnimationComplete"
        ).then(() => (animationComplete = true));
        group.collapsed = collapsed;

        // Pause animations halfway to inspect.
        const tabAnimations = await pauseHeightAnimations(group);
        const counterAnimation = await pauseCounterAnimation(group);
        counterAnimation.currentTime =
          counterAnimation.effect.getComputedTiming().duration / 2;
        const counterIntermediateHeight =
          counter.getBoundingClientRect().height;
        Assert.greater(
          counterIntermediateHeight,
          0,
          "The counter occupies height during its transition"
        );
        if (!collapsed) {
          Assert.less(
            counterIntermediateHeight,
            counterMaxHeight,
            "The counter shrinks during expansion"
          );
        }
        Assert.equal(
          tabs[0].getBoundingClientRect().height,
          selectedTabHeight,
          "The selected tab retains its full height"
        );

        // Complete the animations.
        for (const animation of tabAnimations) {
          animation.finish();
        }
        await TestUtils.waitForTick();
        Assert.ok(!animationComplete, "The group waits for the counter");
        counterAnimation.finish();
        await completed;
        Assert.ok(
          collapsed
            ? BrowserTestUtils.isVisible(counter)
            : BrowserTestUtils.isHidden(counter),
          "The counter is visible only in the partially collapsed group"
        );
        if (collapsed) {
          Assert.greater(
            counter.getBoundingClientRect().height,
            counterIntermediateHeight,
            "The counter reaches its full height"
          );
        }
      }
    },
    { selectTab: true }
  );
});

add_task(async function test_reverse_transition_before_flush() {
  const win = await BrowserTestUtils.openNewBrowserWindow();
  await SidebarTestUtils.waitForTabstripOrientation(win, "vertical");
  const { gBrowser } = win;
  const backgroundTab = gBrowser.selectedTab;
  await BrowserTestUtils.withNewTab({ gBrowser }, async () => {
    await BrowserTestUtils.allTabOpenAnimationsFinished(win);
    const group = gBrowser.addTabGroup([backgroundTab]);
    await win.promiseDocumentFlushed(() => {});

    // Rapidly toggle between collapsed and expanded state.
    let completionCount = 0;
    group.addEventListener(
      "TabGroupAnimationComplete",
      () => completionCount++
    );
    const completed = BrowserTestUtils.waitForEvent(
      group,
      "TabGroupAnimationComplete"
    );
    group.collapsed = true;
    group.collapsed = false;
    await completed;
    await new Promise(resolve => {
      win.requestAnimationFrame(() => {
        win.requestAnimationFrame(resolve);
      });
    });
    Assert.equal(completionCount, 2, "Both toggles report completion");
    Assert.ok(!group.collapsed, "The group remains expanded");

    // Animations are complete, tab strip should be able to scroll on overflow.
    const { tabContainer, selectedTab } = gBrowser;
    const { arrowScrollbox } = tabContainer;
    Assert.ok(!tabContainer.overflowing, "The strip starts without overflow");
    await BrowserTestUtils.overflowTabs(null, win, { overflowTabFactor: 3 });
    await TestUtils.waitForCondition(() => {
      const selectedTabRect = selectedTab.getBoundingClientRect();
      const scrollRect = arrowScrollbox.scrollbox.getBoundingClientRect();
      return (
        arrowScrollbox.scrollPosition > 0 &&
        selectedTabRect.top >= scrollRect.top &&
        selectedTabRect.bottom <= scrollRect.bottom
      );
    }, "Overflow scrolls the selected tab into view after the reversal");
  });

  await BrowserTestUtils.closeWindow(win);
});

async function test_reduced_motion(selectTab) {
  await withTabGroup(
    async group => {
      // Enable reduced motion while an animation is in progress to cancel it.
      let completed = BrowserTestUtils.waitForEvent(
        group,
        "TabGroupAnimationComplete"
      );
      group.collapsed = true;
      await pauseHeightAnimations(group);
      if (selectTab) {
        await pauseCounterAnimation(group);
      }
      await SpecialPowers.pushPrefEnv({
        set: [["ui.prefersReducedMotion", 1]],
      });
      await completed;
      Assert.ok(gReduceMotion, "Reduced motion is enabled");
      Assert.equal(
        getHeightAnimations(group).length,
        0,
        "Enabling reduced motion ends the height transitions"
      );
      if (selectTab) {
        Assert.equal(
          getCounterAnimations(group).length,
          0,
          "Reduced motion cancels the counter transition"
        );
      }
      // With reduced motion enabled, ensure that collapsed state updates immediately.
      for (const collapsed of [false, true]) {
        completed = BrowserTestUtils.waitForEvent(
          group,
          "TabGroupAnimationComplete"
        );
        group.collapsed = collapsed;
        Assert.equal(
          getHeightAnimations(group).length,
          0,
          "Reduced motion skips the height transitions"
        );
        if (selectTab) {
          Assert.equal(
            getCounterAnimations(group).length,
            0,
            "Reduced motion skips counter transitions"
          );
        }
        await completed;
      }

      await SpecialPowers.popPrefEnv();
    },
    { selectTab }
  );
}

add_task(async function test_reduced_motion_without_selected_tab() {
  await test_reduced_motion(false);
});

add_task(async function test_reduced_motion_with_selected_tab() {
  await test_reduced_motion(true);
});
