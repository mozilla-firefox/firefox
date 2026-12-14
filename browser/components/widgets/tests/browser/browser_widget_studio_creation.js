/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { CREATION_ERRORS, WidgetCreator } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetCreator.sys.mjs"
);
const { PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
);
const { WidgetManager } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
);

const PROVIDER_PREF = "extensions.widgets.generated.enabled";
const ORDER_PREF = "browser.widgets.studio.order";
const NEWTAB_ORDER_PREF = "browser.newtabpage.activity-stream.widgets.order";

const PROMPT = "weather in Paris";
const OTHER_PROMPT = "tides in Brest";
const STORED_PROMPT = "sunrise in Lyon";
const EDITED_PROMPT = "sunset in Lyon";

let mockEngine;
let createSpy;

add_setup(async function () {
  await mockAuthentication();
  setSignedIn(true);
  ({ mockEngine } = await mockWidgetCreation());
  createSpy = sinon.spy(WidgetCreator, "create");
  registerCleanupFunction(() => createSpy.restore());
});

function waitForComposerFocus(panel) {
  return TestUtils.waitForCondition(
    () => panel.composer?.shadowRoot.activeElement?.localName == "textarea",
    "Composer focused"
  );
}

async function typePrompt(panel, prompt = PROMPT) {
  await panel.updateComplete;
  await waitForComposerFocus(panel);
  EventUtils.sendString(prompt, panel.documentGlobal);
}

/**
 * Submits the focused composer and waits for the model request.
 *
 * @param {Element} panel - the sidebar-widget-studio
 * @returns {Promise<{request: object, respond: Function, run: Promise}>} the
 *   captured request and the WidgetCreator.create call it belongs to
 */
async function submitPrompt(panel) {
  EventUtils.synthesizeKey("KEY_Enter", {}, panel.documentGlobal);
  let { request, respond, reject } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  await panel.updateComplete;
  return { request, respond, reject, run: createSpy.lastCall.returnValue };
}

/**
 * Answers a generation's model request with WIDGET_FILES and waits for the
 * widget to install.
 *
 * @param {{respond: Function, run: Promise}} submitted - from submitPrompt
 * @returns {Promise<object>} the installed widget's add-on
 */
async function finishCreation({ respond, run }) {
  respond(simulateWriteFileResponse(WIDGET_FILES));
  await mockEngine.respondTo({
    purpose: PURPOSES.WIDGET_GENERATION,
    response: "Done.",
  });
  return run;
}

function clickPlaceholderButton(placeholder, l10nId) {
  let button = placeholder.shadowRoot.querySelector(
    `[data-l10n-id="${l10nId}"]`
  );
  button.scrollIntoView();
  EventUtils.synthesizeMouseAtCenter(button, {}, placeholder.documentGlobal);
}

/**
 * Clicks a failed placeholder's Retry button and waits for the model request.
 *
 * @param {Element} placeholder - the failed widget-placeholder
 * @returns {Promise<{respond: Function, reject: Function, run: Promise}>} the
 *   same shape as submitPrompt returns
 */
async function retryGeneration(placeholder) {
  clickPlaceholderButton(placeholder, "widget-placeholder-retry-button");
  let { respond, reject } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  return { respond, reject, run: createSpy.lastCall.returnValue };
}

async function failGeneration(panel, { reject, run }) {
  reject(new Error("Generation failed"));
  await run.catch(() => {});
  await panel.updateComplete;
  let { placeholder } = panel;
  await placeholder.updateComplete;
  return placeholder;
}

function editButtonFor(panel, id) {
  return panel.querySelector(
    `.card-actions[widget-id="${id}"] .edit-widget-button`
  );
}

/**
 * Focuses a widget's card and clicks its edit button.
 *
 * @param {Element} panel - the sidebar-widget-studio
 * @param {string} id - the widget's id
 */
async function editWidget(panel, id) {
  await TestUtils.waitForCondition(
    () => cardFor(panel, id)?.frame,
    "Card drawn"
  );
  cardFor(panel, id).frame.focus();
  let button = await TestUtils.waitForCondition(
    () => editButtonFor(panel, id),
    "Edit button shown"
  );
  button.scrollIntoView();
  EventUtils.synthesizeMouseAtCenter(button, {}, panel.documentGlobal);
  await waitForComposerFocus(panel);
}

function composerChip(panel) {
  return panel.composer.shadowRoot.querySelector("smartwindow-chip");
}

async function removeComposerChip(panel) {
  let chip = composerChip(panel);
  let win = panel.documentGlobal;
  EventUtils.synthesizeMouseAtCenter(chip, { type: "mousemove" }, win);
  let remove = chip.shadowRoot.querySelector(".chip-remove");
  await TestUtils.waitForCondition(
    () => remove.checkVisibility(),
    "Remove button shown on hover"
  );
  EventUtils.synthesizeMouseAtCenter(remove, {}, win);
  await TestUtils.waitForCondition(() => !composerChip(panel), "Chip removed");
  await waitForComposerFocus(panel);
}

function clearOrderPrefs() {
  Services.prefs.clearUserPref(ORDER_PREF);
  Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
}

