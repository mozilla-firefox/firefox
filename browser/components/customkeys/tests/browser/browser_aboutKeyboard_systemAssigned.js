/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { CustomKeys } = ChromeUtils.importESModule(
  "moz-src:///browser/components/customkeys/CustomKeys.sys.mjs"
);

// Test a shortcut that the operating system assigned: about:keyboard says so
// and does not offer to change it.
add_task(async function testSystemAssignedKey() {
  const keyEl = document.getElementById("key_selectTab1");
  simulateSystemAssignment(keyEl, "accel,alt,shift", "Y");
  registerCleanupFunction(() => simulateSystemAssignmentRemoval(keyEl));
  await BrowserTestUtils.withNewTab("about:keyboard", async tab => {
    await SpecialPowers.spawn(tab, [], async () => {
      if (!content.document.getElementById("table").firstElementChild) {
        await ContentTaskUtils.waitForEvent(
          content,
          "CustomKeysUpdate",
          false,
          null,
          true
        );
      }
      const row = content.document.querySelector(
        '.key[data-id="key_selectTab1"]'
      );
      ok(row.classList.contains("system-assigned"), "Row is system assigned");
      ok(
        !row.classList.contains("customized"),
        "Row is not shown as customized"
      );
      is(
        row.querySelector(".text-deemphasized").getAttribute("data-l10n-id"),
        "customkeys-key-system-assigned",
        "Row explains where the shortcut comes from"
      );
      ok(
        row
          .querySelector(".currentShortcut")
          .wrappedJSObject.value.endsWith("Y"),
        "Row shows the assigned shortcut"
      );
      for (const button of ["change", "clear", "reset"]) {
        ok(
          ContentTaskUtils.isHidden(row.querySelector(`.${button}`)),
          `The ${button} button is hidden`
        );
      }
      // The first category is still animating open. The harness fails a test
      // that ends while vsync is enabled, so wait for the animation to end.
      await Promise.allSettled(
        content.document.getAnimations().map(animation => animation.finished)
      );
    });
  });
  simulateSystemAssignmentRemoval(keyEl);
  ok(
    !CustomKeys.isSystemAssigned(keyEl),
    "key_selectTab1 is no longer assigned"
  );
});

// Test a shortcut that about:keyboard can't change, such as "Copy", once the
// operating system assigned it: about:keyboard says where it comes from.
add_task(async function testSystemAssignedInternalKey() {
  // The keys that are internal by default all have menu bar items, and on macOS
  // the widget code rewrites a menu item's key element to match its shortcut in
  // System Settings, which would undo the simulated assignment. key_selectTab1
  // has no menu item, so it is marked internal for this test instead.
  const keyEl = document.getElementById("key_selectTab1");
  keyEl.setAttribute("internal", "true");
  simulateSystemAssignment(keyEl, "accel,alt,shift", "Y");
  registerCleanupFunction(() => {
    simulateSystemAssignmentRemoval(keyEl);
    keyEl.removeAttribute("internal");
  });
  await BrowserTestUtils.withNewTab("about:keyboard", async tab => {
    await SpecialPowers.spawn(tab, [], async () => {
      if (!content.document.getElementById("table").firstElementChild) {
        await ContentTaskUtils.waitForEvent(
          content,
          "CustomKeysUpdate",
          false,
          null,
          true
        );
      }
      const row = content.document.querySelector(
        '.key[data-id="key_selectTab1"]'
      );
      ok(row.classList.contains("system-assigned"), "Row is system assigned");
      is(
        row.querySelector(".text-deemphasized").getAttribute("data-l10n-id"),
        "customkeys-key-system-assigned",
        "Row explains where the shortcut comes from"
      );
      for (const button of ["change", "clear", "reset"]) {
        ok(
          ContentTaskUtils.isHidden(row.querySelector(`.${button}`)),
          `The ${button} button is hidden`
        );
      }
      await Promise.allSettled(
        content.document.getAnimations().map(animation => animation.finished)
      );
    });
  });
  simulateSystemAssignmentRemoval(keyEl);
  keyEl.removeAttribute("internal");
});

