/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { NimbusTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/NimbusTestUtils.sys.mjs"
);

const ENABLED_PREF = "browser.widgets.generated.enabled";
const ORDER_PREF = "browser.widgets.studio.order";
const NEWTAB_ORDER_PREF = "browser.newtabpage.activity-stream.widgets.order";

add_setup(mockAuthentication);

function getToolButton(win = window) {
  return [...win.document.querySelector("sidebar-main").toolButtons].find(
    button => button.getAttribute("view") == WIDGETS_VIEW
  );
}

add_task(async function test_tool_follows_pref() {
  SidebarTestUtils.restoreStateAtCleanup(window);
  await SidebarTestUtils.ensureLauncherVisible(window);
  await TestUtils.waitForCondition(() => getToolButton(), "Tool shown");
  let menuItem = document.getElementById("menu_widgetsSidebar");
  ok(!menuItem.hidden, "Menu item shown");
  is(getToolButton().ariaLabel, "Custom widgets", "Launcher button is named");

  await SidebarController.show("viewCustomizeSidebar");
  let checkbox = await TestUtils.waitForCondition(
    () =>
      SidebarController.browser.contentDocument
        .querySelector("sidebar-customize")
        ?.toolInputs?.values()
        .find(input => input.id == WIDGETS_VIEW),
    "Custom Widgets checkbox shown"
  );
  await TestUtils.waitForCondition(
    () => checkbox.label == "Custom widgets",
    "Customize sidebar names the tool"
  );
  SidebarController.hide();

  await SpecialPowers.pushPrefEnv({
    set: [[ENABLED_PREF, false]],
  });
  await TestUtils.waitForCondition(() => !getToolButton(), "Tool hidden");
  ok(menuItem.hidden, "Menu item hidden");

  await SpecialPowers.popPrefEnv();
  await TestUtils.waitForCondition(() => getToolButton(), "Tool shown again");
  ok(!menuItem.hidden, "Menu item shown again");
});

add_task(async function test_nimbus_enrolment_toggles_tool() {
  await SidebarTestUtils.ensureLauncherVisible(window);

  await SpecialPowers.pushPrefEnv({
    clear: [[ENABLED_PREF]],
  });
  await TestUtils.waitForCondition(
    () => !getToolButton(),
    "Tool hidden before enrolling"
  );

  let cleanup = await NimbusTestUtils.enrollWithFeatureConfig({
    featureId: "generatedWidgets",
    value: { enabled: true },
  });
  ok(Services.prefs.getBoolPref(ENABLED_PREF), "Nimbus enables the tool");
  ok(
    Services.prefs.prefHasUserValue(ENABLED_PREF),
    "Nimbus sets the user pref"
  );
  await TestUtils.waitForCondition(
    () => getToolButton(),
    "Tool shown after enrolling"
  );
  await cleanup();
  ok(
    !Services.prefs.prefHasUserValue(ENABLED_PREF),
    "Nimbus clears the user pref"
  );
  ok(!Services.prefs.getBoolPref(ENABLED_PREF), "Tool pref restored to false");
  await TestUtils.waitForCondition(
    () => !getToolButton(),
    "Tool hidden after unenrolling"
  );
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_close_button_closes_panel() {
  let panel = await openWidgetsSidebar();
  ok(BrowserTestUtils.isVisible(SidebarController.panelHeader), "Header shown");

  await panel.updateComplete;
  SidebarController.panelHeader.closeButton.click();
  await TestUtils.waitForCondition(
    () => document.getElementById("sidebar-box").hidden,
    "Panel closed"
  );
});

async function openMenuByKeyboard(panel) {
  let shown = BrowserTestUtils.waitForEvent(panel.menu, "shown");
  panel.menuButton.focus();
  EventUtils.synthesizeKey("KEY_Enter", {}, window);
  await shown;
}

async function closeMenu(panel) {
  let hidden = BrowserTestUtils.waitForEvent(panel.menu, "hidden");
  EventUtils.synthesizeKey("KEY_Escape", {}, window);
  await hidden;
}

add_task(async function test_menu_button_position_and_name() {
  let panel = await openWidgetsSidebar();
  await panel.updateComplete;
  let panelHeader = SidebarController.panelHeader;
  await panelHeader.updateComplete;
  await panel.menuButton.updateComplete;
  is(panel.menuButton.parentNode, panelHeader, "Menu button is in the header");
  is(panel.menuButton.slot, "actions", "Menu button uses the actions slot");
  let menuRect = panel.menuButton.getBoundingClientRect();
  let closeRect = panelHeader.closeButton.getBoundingClientRect();
  let gap = parseFloat(getComputedStyle(panel.menuButton).marginInlineEnd);
  Assert.lessOrEqual(
    Math.abs(closeRect.left - menuRect.right - gap),
    1,
    "Menu button is one end margin before the close button"
  );
  await document.l10n.translateFragment(panel.menuButton);
  await panel.menuButton.updateComplete;
  ok(panel.menuButton.buttonEl.title, "Menu button has a localized name");
  is(
    panel.menuButton.buttonEl.getAttribute("aria-haspopup"),
    "menu",
    "Menu button exposes its menu"
  );
  panel.menuButton.focus();
  EventUtils.synthesizeKey("KEY_Tab", {}, window);
  is(
    panelHeader.shadowRoot.activeElement,
    panelHeader.closeButton,
    "Tab moves from the menu button to the close button"
  );
  SidebarController.hide();
});

add_task(async function test_header_menu_and_title_labels() {
  let panel = await openWidgetsSidebar();
  await panel.updateComplete;
  await panel.menuButton.updateComplete;
  await openMenuByKeyboard(panel);
  let items = panel.menu.querySelectorAll("panel-item");
  await document.l10n.translateFragment(panel.menu);
  is(items[0].textContent.trim(), "Share Feedback", "Feedback item label");
  is(items[1].textContent.trim(), "About Custom Widgets", "About item label");
  await closeMenu(panel);

  let [msg] = await document.l10n.formatMessages([
    { id: "menu-view-custom-widgets" },
  ]);
  is(
    msg.attributes.find(attr => attr.name == "label")?.value,
    "Custom Widgets",
    "View menu item label"
  );

  is(
    panel.ownerDocument.title,
    "Custom widgets",
    "The panel document has a title"
  );
  SidebarController.hide();
});

add_task(async function test_menu_items_open_links() {
  const recordedItems = () =>
    Glean.customWidgets.menuClick.testGetValue()?.map(e => e.extra.item) ?? [];
  for (let signedIn of [false, true]) {
    Services.fog.testResetFOG();
    setSignedIn(signedIn);
    let panel = await openWidgetsSidebar();
    await panel.updateComplete;
    await panel.menuButton.updateComplete;
    let openLink = sinon.stub(panel.topWindow, "openTrustedLinkIn");
    try {
      await openMenuByKeyboard(panel);
      let items = panel.menu.querySelectorAll("panel-item");
      is(items.length, 2, "Menu has two items");

      let hidden = BrowserTestUtils.waitForEvent(panel.menu, "hidden");
      items[0].click();
      await hidden;
      ok(
        openLink.calledOnceWithExactly(
          "https://connect.mozilla.org/t5/discussions/build-your-own-widgets-in-firefox-labs/td-p/151178",
          "tab"
        ),
        "Share Feedback opens the custom widgets discussion on Mozilla Connect in a tab"
      );
      Assert.deepEqual(
        recordedItems(),
        ["share_feedback"],
        `Share Feedback records menu_click (signed in: ${signedIn})`
      );
      openLink.resetHistory();

      await openMenuByKeyboard(panel);
      hidden = BrowserTestUtils.waitForEvent(panel.menu, "hidden");
      items[1].focus();
      EventUtils.synthesizeKey("KEY_Enter", {}, window);
      await hidden;
      ok(
        openLink.calledOnceWithExactly(
          Services.urlFormatter.formatURLPref("app.support.baseURL") +
            "firefox-custom-widgets",
          "tab"
        ),
        "About Custom Widgets opens the support page in a tab"
      );
      Assert.deepEqual(
        recordedItems(),
        ["share_feedback", "about"],
        `About Custom Widgets records menu_click (signed in: ${signedIn})`
      );
    } finally {
      openLink.restore();
      SidebarController.hide();
    }
  }
});

add_task(async function test_menu_escape_restores_focus() {
  let panel = await openWidgetsSidebar();
  await panel.updateComplete;
  await panel.menuButton.updateComplete;
  await openMenuByKeyboard(panel);
  await closeMenu(panel);
  is(
    window.document.activeElement,
    panel.menuButton,
    "Escape restores focus to the menu button"
  );
  SidebarController.hide();
});

add_task(async function test_header_actions_cleanup() {
  let panelHeader = SidebarController.panelHeader;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      await openWidgetsSidebar();
      is(
        panelHeader.querySelectorAll(':scope > moz-button[slot="actions"]')
          .length,
        1,
        "Header has exactly one menu button"
      );
      is(
        panelHeader.querySelectorAll(':scope > panel-list[slot="actions"]')
          .length,
        1,
        "Header has exactly one menu"
      );
      if (attempt == 0) {
        SidebarController.hide();
        await TestUtils.waitForCondition(
          () => !panelHeader.querySelector(':scope > [slot="actions"]'),
          "Hiding Widget Studio removes its header actions"
        );
      }
    }

    await SidebarTestUtils.showPanel(window, "viewBookmarksSidebar");
    is(
      panelHeader.querySelectorAll(':scope > [slot="actions"]').length,
      0,
      "Switching panels removes Widget Studio's header actions"
    );
  } finally {
    SidebarController.hide();
  }
});