add_task(async function test_new_widget_opens_folded_sidebar_group() {
  await uninstallGeneratedWidgets();
  try {
    await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    panel.composer.focus();
    await typePrompt(panel);
    let submitted = await submitPrompt(panel);
    await setGroupExpanded(panel, "sidebar", false);
    ok(
      !panel.placeholder.checkVisibility(),
      "Folding In sidebar hides the placeholder"
    );
    await panel.handleSidebarFocusedEvent();
    ok(
      groupHeadingFocused(panel, "sidebar"),
      "Focus goes to the In sidebar heading"
    );

    let { id } = await finishCreation(submitted);
    await TestUtils.waitForCondition(
      () => groupFor(panel, "sidebar").expanded,
      "Custom Widgets sidebar opens the folded sidebar group when creation finishes"
    );
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.checkVisibility(),
      "Custom Widgets sidebar shows the new card"
    );
    ok(
      groupHeadingFocused(panel, "sidebar"),
      "Focus stays on the In sidebar heading"
    );
  } finally {
    await uninstallGeneratedWidgets();
    clearOrderPrefs();
    SidebarController.hide();
  }
});

add_task(async function test_update_keeps_folded_group() {
  await uninstallGeneratedWidgets();
  try {
    let a = await installGeneratedWidget({
      name: "Widget A",
      prompt: STORED_PROMPT,
    });
    let b = await installGeneratedWidget({ name: "Widget B" });
    for (let id of [a, b]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    await TestUtils.waitForCondition(
      () => cardFor(panel, a)?.frame && cardFor(panel, b)?.frame,
      "Custom Widgets sidebar draws both homepage cards"
    );
    let menu = await openCardMenu(cardFor(panel, a));
    EventUtils.synthesizeMouseAtCenter(
      menu.querySelector('[data-l10n-id="widget-studio-card-menu-edit"]'),
      {},
      panel.documentGlobal
    );
    await waitForComposerFocus(panel);
    panel.composer.focus();
    EventUtils.synthesizeKey("a", { accelKey: true }, panel.documentGlobal);
    await typePrompt(panel, EDITED_PROMPT);
    let submitted = await submitPrompt(panel);
    await setGroupExpanded(panel, "homepage", false);
    ok(
      !panel.placeholder.checkVisibility(),
      "Folding On homepage hides the placeholder"
    );
    await panel.handleSidebarFocusedEvent();
    ok(
      groupHeadingFocused(panel, "homepage"),
      "Focus goes to the On homepage heading"
    );

    let addon = await finishCreation(submitted);
    is(addon.id, a, "Custom Widgets sidebar updates the same widget");
    await TestUtils.waitForCondition(
      () => cardFor(panel, a)?.frame,
      "Custom Widgets sidebar restores the updated homepage card"
    );
    await panel.updateComplete;
    await TestUtils.waitForTick();
    ok(
      !groupFor(panel, "homepage").expanded,
      "Custom Widgets sidebar leaves the homepage group folded after an update"
    );
    await TestUtils.waitForCondition(
      () => groupHeadingFocused(panel, "homepage"),
      "Custom Widgets sidebar keeps focus on the On homepage heading after a folded update"
    );
  } finally {
    await uninstallGeneratedWidgets();
    clearOrderPrefs();
    SidebarController.hide();
  }
});

add_task(async function test_new_placeholder_ends_sidebar_group() {
  await uninstallGeneratedWidgets();
  try {
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "sidebar", false);
    await setGroupExpanded(panel, "homepage", false);
    panel.composer.focus();
    await typePrompt(panel);
    let submitted = await submitPrompt(panel);
    let sidebar = groupFor(panel, "sidebar");
    await TestUtils.waitForCondition(
      () => sidebar.expanded,
      "Custom Widgets sidebar opens In sidebar for the placeholder"
    );
    let list = sidebar.querySelector(".widget-list");
    is(
      list.lastElementChild,
      panel.placeholder,
      "Placeholder ends the In sidebar list"
    );
    is(
      panel.placeholder.previousElementSibling?.name,
      `widget-${b}`,
      "Placeholder follows the existing sidebar widget"
    );
    ok(!groupFor(panel, "homepage").expanded, "On homepage stays folded");
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == panel.placeholder,
      "Placeholder focused"
    );
    let placeholder = await failGeneration(panel, submitted);
    clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
    await waitForComposerFocus(panel);
  } finally {
    await uninstallGeneratedWidgets();
    clearOrderPrefs();
    SidebarController.hide();
  }
});

