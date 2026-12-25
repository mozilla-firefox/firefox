/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../file_gtk_im_context_emulator_base.js */

// This file is for testing GTK IME bugs that only happen in e10s mode.
// For bugs that also occur in chrome documents, it's easier to write a chrome
// test in ../test_gtk_ime_input.html

Services.scriptloader.loadSubScript(
  "chrome://mochitests/content/browser/widget/tests/browser/file_gtk_im_context_emulator_base.js",
  this
);

// This is set to true when gtk_im_context_reset is called, and
// back to false at the start of every task.
let didResetIME = false;
SimpleTest.registerTaskCleanupFunction(() => {
  didResetIME = false;
});

const emulator = new (class extends GtkIMContextEmulatorBase {
  onReset() {
    didResetIME = true;
  }
})();
emulator.attachForTestTo(window);

// Test that undo-commit feature of some IMEs (delete-surrounding followed by
// starting a composition with the deleted text) doesn't reset IME in e10s mode.
add_task(async function test_bug1176959() {
  await BrowserTestUtils.withNewTab(
    "data:text/html,<!doctype html><input value=xyz>",
    async browser => {
      await SpecialPowers.spawn(browser, [], async () => {
        const input = content.document.querySelector("input");
        input.focus();
        input.selectionStart = input.selectionEnd = 3;
        content.inputEventPromise = new Promise(resolve => {
          input.addEventListener("input", e => {
            if (e.data === "a") {
              resolve();
            }
          });
        });
        // wait for selection change notification to be delivered
        await new Promise(r => content.requestAnimationFrame(r));
        await new Promise(r => content.requestAnimationFrame(r));
      });
      didResetIME = false;
      emulator.sendDeleteSurroundingSignal(-1, 1);
      emulator.sendPreeditStartSignal();
      emulator.sendPreeditChangedSignal("z", 0);
      emulator.sendPreeditChangedSignal("a", 0);
      const value = await SpecialPowers.spawn(browser, [], async () => {
        await content.inputEventPromise;
        // wait for selection change notification to be delivered
        await new Promise(r => content.requestAnimationFrame(r));
        await new Promise(r => content.requestAnimationFrame(r));
        return content.document.querySelector("input").value;
      });
      is(value, "xya", "Final value should be correct.");
      is(didResetIME, false, "Undo-commit shouldn't reset IME");
      emulator.sendPreeditEndSignal();
    }
  );
});

// Shouldn't reset the IME during composition if the selection is changed in a
// compositionstart listener.
add_task(async function test_bug1184890() {
  await BrowserTestUtils.withNewTab(
    "data:text/html,<!doctype html><input value=xyz>",
    async browser => {
      await SpecialPowers.spawn(browser, [], async () => {
        const input = content.document.querySelector("input");
        input.focus();
        input.selectionStart = input.selectionEnd = 3;
        input.addEventListener("compositionstart", () => {
          input.selectionStart = input.selectionEnd = 1;
        });
        content.inputEventPromise = new Promise(resolve => {
          input.addEventListener("input", e => {
            if (e.data === "a") {
              resolve();
            }
          });
        });
        // wait for selection change notification to be delivered
        await new Promise(r => content.requestAnimationFrame(r));
        await new Promise(r => content.requestAnimationFrame(r));
      });
      didResetIME = false;
      emulator.sendPreeditStartSignal();
      emulator.sendPreeditChangedSignal("a", 0);
      const value = await SpecialPowers.spawn(browser, [], async () => {
        await content.inputEventPromise;
        // wait for selection change notification to be delivered
        await new Promise(r => content.requestAnimationFrame(r));
        await new Promise(r => content.requestAnimationFrame(r));
        return content.document.querySelector("input").value;
      });
      is(value, "xayz", "Final value should be correct.");
      is(didResetIME, false, "Shouldn't reset IME.");
      emulator.sendPreeditEndSignal();
    }
  );
});