add_task(async function test_header_menu_removed_while_open() {
  let panelHeader = SidebarController.panelHeader;
  for (let pendingOpen of [false, true]) {
    let panel = await openWidgetsSidebar();
    await panel.menuButton.updateComplete;
    let alignment = Promise.withResolvers();
    let setAlign;
    try {
      if (pendingOpen) {
        setAlign = sinon
          .stub(panel.menu, "setAlign")
          .returns(alignment.promise);
        panel.menuButton.focus();
        EventUtils.synthesizeKey("KEY_Enter", {}, window);
        await TestUtils.waitForCondition(
          () => setAlign.calledOnce,
          "Menu is waiting for alignment"
        );
      } else {
        await openMenuByKeyboard(panel);
      }

      await SidebarTestUtils.showPanel(window, "viewBookmarksSidebar");
      alignment.resolve();
      await TestUtils.waitForTick();

      is(
        panelHeader.querySelectorAll(':scope > [slot="actions"]').length,
        0,
        `Switching panels removes the ${pendingOpen ? "opening" : "open"} menu and button`
      );
      for (let key of ["Tab", "ArrowDown"]) {
        let event = new KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
        });
        document.dispatchEvent(event);
        ok(
          !event.defaultPrevented,
          `${key} is not intercepted after removing the ${pendingOpen ? "opening" : "open"} menu`
        );
      }
    } finally {
      alignment.resolve();
      setAlign?.restore();
      SidebarController.hide();
    }
  }
});