add_task(async function test_edit_placeholder_takes_widget_place() {
  await uninstallGeneratedWidgets();
  try {
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({
      name: "Widget B",
      prompt: STORED_PROMPT,
    });
    let c = await installGeneratedWidget({ name: "Widget C" });
    for (let id of [a, b, c]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    Services.prefs.setStringPref(NEWTAB_ORDER_PREF, [c, b, a].join(","));
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    await editWidget(panel, b);
    await typePrompt(panel, EDITED_PROMPT);
    await setGroupExpanded(panel, "homepage", false);
    let submitted = await submitPrompt(panel);
    let homepage = groupFor(panel, "homepage");
    await TestUtils.waitForCondition(
      () => homepage.expanded,
      "Custom Widgets sidebar opens On homepage for the edit placeholder"
    );
    let assertInPlace = state => {
      let items = [...homepage.querySelector(".widget-list").children];
      is(items[0].name, `widget-${c}`, `${state}: Widget C stays first`);
      is(
        items[1],
        panel.placeholder,
        `${state}: placeholder takes Widget B's place`
      );
      is(items[2].name, `widget-${a}`, `${state}: Widget A stays last`);
    };
    assertInPlace("Building");

    let placeholder = await failGeneration(panel, submitted);
    assertInPlace("Failed");

    let retried = await retryGeneration(placeholder);
    await panel.updateComplete;
    assertInPlace("Retrying");

    await finishCreation(retried);
    await TestUtils.waitForCondition(
      () => cardFor(panel, b)?.frame,
      "Custom Widgets sidebar restores the updated card"
    );
  } finally {
    await uninstallGeneratedWidgets();
    clearOrderPrefs();
    SidebarController.hide();
  }
});

add_task(async function test_failed_edit_of_removed_widget_opens_sidebar() {
  await uninstallGeneratedWidgets();
  try {
    let id = await installGeneratedWidget({
      name: "Widget A",
      prompt: STORED_PROMPT,
    });
    WidgetManager.getWidgetByID(id).enabled = true;
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    await editWidget(panel, id);
    await typePrompt(panel, EDITED_PROMPT);
    await setGroupExpanded(panel, "sidebar", false);
    let submitted = await submitPrompt(panel);

    await GeneratedWidgetsProvider.uninstall(id);
    let placeholder = await failGeneration(panel, submitted);
    await TestUtils.waitForCondition(
      () => groupFor(panel, "sidebar").expanded,
      "Custom Widgets sidebar opens In sidebar for the failed edit of a removed widget"
    );
    ok(
      groupFor(panel, "sidebar").contains(placeholder),
      "Failed placeholder moves to In sidebar"
    );
    ok(placeholder.checkVisibility(), "Failed placeholder is visible");

    clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
    await waitForComposerFocus(panel);
  } finally {
    await uninstallGeneratedWidgets();
    clearOrderPrefs();
    SidebarController.hide();
  }
});

add_task(async function test_update_keeps_only_widget_group_open() {
  await uninstallGeneratedWidgets();
  try {
    let id = await installGeneratedWidget({
      name: "Widget A",
      prompt: STORED_PROMPT,
    });
    WidgetManager.getWidgetByID(id).enabled = true;
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.frame,
      "Custom Widgets sidebar draws the only homepage card"
    );
    let menu = await openCardMenu(cardFor(panel, id));
    EventUtils.synthesizeMouseAtCenter(
      menu.querySelector('[data-l10n-id="widget-studio-card-menu-edit"]'),
      {},
      panel.documentGlobal
    );
    await waitForComposerFocus(panel);
    panel.composer.focus();
    EventUtils.synthesizeKey("a", { accelKey: true }, panel.documentGlobal);
    await typePrompt(panel, EDITED_PROMPT);
    let submitted = await submitPrompt(panel);
    await groupFor(panel, "homepage").updateComplete;
    ok(
      groupFor(panel, "homepage").expanded,
      "Custom Widgets sidebar keeps the homepage group open while its only widget updates"
    );
    is(
      panel.homepageEmptyState,
      null,
      "Custom Widgets sidebar has no homepage empty state while its only widget updates"
    );
    is(
      JSON.parse(groupFor(panel, "homepage").dataset.l10nArgs).count,
      1,
      "Custom Widgets sidebar counts the homepage widget while it updates"
    );

    await finishCreation(submitted);
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.frame,
      "Custom Widgets sidebar restores the updated homepage card"
    );
    await panel.updateComplete;
    ok(
      groupFor(panel, "homepage").expanded,
      "Custom Widgets sidebar keeps the homepage group open after the update"
    );
  } finally {
    await uninstallGeneratedWidgets();
    clearOrderPrefs();
    SidebarController.hide();
  }
});

add_task(async function test_submit_creates_a_widget() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  is(
    submitted.request.args.findLast(message => message.role == "user").content,
    PROMPT,
    "Prompt sent"
  );
  ok(!panel.composer, "Composer hidden");
  ok(panel.composeButton.disabled, "Compose button disabled");

  let { id } = await finishCreation(submitted);
  ok(WebExtensionPolicy.getByID(id)?.active, "Widget installed");
  await panel.updateComplete;
  ok(!panel.composeButton.disabled, "Compose button enabled");
  SidebarController.hide();
});

add_task(async function test_failed_generation_blocks_composer() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let { reject, run } = await submitPrompt(panel);
  ok(panel.composeButton.disabled, "Compose button disabled");

  reject(new Error("Generation failed"));
  await Assert.rejects(run, error => error.code == "service", "Failed");
  await panel.updateComplete;
  ok(!panel.composeButton, "Compose button hidden");

  let { placeholder } = panel;
  await placeholder.updateComplete;
  clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
  await waitForComposerFocus(panel);
  ok(!panel.composer.submitDisabled, "Submit enabled after Cancel");
  SidebarController.hide();
});