// Test that about:keyboard shows shortcut changes made while it is open.
add_task(async function testChangesWhileOpen() {
  const keyEl = document.getElementById("key_selectTab1");
  registerCleanupFunction(() => {
    simulateSystemAssignmentRemoval(keyEl);
    CustomKeys.resetKey("key_selectTab1");
  });
  await BrowserTestUtils.withNewTab("about:keyboard", async tab => {
    await SpecialPowers.spawn(tab, [], async () => {
      if (!content.document.getElementById("table").firstElementChild) {
        await ContentTaskUtils.waitForEvent(
          content,
          "CustomKeysUpdate",
          false,
          null,
          true
        );
      }
    });
    // Waits until the row's classes match, then reads the row.
    const rowWhen = (className, isSet) =>
      SpecialPowers.spawn(tab, [className, isSet], async (name, set) => {
        const row = content.document.querySelector(
          '.key[data-id="key_selectTab1"]'
        );
        await ContentTaskUtils.waitForMutationCondition(
          row,
          { attributeFilter: ["class"] },
          () => row.classList.contains(name) == set
        );
        return {
          shortcut: row.querySelector(".currentShortcut").wrappedJSObject.value,
          description: row
            .querySelector(".key-description")
            .getAttribute("data-l10n-id"),
        };
      });

    simulateSystemAssignment(keyEl, "accel,alt,shift", "Y");
    let row = await rowWhen("system-assigned", true);
    is(
      row.description,
      "customkeys-key-system-assigned",
      "Row explains where the shortcut comes from"
    );
    ok(row.shortcut.endsWith("Y"), "Row shows the assigned shortcut");

    simulateSystemAssignmentRemoval(keyEl);
    row = await rowWhen("system-assigned", false);
    is(row.description, null, "Row no longer has a description");

    CustomKeys.changeKey("key_selectTab1", {
      modifiers: consts.unusedModifiers,
      key: consts.unusedKey,
    });
    row = await rowWhen("customized", true);
    is(row.shortcut, consts.unusedDisplay, "Row shows the changed shortcut");

    CustomKeys.resetKey("key_selectTab1");
    await rowWhen("customized", false);

    await SpecialPowers.spawn(tab, [], async () => {
      // The first category is still animating open. The harness fails a test
      // that ends while vsync is enabled, so wait for the animation to end.
      await Promise.allSettled(
        content.document.getAnimations().map(animation => animation.finished)
      );
    });
  });
});

// Test that about:keyboard keeps showing shortcut changes after its tab moved
// to another window.
add_task(async function testChangesAfterMovingTab() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:keyboard"
  );
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    if (!content.document.getElementById("table").firstElementChild) {
      await ContentTaskUtils.waitForEvent(
        content,
        "CustomKeysUpdate",
        false,
        null,
        true
      );
    }
  });
  const newWindowPromise = BrowserTestUtils.waitForNewWindow();
  gBrowser.replaceTabWithWindow(tab);
  const newWindow = await newWindowPromise;
  const browser = newWindow.gBrowser.selectedBrowser;
  const keyEl = newWindow.document.getElementById("key_selectTab1");
  registerCleanupFunction(() => simulateSystemAssignmentRemoval(keyEl));

  const rowWhen = (className, isSet) =>
    SpecialPowers.spawn(browser, [className, isSet], async (name, set) => {
      const row = content.document.querySelector(
        '.key[data-id="key_selectTab1"]'
      );
      await ContentTaskUtils.waitForMutationCondition(
        row,
        { attributeFilter: ["class"] },
        () => row.classList.contains(name) == set
      );
      return row.querySelector(".currentShortcut").wrappedJSObject.value;
    });

  simulateSystemAssignment(keyEl, "accel,alt,shift", "Y");
  ok(
    (await rowWhen("system-assigned", true)).endsWith("Y"),
    "Row shows the assignment made in the new window"
  );
  simulateSystemAssignmentRemoval(keyEl);
  await rowWhen("system-assigned", false);
  ok(true, "Row shows that the assignment was removed");

  await SpecialPowers.spawn(browser, [], async () => {
    // The first category may still be animating open. The harness fails a
    // test that ends while vsync is enabled, so wait for the animation to end.
    await Promise.allSettled(
      content.document.getAnimations().map(animation => animation.finished)
    );
  });
  await BrowserTestUtils.closeWindow(newWindow);
});