add_task(async function test_hide_launcher_header() {
  await SpecialPowers.pushPrefEnv({
    set: [["sidebar.visibility", "hide-launcher"]],
  });
  try {
    setSignedIn(false);
    let panel = await openWidgetsSidebar();
    let panelHeader = SidebarController.panelHeader;
    await panelHeader.updateComplete;
    is(
      panel.menuButton.parentNode,
      panelHeader,
      "Menu button is in the header"
    );
    is(panel.menuButton.slot, "actions", "Menu button uses the actions slot");
    ok(
      !panel.shadowRoot.querySelector("#close-button, #header-buttons"),
      "Page has no floating header buttons"
    );
    is(panelHeader.heading, "Custom widgets", "The shared header has a title");
  } finally {
    SidebarController.hide();
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_composer_needs_authentication() {
  setSignedIn(false);
  let panel = await openWidgetsSidebar();
  await panel.updateComplete;
  ok(!panel.composer, "Composer hidden");

  setSignedIn(true);
  await panel.updateComplete;
  ok(panel.composer, "Composer shown");

  setSignedIn(false);
  await panel.updateComplete;
  ok(!panel.composer, "Composer hidden again");

  panel.composing = false;
  setSignedIn(true);
  await panel.updateComplete;
  ok(panel.composeButton, "Compose button shown");

  setSignedIn(false);
  await panel.updateComplete;
  ok(!panel.composeButton, "Compose button hidden");
  SidebarController.hide();
});

add_task(async function test_composer_shows_disclaimer() {
  setSignedIn(true);
  let panel = await openWidgetsSidebar();
  await panel.updateComplete;
  let { composer } = panel;
  await composer.updateComplete;
  let disclaimer = composer.shadowRoot.querySelector(".disclaimer");
  ok(disclaimer, "Disclaimer shown under the prompt");
  await panel.ownerDocument.l10n.translateFragment(disclaimer);
  is(
    disclaimer.textContent,
    "Widgets are built with AI. Check that yours works as expected.",
    "The disclaimer is translated"
  );
  is(
    composer.shadowRoot.querySelector(".field").nextElementSibling,
    disclaimer,
    "The disclaimer follows the prompt field"
  );
  is(
    composer.shadowRoot
      .querySelector("textarea")
      .getAttribute("aria-describedby"),
    disclaimer.id,
    "The prompt is described by the disclaimer"
  );
  SidebarController.hide();
});

add_task(async function test_panel_composer() {
  setSignedIn(true);
  let panel = await openWidgetsSidebar();
  await panel.updateComplete;
  let { composer } = panel;
  ok(composer, "Composer shown");
  await TestUtils.waitForCondition(
    () => composer.shadowRoot.activeElement?.localName == "textarea",
    "Composer focused"
  );

  EventUtils.synthesizeKey("KEY_Escape", {}, panel.documentGlobal);
  await panel.updateComplete;
  ok(!panel.composer, "Escape hid composer");
  await TestUtils.waitForCondition(
    () => panel.shadowRoot.activeElement == panel.composeButton,
    "Compose button focused"
  );

  SidebarController.panelHeader.closeButton.focus();
  await panel.handleSidebarFocusedEvent();
  is(
    panel.shadowRoot.activeElement,
    panel.composeButton,
    "Sidebar focus moved to compose button"
  );

  panel.composeButton.click();
  await panel.updateComplete;
  ({ composer } = panel);
  ok(composer, "Compose button showed composer");
  await TestUtils.waitForCondition(
    () => composer.shadowRoot.activeElement?.localName == "textarea",
    "Composer focused again"
  );
  SidebarController.hide();
});

add_task(async function test_generated_widgets_listed() {
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  let { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
  );
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  let panel = await openWidgetsSidebar();
  let a = await installGeneratedWidget({ name: "Widget A" });
  let b = await installGeneratedWidget({ name: "Widget B" });
  let { widgets } = panel;
  let ids = list =>
    list.map(widget => widget.id).filter(id => id == a || id == b);
  await TestUtils.waitForCondition(
    () => ids(widgets.all).length == 2,
    "Widgets listed"
  );
  Assert.deepEqual(ids(widgets.all), [a, b], "Install order");
  Assert.deepEqual(widgets.order.slice(-2), [a, b], "Order saved");
  Assert.deepEqual(ids(widgets.disabled), [a, b], "Disabled");

  widgets.order = [b, a];
  Assert.deepEqual(ids(widgets.all), [b, a], "Saved order");

  WidgetManager.getWidgetByID(b).enabled = true;
  await TestUtils.waitForCondition(
    () => ids(widgets.enabled).length == 1,
    "Widget enabled"
  );
  Assert.deepEqual(ids(widgets.enabled), [b], "Enabled");
  Assert.deepEqual(ids(widgets.disabled), [a], "Disabled");

  SidebarController.hide();
  await GeneratedWidgetsProvider.uninstall(a);
  Assert.ok(widgets.order.includes(a), "Kept while closed");
  ({ widgets } = await openWidgetsSidebar());
  await TestUtils.waitForCondition(
    () => !widgets.order.includes(a),
    "Uninstalled widget unsaved"
  );
  Assert.deepEqual(ids(widgets.all), [b], "Uninstalled widget removed");
  SidebarController.hide();
});

add_task(async function test_examples_hidden_with_widgets() {
  setSignedIn(true);
  let { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
  );
  let panel = await openWidgetsSidebar();
  // Earlier tasks leave their widgets installed until the file ends; their
  // cleanup skips widgets that are already gone.
  for (let { id } of [...panel.widgets.all]) {
    await GeneratedWidgetsProvider.uninstall(id);
  }
  // Widgets registered directly with WidgetManager can't be uninstalled, so
  // this task has to run before test_enabled_widget_full_card registers one.
  Assert.deepEqual(
    panel.widgets.all.map(({ id }) => id),
    [],
    "No generated widgets left over from earlier tasks"
  );
  let examples = () => panel.composer?.shadowRoot?.querySelector(".examples");

  await TestUtils.waitForCondition(examples, "Examples shown with no widgets");

  let id = await installGeneratedWidget({ name: "Widget A" });
  await TestUtils.waitForCondition(
    () => !examples(),
    "Examples gone once a widget exists"
  );

  SidebarController.hide();
  panel = await openWidgetsSidebar();
  await TestUtils.waitForCondition(() => panel.composer, "Composer shown");
  await panel.composer.updateComplete;
  Assert.ok(!examples(), "No examples when the sidebar opens with a widget");

  await panel.widgets.delete(id);
  await TestUtils.waitForCondition(
    examples,
    "Examples back after the last widget goes"
  );
  SidebarController.hide();
});

add_task(async function test_generated_widgets_drawn() {
  let { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
  );
  registerCleanupFunction(() => Services.prefs.clearUserPref(ORDER_PREF));
  let panel = await openWidgetsSidebar();
  let a = await installGeneratedWidget({ name: "Widget A" });
  let b = await installGeneratedWidget({ name: "Widget B" });
  let cards = () =>
    [...panel.querySelectorAll(":scope > moz-widget")].filter(
      card => card.widgetId == a || card.widgetId == b
    );
  let ids = () => cards().map(card => card.widgetId);
  await TestUtils.waitForCondition(() => cards().length == 2, "Cards drawn");
  Assert.deepEqual(ids(), [a, b], "Card order");

  for (let card of cards()) {
    let url = WebExtensionPolicy.getByID(card.widgetId).getURL("widget.html");
    await TestUtils.waitForCondition(
      () =>
        card.frame?.browsingContext?.currentWindowGlobal?.documentURI?.spec ==
        url,
      "Widget page loaded"
    );
    is(card.frame.remoteType, "extension", "Extension remote type");
  }

  panel.widgets.order = panel.widgets.order.toReversed();
  await TestUtils.waitForCondition(() => ids()[0] == b, "Cards reordered");
  Assert.deepEqual(ids(), [b, a], "Reversed order");

  await GeneratedWidgetsProvider.uninstall(a);
  await TestUtils.waitForCondition(() => cards().length == 1, "Card removed");
  Assert.deepEqual(ids(), [b], "Remaining card");
  SidebarController.hide();
});

function assertMoves(toNewtab, toSidebar, message) {
  Assert.equal(
    Glean.customWidgets.moveToNewtab.testGetValue()?.length ?? 0,
    toNewtab,
    `${message}: move_to_newtab events`
  );
  Assert.equal(
    Glean.customWidgets.moveToSidebar.testGetValue()?.length ?? 0,
    toSidebar,
    `${message}: move_to_sidebar events`
  );
}

add_task(async function test_add_to_homepage_button() {
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  let panel = await openWidgetsSidebar();
  Services.fog.testResetFOG();
  let id = await installGeneratedWidget({ name: "Widget A" });
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  let button = () =>
    panel.querySelector(
      `.card-actions[widget-id="${id}"] .add-to-homepage-button`
    );
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  ok(!button(), "Hidden without focus");

  card().frame.focus();
  await TestUtils.waitForCondition(button, "Shown on focus");
  button().focus();
  await panel.updateComplete;
  let outlineStyle = () =>
    panel.documentGlobal.getComputedStyle(card()).outlineStyle;
  isnot(outlineStyle(), "none", "Outlined while the buttons are shown");

  panel.composer.focus();
  await TestUtils.waitForCondition(() => !button(), "Hidden on focus outside");
  is(outlineStyle(), "none", "Not outlined once the buttons are hidden");

  card().frame.focus();
  await TestUtils.waitForCondition(button, "Shown on focus again");

  button().scrollIntoView();
  let win = panel.documentGlobal;
  EventUtils.synthesizeMouseAtCenter(button(), { type: "mousedown" }, win);
  await panel.updateComplete;
  ok(button(), "Shown while pressed");
  EventUtils.synthesizeMouseAtCenter(button(), { type: "mouseup" }, win);
  await TestUtils.waitForCondition(
    () => !panel.querySelector(`.card-actions[widget-id="${id}"]`),
    "Focus leaves the moved widget"
  );
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  ok(WidgetManager.getWidgetByID(id).enabled, "Enabled");
  assertMoves(1, 0, "Move to homepage button");
  SidebarController.hide();
});

add_task(async function test_widget_width_fixed() {
  setSignedIn(true);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({ name: "Widget A" });
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  let box = SidebarController._box;
  let list = panel.shadowRoot.querySelector(".widgets");
  let oldWidth = box.style.width;
  registerCleanupFunction(() => (box.style.width = oldWidth));
  let resize = async boxWidth => {
    let before = panel.documentGlobal.innerWidth;
    box.style.width = boxWidth;
    await TestUtils.waitForCondition(
      () => panel.documentGlobal.innerWidth != before,
      `Sidebar resized to ${boxWidth}`
    );
    return card().getBoundingClientRect();
  };

  let { width } = await resize("700px");
  let cardRect = await resize("1px");
  let composerRect = panel.composer.getBoundingClientRect();
  let composerStyle = panel.documentGlobal.getComputedStyle(panel.composer);
  let composerLeft =
    composerRect.left + parseFloat(composerStyle.paddingInlineStart);
  let composerRight =
    composerRect.right - parseFloat(composerStyle.paddingInlineEnd);
  let scrollbar = list.offsetWidth - list.clientWidth;
  is(cardRect.width, width, "Widget keeps its width at the minimum width");
  Assert.greaterOrEqual(
    cardRect.left,
    composerLeft - 1,
    "Widget starts inside the composer edges at the minimum width"
  );
  Assert.lessOrEqual(
    cardRect.right + scrollbar,
    composerRight + 1,
    "Widget ends inside the composer edges at the minimum width"
  );

  cardRect = await resize("900px");
  is(cardRect.width, width, "Widget keeps its width");
  let listCenter =
    list.getBoundingClientRect().left + list.clientLeft + list.clientWidth / 2;
  Assert.less(
    Math.abs((cardRect.left + cardRect.right) / 2 - listCenter),
    1,
    "Widget is centered"
  );

  card().frame.focus();
  let actions = await TestUtils.waitForCondition(
    () => panel.querySelector(".card-actions"),
    "Buttons shown"
  );
  is(
    actions.getBoundingClientRect().width,
    width,
    "Buttons are as wide as the widget"
  );

  let { WidgetGenerator } = ChromeUtils.importESModule(
    "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
  );
  let { promise, reject } = Promise.withResolvers();
  let generate = sinon.stub(WidgetGenerator, "generate").returns(promise);
  registerCleanupFunction(() => generate.restore());
  let assertPlaceholderMatches = async state => {
    await TestUtils.waitForCondition(
      () => panel.placeholder,
      `${state} placeholder shown`
    );
    await panel.placeholder.updateComplete;
    let placeholderRect = panel.placeholder.getBoundingClientRect();
    let panelCenter =
      panel.getBoundingClientRect().left +
      panel.clientLeft +
      panel.clientWidth / 2;
    is(placeholderRect.width, width, `${state} placeholder is widget width`);
    Assert.less(
      Math.abs(placeholderRect.left + placeholderRect.width / 2 - panelCenter),
      1,
      `${state} placeholder is centered`
    );
  };
  let run = panel.widgets.create("Make a reading log.");
  await assertPlaceholderMatches("Building");

  reject(new Error("Generation failed"));
  await run.catch(() => {});
  await TestUtils.waitForCondition(() => panel.widgets.failed, "Failed");
  await assertPlaceholderMatches("Failed");
  panel.placeholder.shadowRoot
    .querySelector('[data-l10n-id="widget-placeholder-dismiss-button"]')
    .click();
  await TestUtils.waitForCondition(
    () => !panel.placeholder,
    "Placeholder removed"
  );
  generate.restore();
  box.style.width = oldWidth;
  SidebarController.hide();
});

add_task(async function test_enabled_widget_full_card() {
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  let prefBranch = "browser.widgets.test.full-card";
  let widget = WidgetManager.register({
    id: "full-card-test@widgets",
    name: "Widget A",
    src: "about:blank",
    sizes: ["medium"],
    generated: true,
    prefBranch,
  });
  let { id } = widget;
  registerCleanupFunction(() => {
    WidgetManager.unregister(id);
    WidgetManager.cleanupPrefs(id);
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  let panel = await openWidgetsSidebar();
  await setGroupExpanded(panel, "homepage", true);
  Services.fog.testResetFOG();
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  let header = () => card()?.querySelector(":scope > moz-widget-header");
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  let frame = card().frame;
  ok(!header(), "No collapsed header on the sidebar card");

  widget.enabled = true;
  await TestUtils.waitForCondition(
    () => widgetSlotInGroup(panel, id, "homepage"),
    "Card moved to the homepage group"
  );
  assertMoves(0, 0, "Enabled outside the sidebar");
  await card().updateComplete;
  ok(frame.isConnected, "Frame stays connected");
  is(card().frame, frame, "Homepage card keeps its frame");
  is(card().collapsed, false, "Homepage card stays full");
  ok(!header(), "No collapsed header on the homepage card");

  frame.focus();
  let button = await TestUtils.waitForCondition(
    () =>
      panel.querySelector(
        `.card-actions[widget-id="${id}"] .move-to-sidebar-button`
      ),
    "Move-to-sidebar button shown after focusing the frame"
  );
  await TestUtils.waitForCondition(
    () => button.ariaLabel == "Move “Widget A” to sidebar",
    "Button named for the widget"
  );
  button.scrollIntoView();
  EventUtils.synthesizeMouseAtCenter(button, {}, panel.documentGlobal);
  await TestUtils.waitForCondition(
    () => widgetSlotInGroup(panel, id, "sidebar"),
    "Card moved to the sidebar group"
  );
  ok(!widget.enabled, "Disabled");
  assertMoves(0, 1, "Move to sidebar button");
  ok(!header(), "No collapsed header after moving back");
  await TestUtils.waitForCondition(
    () => !panel.querySelector(`.card-actions[widget-id="${id}"]`),
    "Focus leaves the moved widget"
  );
  is(card().frame, frame, "Same frame after moving back");
  WidgetManager.unregister(id);
  SidebarController.hide();
});

async function assertCardMenuButtonName(card, name) {
  await TestUtils.waitForCondition(
    () =>
      card.shadowRoot
        .querySelector("#menu-button")
        ?.buttonEl?.getAttribute("aria-label") == `Open “${name}” menu`,
    "Menu button named for the widget"
  );
}

function cardMenuItem(menu, l10nId) {
  return menu.querySelector(`:scope > panel-item[data-l10n-id="${l10nId}"]`);
}

async function clickCardMenuItem(menu, item) {
  let hidden = BrowserTestUtils.waitForEvent(menu, "hidden");
  EventUtils.synthesizeMouseAtCenter(item, {}, item.documentGlobal);
  await hidden;
}

add_task(async function test_card_menu_moves_widget() {
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  let panel = await openWidgetsSidebar();
  Services.fog.testResetFOG();
  let id = await installGeneratedWidget({ name: "Widget A" });
  let widget = WidgetManager.getWidgetByID(id);
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  await assertCardMenuButtonName(card(), "Widget A");

  let menu = await openCardMenu(card());
  ok(
    !cardMenuItem(menu, "widget-studio-card-menu-move-to-sidebar"),
    "No Move to sidebar"
  );
  ok(cardMenuItem(menu, "widget-studio-card-menu-delete"), "Delete item");
  let moveItem = cardMenuItem(menu, "widget-studio-card-menu-move-to-homepage");
  await TestUtils.waitForCondition(
    () => moveItem.textContent.trim() == "Move to Homepage",
    "Move item label"
  );
  await clickCardMenuItem(
    menu,
    cardMenuItem(menu, "widget-studio-card-menu-move-to-homepage")
  );
  await TestUtils.waitForCondition(
    () => widgetSlotInGroup(panel, id, "homepage"),
    "Card moved to the homepage group"
  );
  ok(widget.enabled, "Enabled");
  assertMoves(1, 0, "Move to homepage menu item");
  await assertCardMenuButtonName(card(), "Widget A");

  menu = await openCardMenu(card());
  ok(
    !cardMenuItem(menu, "widget-studio-card-menu-move-to-homepage"),
    "No Move to homepage"
  );
  await clickCardMenuItem(
    menu,
    cardMenuItem(menu, "widget-studio-card-menu-move-to-sidebar")
  );
  await TestUtils.waitForCondition(
    () => widgetSlotInGroup(panel, id, "sidebar"),
    "Card moved to the sidebar group"
  );
  ok(!widget.enabled, "Disabled");
  assertMoves(1, 1, "Move to sidebar menu item");
  SidebarController.hide();
});

add_task(async function test_card_menu_deletes_after_confirm() {
  let { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
  );
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  setSignedIn(true);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({ name: "Widget A" });
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");

  for (let button of ["cancel", "accept"]) {
    let menu = await openCardMenu(card());
    let opened = BrowserTestUtils.promiseAlertDialogOpen(
      null,
      "chrome://browser/content/widgets/delete-widget-dialog.xhtml",
      { isSubDialog: true }
    );
    await clickCardMenuItem(
      menu,
      cardMenuItem(menu, "widget-studio-card-menu-delete")
    );
    let dialogWin = await opened;
    let dialogDoc = dialogWin.document;
    Assert.deepEqual(
      dialogDoc.l10n.getAttributes(dialogDoc.getElementById("infoTitle")),
      {
        id: "widget-studio-delete-confirm-title",
        args: { name: "Widget A" },
      },
      "Title names the widget"
    );
    let infoBody = dialogDoc.getElementById("infoBody");
    await TestUtils.waitForCondition(
      () => infoBody.textContent.startsWith("This permanently deletes"),
      "Body translated"
    );
    ok(
      /^This permanently deletes the widget and its data from \S.*\S\.$/.test(
        infoBody.textContent
      ),
      "Body names the brand"
    );
    ok(!infoBody.textContent.includes("{"), "Body has no raw term");
    let dialog = dialogDoc.getElementById("deleteWidgetDialog");
    ok(
      dialog.getButton("accept").classList.contains("danger-button"),
      "Delete is destructive"
    );
    ok(
      dialog.getButton("cancel").hasAttribute("default"),
      "Cancel is the default button"
    );
    let closed = BrowserTestUtils.waitForDialogClose(
      document.getElementById("window-modal-dialog")
    );
    dialog.getButton(button).click();
    await closed;
    if (button == "cancel") {
      await panel.updateComplete;
      ok(card(), "Card kept on cancel");
      ok(await GeneratedWidgetsProvider.getAddonByID(id), "Add-on kept");
    }
  }

  await TestUtils.waitForCondition(() => !card(), "Card removed");
  await TestUtils.waitForCondition(
    async () => !(await GeneratedWidgetsProvider.getAddonByID(id)),
    "Add-on removed"
  );
  await TestUtils.waitForCondition(
    () =>
      panel.shadowRoot.activeElement &&
      panel.shadowRoot.activeElement == panel.composer,
    "Composer focused"
  );
  SidebarController.hide();
});

add_task(async function test_delete_cancels_update() {
  let { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
  );
  let { WidgetGenerator } = ChromeUtils.importESModule(
    "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
  );
  let generate = sinon
    .stub(WidgetGenerator, "generate")
    .callsFake(
      ({ signal }) =>
        new Promise((resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason))
        )
    );
  registerCleanupFunction(() => {
    generate.restore();
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  setSignedIn(true);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({ name: "Recipe scaler" });
  let otherId = await installGeneratedWidget({ name: "Timer" });
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");

  let menu = await openCardMenu(card());
  let opened = BrowserTestUtils.promiseAlertDialogOpen(
    null,
    "chrome://browser/content/widgets/delete-widget-dialog.xhtml",
    { isSubDialog: true }
  );
  await clickCardMenuItem(
    menu,
    cardMenuItem(menu, "widget-studio-card-menu-delete")
  );
  let dialogWin = await opened;

  let run = panel.widgets.create("Make a recipe scaler for four.", id);
  await TestUtils.waitForCondition(
    () => panel.widgets.widgetId == id,
    "Update started"
  );
  await TestUtils.waitForCondition(() => !card(), "Updated card hidden");
  let otherMenu = panel.querySelector(
    `moz-widget[widget-id="${otherId}"] > panel-list[slot="menu"]`
  );
  ok(
    !cardMenuItem(otherMenu, "widget-studio-card-menu-delete").disabled,
    "Delete enabled while generating"
  );
  let closed = BrowserTestUtils.waitForDialogClose(
    document.getElementById("window-modal-dialog")
  );
  dialogWin.document
    .getElementById("deleteWidgetDialog")
    .getButton("accept")
    .click();
  await closed;

  is(await run, null, "Update canceled");
  ok(!panel.widgets.failed, "No failure");
  await TestUtils.waitForCondition(
    async () => !(await GeneratedWidgetsProvider.getAddonByID(id)),
    "Add-on removed"
  );
  await panel.updateComplete;
  ok(!panel.placeholder, "No placeholder");
  generate.restore();
  SidebarController.hide();
});

add_task(async function test_card_menu_edits_widget() {
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  setSignedIn(false);
  let panel = await openWidgetsSidebar();
  let id = await installGeneratedWidget({ name: "Widget A" });
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  let menu = await openCardMenu(card());
  ok(
    !cardMenuItem(menu, "widget-studio-card-menu-edit"),
    "No Edit when signed out"
  );
  let hidden = BrowserTestUtils.waitForEvent(menu, "hidden");
  EventUtils.synthesizeKey("KEY_Escape", {}, window);
  await hidden;

  setSignedIn(true);
  await TestUtils.waitForCondition(
    () => panel.authentication.authenticated,
    "Signed in"
  );
  menu = await openCardMenu(card());
  await clickCardMenuItem(
    menu,
    cardMenuItem(menu, "widget-studio-card-menu-edit")
  );
  await TestUtils.waitForCondition(
    () => panel.composer?.widget?.id == id,
    "Composer edits the widget"
  );
  is(panel.composer.value, "", "Composer empty");

  SidebarController.hide();
});

add_task(async function test_panel_scrolls_under_pinned_composer() {
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  setSignedIn(true);
  let panel = await openWidgetsSidebar();
  let ids = [];
  for (let name of ["Widget A", "Widget B", "Widget C", "Widget D"]) {
    ids.push(await installGeneratedWidget({ name }));
  }
  let last = () => panel.querySelector(`moz-widget[widget-id="${ids.at(-1)}"]`);
  await TestUtils.waitForCondition(() => last()?.frame, "Cards drawn");
  await TestUtils.waitForCondition(
    () => panel.scrollHeight > panel.clientHeight,
    "The whole panel scrolls"
  );

  let assertComposerPinned = message => {
    Assert.less(
      Math.abs(
        panel.composer.getBoundingClientRect().bottom -
          panel.getBoundingClientRect().bottom
      ),
      1,
      message
    );
  };
  assertComposerPinned("Composer at the bottom before scrolling");
  panel.scrollTop = panel.scrollHeight;
  await TestUtils.waitForCondition(
    () => panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 1,
    "Scrolled to the end"
  );
  assertComposerPinned("Composer at the bottom after scrolling");
  Assert.lessOrEqual(
    last().getBoundingClientRect().bottom,
    panel.composer.getBoundingClientRect().top + 1,
    "Last widget scrolls clear of the composer"
  );
  let footer = panel.shadowRoot.querySelector(".footer");
  isnot(
    panel.documentGlobal.getComputedStyle(footer).backgroundColor,
    "rgba(0, 0, 0, 0)",
    "Footer hides the widgets scrolled under it"
  );

  let heading = groupFor(panel, "homepage").summaryEl;
  let headingRect = () => heading.getBoundingClientRect();
  panel.scrollTop -=
    panel.getBoundingClientRect().bottom - 2 - headingRect().bottom;
  Assert.greater(
    headingRect().top,
    panel.composer.getBoundingClientRect().top,
    "Heading starts hidden behind the composer"
  );
  heading.focus();
  await TestUtils.waitForCondition(
    () =>
      headingRect().bottom <= panel.composer.getBoundingClientRect().top + 1,
    "Focused heading scrolls clear of the composer"
  );

  let { WidgetGenerator } = ChromeUtils.importESModule(
    "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
  );
  let { promise, reject } = Promise.withResolvers();
  let generate = sinon.stub(WidgetGenerator, "generate").returns(promise);
  registerCleanupFunction(() => generate.restore());
  panel.scrollTop = 0;
  panel.composer.focus();
  EventUtils.sendString("Make a reading log.", panel.documentGlobal);
  EventUtils.synthesizeKey("KEY_Enter", {}, panel.documentGlobal);
  await TestUtils.waitForCondition(
    () => panel.placeholder,
    "Placeholder shown"
  );
  is(
    groupFor(panel, "sidebar").querySelector(".widget-list").lastElementChild,
    panel.placeholder,
    "Placeholder ends the In sidebar list"
  );
  await TestUtils.waitForCondition(
    () =>
      panel.placeholder.getBoundingClientRect().bottom <=
        footer.getBoundingClientRect().top + 1 &&
      panel.placeholder.getBoundingClientRect().top >=
        panel.getBoundingClientRect().top - 1,
    "New placeholder scrolls clear of the composer"
  );
  reject(new Error("Generation failed"));
  await TestUtils.waitForCondition(() => panel.widgets.failed, "Failed");
  await panel.placeholder.updateComplete;
  panel.placeholder.shadowRoot
    .querySelector('[data-l10n-id="widget-placeholder-dismiss-button"]')
    .click();
  await TestUtils.waitForCondition(
    () => !panel.placeholder,
    "Placeholder removed"
  );
  generate.restore();
  SidebarController.hide();
});

function sizeMenuItem(menu) {
  return menu.querySelector(":scope > panel-item[submenu]");
}

function sizeItem(item, size) {
  return item.submenuPanel.querySelector(
    `panel-item[data-l10n-id="widget-studio-card-menu-size-${size}"]`
  );
}

async function openSizeSubmenu(item) {
  let shown = BrowserTestUtils.waitForEvent(item.submenuPanel, "shown");
  EventUtils.synthesizeMouseAtCenter(item, {}, item.documentGlobal);
  await shown;
  return item.submenuPanel;
}

function cardMenuOrder(menu) {
  return [...menu.children].map(child => {
    if (child.localName == "hr") {
      return "hr";
    }
    if (child.hasAttribute("submenu")) {
      return "change-size";
    }
    return child.dataset.l10nId;
  });
}

function isSizeChecked(item, size, checked) {
  let sizeEl = sizeItem(item, size);
  return (
    sizeEl.checked == checked &&
    sizeEl.button.getAttribute("aria-checked") == String(checked)
  );
}

add_task(async function test_card_menu_changes_size() {
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  setSignedIn(true);
  let panel = await openWidgetsSidebar();
  await TestUtils.waitForCondition(
    () => panel.authentication.authenticated,
    "Signed in"
  );
  let id = await installGeneratedWidget({ name: "Widget A" });
  let widget = WidgetManager.getWidgetByID(id);
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  is(widget.size, "large", "Generated widget starts large");
  Services.fog.testResetFOG();
  let sizes = () =>
    Glean.customWidgets.changeSize.testGetValue()?.map(e => e.extra.size) ?? [];

  let menu = await openCardMenu(card());
  Assert.deepEqual(
    cardMenuOrder(menu),
    [
      "widget-studio-card-menu-edit",
      "widget-studio-card-menu-move-to-homepage",
      "hr",
      "change-size",
      "widget-studio-card-menu-delete",
    ],
    "Card menu order"
  );
  let item = sizeMenuItem(menu);
  await TestUtils.waitForCondition(
    () =>
      item.label.textContent == "Change Size" &&
      sizeItem(item, "medium").label.textContent == "Medium" &&
      sizeItem(item, "large").label.textContent == "Large",
    "Size labels localized"
  );
  is(
    item.button.getAttribute("aria-haspopup"),
    "menu",
    "Change Size announces its submenu"
  );
  let submenu = await openSizeSubmenu(item);
  ok(isSizeChecked(item, "large", true), "Large checked");
  ok(isSizeChecked(item, "medium", false), "Medium not checked");

  let frame = card().frame;
  EventUtils.synthesizeMouseAtCenter(
    sizeItem(item, "medium"),
    {},
    item.documentGlobal
  );
  await TestUtils.waitForCondition(
    () => !menu.open && !submenu.open,
    "Menus closed"
  );
  is(widget.size, "medium", "Size changed");
  Assert.deepEqual(sizes(), ["medium"], "Picking a size records it");
  await TestUtils.waitForCondition(
    () => card().getAttribute("size") == "medium",
    "Card resized"
  );
  is(card().frame, frame, "Same frame after resizing");

  menu = await openCardMenu(card());
  item = sizeMenuItem(menu);
  submenu = await openSizeSubmenu(item);
  await TestUtils.waitForCondition(
    () =>
      isSizeChecked(item, "medium", true) &&
      isSizeChecked(item, "large", false),
    "Medium checked after the change"
  );
  widget.size = "large";
  await TestUtils.waitForCondition(
    () =>
      sizeItem(item, "large").button.getAttribute("aria-checked") == "true" &&
      sizeItem(item, "medium").button.getAttribute("aria-checked") == "false",
    "Check follows a size change made elsewhere"
  );
  ok(menu.open, "Menu stays open");
  ok(submenu.open, "Submenu stays open");
  Assert.deepEqual(sizes(), ["medium"], "A size set elsewhere records nothing");
  let hidden = BrowserTestUtils.waitForEvent(menu, "hidden");
  EventUtils.synthesizeKey("KEY_Escape", {}, window);
  await hidden;

  widget.enabled = true;
  await setGroupExpanded(panel, "homepage", true);
  await TestUtils.waitForCondition(
    () => widgetSlotInGroup(panel, id, "homepage"),
    "Card moved to the homepage group"
  );
  menu = await openCardMenu(card());
  Assert.deepEqual(
    cardMenuOrder(menu),
    [
      "widget-studio-card-menu-edit",
      "widget-studio-card-menu-move-to-sidebar",
      "hr",
      "change-size",
      "widget-studio-card-menu-delete",
    ],
    "Homepage card menu order"
  );
  item = sizeMenuItem(menu);
  submenu = await openSizeSubmenu(item);
  EventUtils.synthesizeMouseAtCenter(
    sizeItem(item, "medium"),
    {},
    item.documentGlobal
  );
  await TestUtils.waitForCondition(
    () => !menu.open && !submenu.open,
    "Menus closed"
  );
  is(widget.size, "medium", "Homepage widget resized");
  Assert.deepEqual(
    sizes(),
    ["medium", "medium"],
    "Homepage pick records the size"
  );

  menu = await openCardMenu(card());
  item = sizeMenuItem(menu);
  submenu = await openSizeSubmenu(item);
  EventUtils.synthesizeMouseAtCenter(
    sizeItem(item, "medium"),
    {},
    item.documentGlobal
  );
  await TestUtils.waitForCondition(
    () => !menu.open && !submenu.open,
    "Menus closed"
  );
  is(widget.size, "medium", "Size unchanged");
  Assert.deepEqual(
    sizes(),
    ["medium", "medium", "medium"],
    "Picking the size already chosen records it"
  );

  await uninstallGeneratedWidgets();
  SidebarController.hide();
});

add_task(async function test_card_menu_size_keyboard() {
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  setSignedIn(false);
  let panel = await openWidgetsSidebar();
  await TestUtils.waitForCondition(
    () => !panel.authentication.authenticated,
    "Signed out"
  );
  let id = await installGeneratedWidget({ name: "Widget A" });
  let widget = WidgetManager.getWidgetByID(id);
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  widget.size = "medium";
  await TestUtils.waitForCondition(
    () => card().getAttribute("size") == "medium",
    "Card resized"
  );

  Services.fog.testResetFOG();
  let menu = await openCardMenu(card());
  let item = sizeMenuItem(menu);
  EventUtils.synthesizeKey("KEY_ArrowDown", {}, window);
  await TestUtils.waitForCondition(
    () => item.matches(":focus-within"),
    "Change Size focused"
  );
  let shown = BrowserTestUtils.waitForEvent(item.submenuPanel, "shown");
  EventUtils.synthesizeKey("KEY_ArrowRight", {}, window);
  await shown;
  let submenu = item.submenuPanel;
  await TestUtils.waitForCondition(
    () => item.shadowRoot.activeElement == sizeItem(item, "medium"),
    "Medium focused"
  );
  EventUtils.synthesizeKey("KEY_ArrowDown", {}, window);
  EventUtils.synthesizeKey("KEY_Enter", {}, window);
  await TestUtils.waitForCondition(
    () => !menu.open && !submenu.open,
    "Menus closed"
  );
  is(widget.size, "large", "Large picked");
  Assert.deepEqual(
    Glean.customWidgets.changeSize.testGetValue()?.map(e => e.extra.size),
    ["large"],
    "Keyboard pick records the size"
  );
  await TestUtils.waitForCondition(
    () => card().shadowRoot.activeElement?.id == "menu-button",
    "Focus returns to the menu button"
  );

  await uninstallGeneratedWidgets();
  SidebarController.hide();
});

add_task(async function test_card_menu_size_needs_two_sizes() {
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(ORDER_PREF);
    Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
  });
  setSignedIn(false);
  let panel = await openWidgetsSidebar();
  await TestUtils.waitForCondition(
    () => !panel.authentication.authenticated,
    "Signed out"
  );
  let id = await installGeneratedWidget({ name: "Widget A" });
  let card = () => panel.querySelector(`moz-widget[widget-id="${id}"]`);
  await TestUtils.waitForCondition(() => card()?.frame, "Card drawn");
  let menu = await openCardMenu(card());
  Assert.deepEqual(
    cardMenuOrder(menu),
    [
      "widget-studio-card-menu-move-to-homepage",
      "hr",
      "change-size",
      "widget-studio-card-menu-delete",
    ],
    "Signed-out card menu order"
  );
  let hidden = BrowserTestUtils.waitForEvent(menu, "hidden");
  EventUtils.synthesizeKey("KEY_Escape", {}, window);
  await hidden;

  let single = WidgetManager.register({
    id: "single-size-test@widgets",
    name: "Widget B",
    src: "about:blank",
    sizes: ["medium"],
    generated: true,
    prefBranch: "browser.widgets.test.single-size",
  });
  registerCleanupFunction(() => {
    WidgetManager.unregister(single.id);
    WidgetManager.cleanupPrefs(single.id);
  });
  let singleCard = () =>
    panel.querySelector(`moz-widget[widget-id="${single.id}"]`);
  await TestUtils.waitForCondition(
    () => singleCard()?.frame,
    "Single-size card drawn"
  );
  menu = await openCardMenu(singleCard());
  ok(!sizeMenuItem(menu), "No Change Size for a single-size widget");
  hidden = BrowserTestUtils.waitForEvent(menu, "hidden");
  EventUtils.synthesizeKey("KEY_Escape", {}, window);
  await hidden;

  WidgetManager.unregister(single.id);
  await uninstallGeneratedWidgets();
  SidebarController.hide();
});