add_task(async function test_generation_shown_in_every_window() {
  let panel = await openWidgetsSidebar();
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let otherPanel = await openWidgetsSidebar(win);
  await typePrompt(otherPanel, OTHER_PROMPT);

  await SimpleTest.promiseFocus(window);
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  await otherPanel.updateComplete;
  let { composer } = otherPanel;
  let submit = composer.shadowRoot.querySelector(".submit");
  await composer.updateComplete;
  ok(submit.disabled, "Submit disabled in other window");

  await SimpleTest.promiseFocus(win);
  let callCount = createSpy.callCount;
  EventUtils.synthesizeKey("KEY_Enter", {}, otherPanel.documentGlobal);
  await otherPanel.updateComplete;
  is(otherPanel.composer, composer, "Composer kept");
  is(composer.value, OTHER_PROMPT, "Prompt kept");
  is(createSpy.callCount, callCount, "No second creation");

  await SimpleTest.promiseFocus(window);
  SidebarController.hide();
  panel = await openWidgetsSidebar();
  await panel.updateComplete;
  ok(!panel.composer, "Composer hidden after reopening");
  ok(panel.composeButton.disabled, "Disabled after reopening");

  await finishCreation(submitted);
  await otherPanel.updateComplete;
  await composer.updateComplete;
  ok(!submit.disabled, "Submit enabled in other window");
  await BrowserTestUtils.closeWindow(win);
  await SimpleTest.promiseFocus(window);
  SidebarController.hide();
});

add_task(async function test_submit_shows_placeholder() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  let { placeholder } = panel;
  is(placeholder.prompt, PROMPT, "Placeholder prompt");
  await TestUtils.waitForCondition(
    () => panel.shadowRoot.activeElement == placeholder,
    "Placeholder focused"
  );

  let addon = await finishCreation(submitted);
  await TestUtils.waitForCondition(
    () => panel.focusedWidgetId == addon.id,
    "New card focused"
  );
  ok(!placeholder.isConnected, "Placeholder removed");
  SidebarController.hide();
});

add_task(async function test_placeholder_outlives_panel() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  SidebarController.hide();

  panel = await openWidgetsSidebar();
  await panel.updateComplete;
  let { placeholder } = panel;
  is(placeholder?.prompt, PROMPT, "Placeholder kept");

  await finishCreation(submitted);
  await TestUtils.waitForCondition(
    () => !placeholder.isConnected,
    "Placeholder removed"
  );
  ok(panel.composeButton, "Compose button shown");
  SidebarController.hide();
});

add_task(async function test_placeholder_outlives_panel_while_installing() {
  let installing = Promise.withResolvers();
  let install = sinon
    .stub(GeneratedWidgetsProvider, "install")
    .callsFake(async path => {
      await installing.promise;
      return install.wrappedMethod.call(GeneratedWidgetsProvider, path);
    });
  try {
    let panel = await openWidgetsSidebar();
    await typePrompt(panel);
    let submitted = await submitPrompt(panel);
    let creating = finishCreation(submitted);
    await TestUtils.waitForCondition(() => install.called, "Installing");
    SidebarController.hide();

    panel = await openWidgetsSidebar();
    await panel.updateComplete;
    let { placeholder } = panel;
    is(placeholder?.prompt, PROMPT, "Placeholder kept");

    installing.resolve();
    await creating;
    await TestUtils.waitForCondition(
      () => !placeholder.isConnected,
      "Placeholder removed"
    );
  } finally {
    install.restore();
  }
  SidebarController.hide();
});

add_task(async function test_failed_generation() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  let placeholder = await failGeneration(panel, submitted);
  is(
    placeholder.errorMessage.dataset.l10nId,
    "widget-generation-error-service",
    "Service error"
  );
  await TestUtils.waitForCondition(
    () => placeholder.shadowRoot.activeElement?.classList.contains("content"),
    "Placeholder focused"
  );

  clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
  await waitForComposerFocus(panel);
  is(panel.composer.value, PROMPT, "Prompt restored");
  ok(!placeholder.isConnected, "Placeholder removed");
  SidebarController.hide();
});

add_task(async function test_try_again_resubmits() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  let placeholder = await failGeneration(panel, submitted);
  let calls = createSpy.callCount;

  let retried = await retryGeneration(placeholder);
  is(createSpy.callCount, calls + 1, "Resubmitted");
  Assert.deepEqual(
    createSpy.lastCall.args[0],
    { prompt: PROMPT, widgetId: null },
    "Same request"
  );
  await panel.updateComplete;
  is(placeholder.error, null, "Generating again");

  await finishCreation(retried);
  SidebarController.hide();
});

add_task(async function test_composer_error() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let { reject, run } = await submitPrompt(panel);
  let ariaNotify = sinon.stub(
    panel.documentGlobal.customElements.get("widget-composer").prototype,
    "ariaNotify"
  );
  reject(Object.assign(new Error("413 status code"), { status: 413 }));
  await Assert.rejects(run, error => error.code == "prompt_too_long", "Failed");
  await waitForComposerFocus(panel);
  await panel.ownerDocument.l10n.translateElements([
    panel.composer.errorMessage,
  ]);
  await TestUtils.waitForTick();
  ok(ariaNotify.notCalled, "Focused composer not announced");
  ariaNotify.restore();
  ok(!panel.placeholder, "No placeholder");
  let { composer } = panel;
  is(composer.value, PROMPT, "Prompt restored");
  is(composer.error, "prompt_too_long", "Error on the composer");

  EventUtils.synthesizeKey("a", { accelKey: true }, panel.documentGlobal);
  EventUtils.synthesizeKey("KEY_Backspace", {}, panel.documentGlobal);
  await panel.updateComplete;
  ok(!panel.widgets.failed, "Error dismissed");
  is(panel.composer, composer, "Composer kept");
  ok(!composer.errorMessage, "No error message");
  SidebarController.hide();
});

