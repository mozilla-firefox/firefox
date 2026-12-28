/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

const { GenAI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/genai/GenAI.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

const DEFAULT_IGNORE_FIELDS = "input,moz-multiline-editor";

/**
 * Check that textareas are ignored only while the Highlight to Search feature
 * gate is on, so existing chatbot users keep the menu there until then.
 */
add_task(async function test_textarea_ignored_with_feature_gate() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.highlightToSearch.featureGate", false],
      ["browser.ml.chat.shortcuts.ignoreFields", DEFAULT_IGNORE_FIELDS],
    ],
  });
  Assert.ok(
    !GenAI.ignoredInputs.has("textarea"),
    "Textareas are not ignored while the feature gate is off"
  );

  await SpecialPowers.pushPrefEnv({
    set: [["browser.highlightToSearch.featureGate", true]],
  });
  Assert.ok(
    GenAI.ignoredInputs.has("textarea"),
    "Textareas are ignored while the feature gate is on"
  );
  Assert.ok(GenAI.ignoredInputs.has("input"), "Inputs are still ignored");

  await SpecialPowers.popPrefEnv();
  Assert.ok(
    !GenAI.ignoredInputs.has("textarea"),
    "Textareas are shown again once the feature gate is off"
  );
  await SpecialPowers.popPrefEnv();
});

async function selectTextareaAndMouseUp(browser) {
  await SimpleTest.promiseFocus(browser);
  await BrowserTestUtils.synthesizeMouse(
    browser,
    10,
    10,
    { type: "mousedown" },
    browser
  );
  await SpecialPowers.spawn(browser, [], () => {
    const textarea = content.document.querySelector("textarea");
    textarea.focus();
    textarea.select();
  });
  await BrowserTestUtils.synthesizeMouse(
    browser,
    60,
    10,
    { type: "mouseup" },
    browser
  );
}

/**
 * Check that selecting text in a textarea shows no menu while the feature gate
 * is on, and still does while it is off.
 */
add_task(async function test_textarea_selection_menu() {
  const panel = document.getElementById("selection-shortcut-action-panel");
  const spy = sinon.spy(GenAI, "handleShortcutsMessage");

  for (const featureGate of [true, false]) {
    spy.resetHistory();
    await SpecialPowers.pushPrefEnv({
      set: [
        ["browser.highlightToSearch.featureGate", featureGate],
        ["browser.ml.chat.shortcuts.ignoreFields", DEFAULT_IGNORE_FIELDS],
        ["browser.ml.chat.shortcuts", true],
        ["browser.ml.chat.shortcut.onboardingMouseoverCount", 2],
        ["browser.ml.chat.provider", "http://localhost:8080"],
      ],
    });

    await BrowserTestUtils.withNewTab(
      "data:text/html,<textarea>some text</textarea>",
      async browser => {
        await selectTextareaAndMouseUp(browser);
        await TestUtils.waitForCondition(
          () => spy.calledWith("GenAI:ShowShortcuts"),
          "Actor offered the textarea selection to the parent"
        );

        if (featureGate) {
          Assert.equal(
            panel.state,
            "closed",
            "No menu for a textarea while the feature gate is on"
          );
        } else {
          await TestUtils.waitForCondition(
            () => panel.getAttribute("panelopen") === "true",
            "Menu opens for a textarea while the feature gate is off"
          );
          const hidden = BrowserTestUtils.waitForEvent(panel, "popuphidden");
          panel.hide();
          await hidden;
        }
      }
    );

    await SpecialPowers.popPrefEnv();
  }

  spy.restore();
});