add_task(async function test_failed_install() {
  await SpecialPowers.pushPrefEnv({ set: [[PROVIDER_PREF, false]] });
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  await Assert.rejects(
    finishCreation(submitted),
    error => error.code == CREATION_ERRORS.INSTALL,
    "Install failed"
  );
  await TestUtils.waitForCondition(
    () => panel.placeholder?.error,
    "Placeholder error"
  );
  let { placeholder } = panel;
  is(placeholder.error, CREATION_ERRORS.INSTALL, "Install error");
  await placeholder.updateComplete;
  clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
  await waitForComposerFocus(panel);
  await SpecialPowers.popPrefEnv();
  SidebarController.hide();
});

add_task(async function test_composer_error_announced_outside_sidebar() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let { reject, run } = await submitPrompt(panel);
  gBrowser.selectedBrowser.focus();
  let ariaNotify = sinon.stub(
    panel.documentGlobal.customElements.get("widget-composer").prototype,
    "ariaNotify"
  );
  reject(Object.assign(new Error("413 status code"), { status: 413 }));
  await Assert.rejects(run, error => error.code == "prompt_too_long", "Failed");
  await TestUtils.waitForCondition(() => ariaNotify.called, "Announced");
  is(
    ariaNotify.lastCall.args[0],
    panel.composer.errorMessage.text,
    "Error announced"
  );
  ariaNotify.restore();

  panel.composer.focus();
  EventUtils.synthesizeKey("KEY_Escape", {}, panel.documentGlobal);
  await panel.updateComplete;
  ok(!panel.widgets.failed, "Error dismissed");
  SidebarController.hide();
});

add_task(async function test_composer_error_keeps_draft() {
  let panel = await openWidgetsSidebar();
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let otherPanel = await openWidgetsSidebar(win);
  await typePrompt(otherPanel, OTHER_PROMPT);

  await SimpleTest.promiseFocus(window);
  await typePrompt(panel);
  let { reject, run } = await submitPrompt(panel);
  reject(Object.assign(new Error("413 status code"), { status: 413 }));
  await Assert.rejects(run, error => error.code == "prompt_too_long", "Failed");
  await waitForComposerFocus(panel);
  is(panel.composer.error, "prompt_too_long", "Error with the failed prompt");
  await otherPanel.updateComplete;
  let { composer } = otherPanel;
  is(composer.value, OTHER_PROMPT, "Draft kept");
  is(composer.error, null, "No error on the draft");

  await SimpleTest.promiseFocus(win);
  composer.focus();
  EventUtils.synthesizeKey("KEY_Escape", {}, otherPanel.documentGlobal);
  await otherPanel.updateComplete;
  ok(panel.widgets.failed, "Error kept");

  await BrowserTestUtils.closeWindow(win);
  await SimpleTest.promiseFocus(window);
  panel.composer.focus();
  EventUtils.synthesizeKey("KEY_Escape", {}, panel.documentGlobal);
  await panel.updateComplete;
  ok(!panel.widgets.failed, "Error dismissed");
  SidebarController.hide();
});

add_task(async function test_cancel_returns_prompt() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let { run, respond } = await submitPrompt(panel);
  let { placeholder } = panel;
  await placeholder.updateComplete;

  clickPlaceholderButton(placeholder, "widget-placeholder-cancel-button");
  await Assert.rejects(run, error => error.name == "AbortError", "Run aborted");
  respond("A late reply.");
  await waitForComposerFocus(panel);
  is(panel.composer.value, PROMPT, "Prompt restored");
  ok(!placeholder.isConnected, "Placeholder removed");
  SidebarController.hide();
});

add_task(async function test_placeholder_shown_in_every_window() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);

  await setGroupExpanded(panel, "sidebar", false);
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let otherPanel = await openWidgetsSidebar(win);
  await otherPanel.updateComplete;
  is(otherPanel.placeholder?.prompt, PROMPT, "Shown in new window");
  ok(
    otherPanel.placeholder.checkVisibility(),
    "Visible in new window with In sidebar folded"
  );
  await TestUtils.waitForCondition(
    () => groupFor(panel, "sidebar").expanded,
    "First window follows the reopened In sidebar"
  );

  await failGeneration(panel, submitted);
  await otherPanel.updateComplete;
  is(panel.placeholder.error, "service", "Error shown");
  is(otherPanel.placeholder.error, "service", "Error shown in new window");

  await SimpleTest.promiseFocus(win);
  await otherPanel.placeholder.updateComplete;
  clickPlaceholderButton(
    otherPanel.placeholder,
    "widget-placeholder-dismiss-button"
  );
  await waitForComposerFocus(otherPanel);
  is(otherPanel.composer.value, PROMPT, "Prompt restored");
  await panel.updateComplete;
  ok(!panel.placeholder, "Error dismissed in first window");

  let second = await submitPrompt(otherPanel);
  await panel.updateComplete;
  is(panel.placeholder.error, null, "Generating in first window");

  await SimpleTest.promiseFocus(window);
  await panel.placeholder.updateComplete;
  clickPlaceholderButton(panel.placeholder, "widget-placeholder-cancel-button");
  await Assert.rejects(
    second.run,
    error => error.name == "AbortError",
    "Canceled"
  );
  second.respond("A late reply.");
  await otherPanel.updateComplete;
  ok(!otherPanel.placeholder, "Removed in new window");

  await BrowserTestUtils.closeWindow(win);
  await SimpleTest.promiseFocus(window);
  SidebarController.hide();
});

add_task(async function test_error_shown_in_later_window() {
  let panel = await openWidgetsSidebar();
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  await failGeneration(panel, submitted);

  let win = await BrowserTestUtils.openNewBrowserWindow();
  let otherPanel = await openWidgetsSidebar(win);
  await otherPanel.updateComplete;
  let { placeholder } = otherPanel;
  is(placeholder?.error, "service", "Error shown");
  is(placeholder.prompt, PROMPT, "Failed prompt");
  ok(!otherPanel.composer, "Composer hidden");
  ok(!otherPanel.composeButton, "Compose button hidden");

  await placeholder.updateComplete;
  clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
  await waitForComposerFocus(otherPanel);
  is(otherPanel.composer.value, PROMPT, "Prompt restored");
  await panel.updateComplete;
  ok(!panel.placeholder, "Error dismissed in first window");

  await BrowserTestUtils.closeWindow(win);
  await SimpleTest.promiseFocus(window);
  SidebarController.hide();
});

add_task(async function test_dismiss_keeps_draft() {
  let panel = await openWidgetsSidebar();
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let otherPanel = await openWidgetsSidebar(win);
  await typePrompt(otherPanel, OTHER_PROMPT);

  await SimpleTest.promiseFocus(window);
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  await failGeneration(panel, submitted);
  await otherPanel.updateComplete;
  let { composer, placeholder } = otherPanel;
  is(placeholder?.error, "service", "Error shown");
  ok(composer.submitDisabled, "Submit disabled by the error");

  await SimpleTest.promiseFocus(win);
  await placeholder.updateComplete;
  clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
  await waitForComposerFocus(otherPanel);
  is(otherPanel.composer, composer, "Composer kept");
  is(composer.value, OTHER_PROMPT, "Draft kept");
  ok(!composer.submitDisabled, "Submit enabled");

  await BrowserTestUtils.closeWindow(win);
  await SimpleTest.promiseFocus(window);
  SidebarController.hide();
});

add_task(async function test_retry_keeps_draft() {
  let panel = await openWidgetsSidebar();
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let otherPanel = await openWidgetsSidebar(win);
  await typePrompt(otherPanel, OTHER_PROMPT);

  await SimpleTest.promiseFocus(window);
  await typePrompt(panel);
  let submitted = await submitPrompt(panel);
  await failGeneration(panel, submitted);
  await otherPanel.updateComplete;
  let { composer, placeholder } = otherPanel;

  await SimpleTest.promiseFocus(win);
  await placeholder.updateComplete;
  let retried = await retryGeneration(placeholder);
  await otherPanel.updateComplete;
  is(otherPanel.composer, composer, "Composer kept");

  await failGeneration(otherPanel, retried);
  clickPlaceholderButton(
    otherPanel.placeholder,
    "widget-placeholder-dismiss-button"
  );
  await waitForComposerFocus(otherPanel);
  is(otherPanel.composer.value, OTHER_PROMPT, "Draft kept");

  await BrowserTestUtils.closeWindow(win);
  await SimpleTest.promiseFocus(window);
  SidebarController.hide();
});

add_task(async function test_edit_keeps_group() {
  await uninstallGeneratedWidgets();
  try {
    let id = await installGeneratedWidget({
      name: "Widget A",
      prompt: STORED_PROMPT,
    });
    WidgetManager.getWidgetByID(id).enabled = true;
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.frame,
      "Enabled card drawn"
    );
    let menu = await openCardMenu(cardFor(panel, id));
    EventUtils.synthesizeMouseAtCenter(
      menu.querySelector('[data-l10n-id="widget-studio-card-menu-edit"]'),
      {},
      panel.documentGlobal
    );
    await waitForComposerFocus(panel);
    panel.composer.focus();
    EventUtils.synthesizeKey("a", { accelKey: true }, panel.documentGlobal);
    await typePrompt(panel, EDITED_PROMPT);
    let submitted = await submitPrompt(panel);
    ok(panel.placeholder, "Placeholder shown while updating");
    await setGroupExpanded(panel, "homepage", true);
    ok(
      panel.placeholder.checkVisibility(),
      "Custom Widgets sidebar shows the placeholder while updating"
    );
    is(
      panel.homepageEmptyState,
      null,
      "Custom Widgets sidebar has no homepage empty state while updating"
    );
    is(
      JSON.parse(groupFor(panel, "homepage").dataset.l10nArgs).count,
      1,
      "Custom Widgets sidebar counts the homepage widget while updating"
    );
    ok(
      !panel.shadowRoot.querySelector(".widgets").hidden,
      "Widget groups stay available while updating"
    );
    ok(!cardFor(panel, id), "Updating widget is replaced by its placeholder");

    let addon = await finishCreation(submitted);
    is(addon.id, id, "Same widget updated");
    await panel.updateComplete;
    Assert.equal(
      WidgetManager.getWidgetByID(id).enabled,
      true,
      "Updated widget stays enabled on the homepage"
    );
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.checkVisibility(),
      "Updated card visible on On homepage"
    );
    ok(
      widgetSlotInGroup(panel, id, "homepage"),
      "Updated card stays in the homepage group"
    );
    ok(cardFor(panel, id).checkVisibility(), "Updated card visible");
  } finally {
    await uninstallGeneratedWidgets();
    clearOrderPrefs();
    SidebarController.hide();
  }
});

add_task(async function test_edit_updates_widget_in_place() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  await setGroupExpanded(panel, "homepage", true);
  let id = await installGeneratedWidget({
    name: "Widget A",
    prompt: STORED_PROMPT,
  });
  let card = () => cardFor(panel, id);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");

  let widget = WidgetManager.getWidgetByID(id);
  widget.enabled = true;
  await TestUtils.waitForCondition(
    () => widgetSlotInGroup(panel, id, "homepage"),
    "Card moved to the homepage group"
  );
  await card().updateComplete;
  card().frame.focus();
  await TestUtils.waitForCondition(
    () => panel.focusedWidgetId == id,
    "Homepage card focused"
  );
  await panel.updateComplete;
  ok(editButtonFor(panel, id), "Homepage card offers Edit while focused");
  widget.enabled = false;

  await editWidget(panel, id);
  is(panel.composer.value, "", "Composer empty");
  is(composerChip(panel)?.label, "Widget A", "Chip names the widget");

  EventUtils.sendString(EDITED_PROMPT, panel.documentGlobal);
  let failing = await submitPrompt(panel);
  Assert.deepEqual(
    createSpy.lastCall.args[0],
    { prompt: EDITED_PROMPT, widgetId: id },
    "Update requested"
  );
  ok(!card(), "Card hidden while updating");
  is(panel.placeholder?.prompt, EDITED_PROMPT, "Placeholder shown");

  let placeholder = await failGeneration(panel, failing);
  ok(!card(), "Card hidden after failure");

  clickPlaceholderButton(placeholder, "widget-placeholder-dismiss-button");
  await waitForComposerFocus(panel);
  is(composerChip(panel)?.label, "Widget A", "Chip restored");

  let submitted = await submitPrompt(panel);
  is(createSpy.lastCall.args[0].widgetId, id, "Retry updates the widget");
  ok(!card(), "Card hidden while retrying");

  let addon = await finishCreation(submitted);
  is(addon.id, id, "Same widget id");
  is(addon.version, "2", "Version 2");
  await TestUtils.waitForCondition(() => card()?.frame, "Card shown again");
  await TestUtils.waitForCondition(
    () => panel.focusedWidgetId == id,
    "Updated card focused"
  );
  is(
    WebExtensionPolicy.getByID(id).extension.manifest.description,
    `${STORED_PROMPT}\n\n${EDITED_PROMPT}`,
    "Edit appended"
  );
  SidebarController.hide();
});

add_task(async function test_edit_trims_prompt_from_start() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({
    name: "Widget G",
    prompt: "a".repeat(2000),
  });
  await editWidget(panel, id);
  await typePrompt(panel, EDITED_PROMPT);
  let { description } = await finishCreation(await submitPrompt(panel));
  is(description.length, 2000, "Prompt at the limit");
  ok(description.endsWith(`a\n\n${EDITED_PROMPT}`), "Start trimmed");
  SidebarController.hide();
});

add_task(async function test_edit_trim_keeps_surrogate_pairs() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({
    name: "Widget H",
    prompt: `${"🌧".repeat(999)}a`,
  });
  await editWidget(panel, id);
  await typePrompt(panel, EDITED_PROMPT);
  let { description } = await finishCreation(await submitPrompt(panel));
  ok(description.isWellFormed(), "No lone surrogate");
  ok(description.startsWith("🌧"), "Starts with a whole character");
  SidebarController.hide();
});

add_task(async function test_removing_chip_creates_widget() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({
    name: "Widget B",
    prompt: STORED_PROMPT,
  });
  await editWidget(panel, id);
  await removeComposerChip(panel);
  await typePrompt(panel);

  let submitted = await submitPrompt(panel);
  is(createSpy.lastCall.args[0].widgetId, null, "No widget to update");
  ok(cardFor(panel, id), "Card shown while creating");

  let addon = await finishCreation(submitted);
  isnot(addon.id, id, "New widget id");
  SidebarController.hide();
});

add_task(async function test_composer_error_replaces_unedited_widget() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({
    name: "Widget C",
    prompt: STORED_PROMPT,
  });
  let win = await BrowserTestUtils.openNewBrowserWindow();
  let otherPanel = await openWidgetsSidebar(win);
  await editWidget(otherPanel, id);

  await SimpleTest.promiseFocus(window);
  await typePrompt(panel);
  let { reject, run } = await submitPrompt(panel);
  reject(Object.assign(new Error("413 status code"), { status: 413 }));
  await Assert.rejects(run, error => error.code == "prompt_too_long", "Failed");
  await otherPanel.updateComplete;
  await otherPanel.composer.updateComplete;
  is(otherPanel.composer.value, PROMPT, "Failed prompt");
  ok(!composerChip(otherPanel), "No widget chip");

  await BrowserTestUtils.closeWindow(win);
  await SimpleTest.promiseFocus(window);
  await waitForComposerFocus(panel);
  EventUtils.synthesizeKey("KEY_Escape", {}, panel.documentGlobal);
  await panel.updateComplete;
  ok(!panel.widgets.failed, "Error dismissed");
  SidebarController.hide();
});

add_task(async function test_edit_opens_empty_composer() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let plants = await installGeneratedWidget({
    name: "Plant watering schedule",
    prompt: "Make a plant watering schedule for my plants.",
  });
  let books = await installGeneratedWidget({
    name: "Book reading log",
    prompt: "Make a book reading log with a star rating.",
  });
  await editWidget(panel, plants);
  await removeComposerChip(panel);

  await editWidget(panel, books);
  is(panel.composer.value, "", "Composer empty");
  is(
    composerChip(panel)?.label,
    "Book reading log",
    "Chip names the second widget"
  );
  SidebarController.hide();
});

add_task(async function test_edit_keeps_canceled_edit_prompt() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let plants = await installGeneratedWidget({
    name: "Plant watering schedule",
    prompt: "Make a plant watering schedule for my plants.",
  });
  let books = await installGeneratedWidget({
    name: "Book reading log",
    prompt: "Make a book reading log with a star rating.",
  });
  await editWidget(panel, plants);
  await typePrompt(panel);
  let { run } = await submitPrompt(panel);
  let { placeholder } = panel;
  await placeholder.updateComplete;
  clickPlaceholderButton(placeholder, "widget-placeholder-cancel-button");
  await Assert.rejects(run, error => error.name == "AbortError", "Run aborted");
  await waitForComposerFocus(panel);
  is(composerChip(panel)?.label, "Plant watering schedule", "Chip restored");
  await removeComposerChip(panel);

  await editWidget(panel, books);
  is(panel.composer.value, PROMPT, "Draft kept");
  is(composerChip(panel)?.label, "Book reading log", "Chip names the widget");
  SidebarController.hide();
});

add_task(async function test_edit_keeps_draft_until_uninstall() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({
    name: "Widget C",
    prompt: STORED_PROMPT,
  });
  await typePrompt(panel, OTHER_PROMPT);
  await editWidget(panel, id);
  is(panel.composer.value, OTHER_PROMPT, "Draft kept");
  is(composerChip(panel)?.label, "Widget C", "Chip names the widget");

  let prefsCleanedup = WidgetManager.once("cleanupPrefsDone");
  await GeneratedWidgetsProvider.uninstall(id);
  await prefsCleanedup;
  await TestUtils.waitForCondition(() => !composerChip(panel), "Chip removed");
  is(panel.composer.value, OTHER_PROMPT, "Draft kept after uninstall");
  SidebarController.hide();
});

add_task(async function test_edit_disabled_while_editing() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let first = await installGeneratedWidget({ name: "Widget E" });
  let second = await installGeneratedWidget({ name: "Widget F" });
  await editWidget(panel, first);

  let focusSecond = async () => {
    await TestUtils.waitForCondition(
      () => cardFor(panel, second)?.frame,
      "Card drawn"
    );
    cardFor(panel, second).frame.focus();
    return TestUtils.waitForCondition(
      () => editButtonFor(panel, second),
      "Edit button shown"
    );
  };
  ok((await focusSecond()).disabled, "Disabled while editing");

  panel.composer.focus();
  EventUtils.synthesizeKey("KEY_Escape", {}, panel.documentGlobal);
  await TestUtils.waitForCondition(() => !panel.composer, "Composer closed");
  let button = await focusSecond();
  await panel.updateComplete;
  ok(!button.disabled, "Enabled after closing");
  SidebarController.hide();
});

add_task(async function test_edit_needs_authentication() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({ name: "Widget D" });
  await TestUtils.waitForCondition(
    () => cardFor(panel, id)?.frame,
    "Card drawn"
  );
  cardFor(panel, id).frame.focus();
  await TestUtils.waitForCondition(
    () => editButtonFor(panel, id),
    "Edit button shown"
  );

  setSignedIn(false);
  await panel.updateComplete;
  ok(!editButtonFor(panel, id), "Edit button hidden");
  setSignedIn(true);
  SidebarController.hide();
});

add_task(async function test_sign_out_clears_edited_widget() {
  registerCleanupFunction(clearOrderPrefs);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({ name: "Packing checklist" });
  await editWidget(panel, id);
  is(composerChip(panel)?.label, "Packing checklist", "Chip names the widget");

  setSignedIn(false);
  await TestUtils.waitForCondition(() => !panel.composer, "Composer hidden");
  setSignedIn(true);
  await TestUtils.waitForCondition(() => panel.composer, "Composer shown");
  await panel.composer.updateComplete;
  ok(!composerChip(panel), "Chip removed");
  is(panel.composer.value, "", "Prompt cleared");
  SidebarController.hide();
});
