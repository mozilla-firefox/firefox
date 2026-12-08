/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { WidgetManager } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
);
const { WidgetsController } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetsController.sys.mjs"
);
const { GENERATION_ERRORS } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
);

const ORDER_PREF = "browser.widgets.studio.order";
const NEWTAB_ORDER_PREF = "browser.newtabpage.activity-stream.widgets.order";

add_setup(mockAuthentication);

registerCleanupFunction(() => {
  Services.prefs.clearUserPref(ORDER_PREF);
  Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
});

function cardMenuItem(menu, l10nId) {
  return menu.querySelector(`:scope > panel-item[data-l10n-id="${l10nId}"]`);
}

async function clickCardMenuItem(menu, item) {
  let hidden = BrowserTestUtils.waitForEvent(menu, "hidden");
  EventUtils.synthesizeMouseAtCenter(item, {}, item.documentGlobal);
  await hidden;
}

add_task(async function test_picker_visibility() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    let panel = await openWidgetsSidebar();
    ok(!panel.picker, "No picker when signed out without widgets");

    await installGeneratedWidget({ name: "Widget A" });
    await TestUtils.waitForCondition(() => panel.picker, "Picker shown");
    is(panel.picker.value, "all", "All is selected by default");

    await uninstallGeneratedWidgets();
    await TestUtils.waitForCondition(() => !panel.picker, "Picker removed");
    ok(!panel.emptyState, "No empty state when signed out without widgets");
    ok(
      panel.shadowRoot.querySelector("#sign-in-prompt"),
      "Sign-in prompt shown"
    );

    setSignedIn(true);
    await TestUtils.waitForCondition(
      () => panel.picker,
      "Picker shown when signed in without widgets"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_picker_accessible_name() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let panel = await openWidgetsSidebar();
    let group = await TestUtils.waitForCondition(
      () =>
        panel.picker?.shadowRoot
          ?.querySelector("moz-fieldset")
          ?.shadowRoot?.querySelector('[role="radiogroup"]'),
      "Picker radio group rendered"
    );
    await TestUtils.waitForCondition(
      () => group.getAttribute("aria-label") == "Widgets to show",
      "Radio group has its accessible name"
    );
    let all = panel.picker.querySelector('[value="all"]');
    let homepage = panel.picker.querySelector('[value="homepage"]');
    await TestUtils.waitForCondition(
      () => all.label == "All" && homepage.label == "On homepage",
      "Picker item labels translated"
    );
    is(group.getAttribute("aria-label"), "Widgets to show", "Radio group name");
    is(all.label, "All", "All label");
    is(homepage.label, "On homepage", "On homepage label");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_homepage_view_filters_cards() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, a)?.collapsed && cardFor(panel, b)?.frame,
      "Enabled and disabled cards drawn"
    );
    let enabledCard = cardFor(panel, a);
    let disabledCard = cardFor(panel, b);
    await selectView(panel, "homepage");
    await TestUtils.waitForCondition(
      () => enabledCard.checkVisibility() && !disabledCard.checkVisibility(),
      "Only the enabled card is visible"
    );
    ok(enabledCard.checkVisibility(), "Enabled card visible");
    ok(!disabledCard.checkVisibility(), "Disabled card hidden");
    ok(disabledCard.isConnected, "Disabled card stays connected");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_view_round_trip_keeps_frames() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let name = "Widget A";
    let id = await installGeneratedWidget({ name });
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.frame,
      "Card frame drawn"
    );
    let card = cardFor(panel, id);
    let url = WebExtensionPolicy.getByID(id).getURL("widget.html");
    await TestUtils.waitForCondition(
      () =>
        card.frame.browsingContext?.currentWindowGlobal?.documentURI?.spec ==
        url,
      "Frame navigated to the widget URL"
    );
    await TestUtils.waitForCondition(
      async () =>
        (await SpecialPowers.spawn(
          card.frame,
          [],
          () => content.document.title
        )) == name,
      "Widget document loaded"
    );
    let frame = card.frame;
    let windowGlobal = frame.browsingContext.currentWindowGlobal;
    await SpecialPowers.spawn(frame, [], () => {
      let doc = content.document;
      if (!doc.body) {
        doc.documentElement.append(doc.createElement("body"));
      }
      doc.body.dataset.marker = "kept";
    });

    await selectView(panel, "homepage");
    await TestUtils.waitForCondition(
      () => !card.checkVisibility(),
      "Card hidden"
    );
    await selectView(panel, "all");
    await TestUtils.waitForCondition(
      () => card.checkVisibility(),
      "Card visible"
    );

    is(cardFor(panel, id), card, "Same card after switching views");
    is(card.frame, frame, "Same frame after switching views");
    is(
      frame.browsingContext.currentWindowGlobal,
      windowGlobal,
      "Same window global after switching views"
    );
    is(
      await SpecialPowers.spawn(
        frame,
        [],
        () => content.document.body.dataset.marker
      ),
      "kept",
      "Widget document state preserved"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_empty_state() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(() => panel.picker, "Picker shown");
    is(panel.view, "all", "All is the initial view");
    ok(!panel.emptyState, "No empty state on All without widgets");

    await selectView(panel, "homepage");
    await TestUtils.waitForCondition(
      () => panel.emptyState?.checkVisibility(),
      "Empty state shown on On homepage without widgets"
    );
    is(
      panel.emptyState.querySelector("h2").dataset.l10nId,
      "widget-studio-empty-title",
      "Empty-state heading"
    );
    is(
      panel.emptyState.querySelector("p").dataset.l10nId,
      "widget-studio-empty-description",
      "Empty-state description"
    );
    is(panel.emptyState.querySelector("img").alt, "", "Decorative image");

    let id = await installGeneratedWidget({ name: "Widget A" });
    await TestUtils.waitForCondition(
      () => cardFor(panel, id) && panel.emptyState?.checkVisibility(),
      "Empty state stays without enabled widgets"
    );

    setSignedIn(false);
    let message = await TestUtils.waitForCondition(
      () => panel.shadowRoot.querySelector("#sign-in-message"),
      "Sign-in message shown"
    );
    ok(
      !panel.shadowRoot.querySelector("#sign-in-prompt"),
      "No full sign-in prompt with widgets"
    );
    ok(
      panel.emptyState.checkVisibility(),
      "Empty state shown while signed out"
    );
    ok(
      message.compareDocumentPosition(panel.emptyState) &
        panel.documentGlobal.Node.DOCUMENT_POSITION_PRECEDING,
      "Empty state comes before the sign-in message"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_homepage_view_follows_changes_elsewhere() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let id = await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.frame,
      "Disabled card drawn"
    );
    let card = cardFor(panel, id);
    await selectView(panel, "homepage");
    await TestUtils.waitForCondition(
      () => panel.emptyState?.checkVisibility(),
      "Empty state shown"
    );

    WidgetManager.getWidgetByID(id).enabled = true;
    await TestUtils.waitForCondition(
      () => card.collapsed && card.checkVisibility() && !panel.emptyState,
      "Enabling the widget shows its collapsed card"
    );
    is(panel.view, "homepage", "Enabling elsewhere keeps the view");

    WidgetManager.getWidgetByID(id).enabled = false;
    await TestUtils.waitForCondition(
      () => !card.checkVisibility() && panel.emptyState?.checkVisibility(),
      "Disabling the widget restores the empty state"
    );
    is(panel.view, "homepage", "Disabling elsewhere keeps the view");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_empty_state_not_with_placeholder() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let panel = await openWidgetsSidebar();
    WidgetsController.lastFailure.set({
      prompt: "x",
      error: GENERATION_ERRORS.SERVICE,
      widgetId: null,
    });
    await TestUtils.waitForCondition(
      () => panel.placeholder,
      "Placeholder shown"
    );
    for (let view of ["all", "homepage"]) {
      await selectView(panel, view);
      ok(panel.placeholder.checkVisibility(), `Placeholder visible on ${view}`);
      ok(!panel.emptyState, `No empty state with a placeholder on ${view}`);
    }
  } finally {
    WidgetsController.lastFailure.clear();
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_view_resets_on_reopen() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let panel = await openWidgetsSidebar();
    await selectView(panel, "homepage");
    SidebarController.hide();
    panel = await openWidgetsSidebar();
    is(panel.view, "all", "Reopening the sidebar resets the view to All");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_move_to_sidebar_on_homepage_view_focus() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    let c = await installGeneratedWidget({ name: "Widget C" });
    for (let id of [a, b, c]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => [a, b, c].every(id => cardFor(panel, id)?.collapsed),
      "Three enabled cards drawn"
    );
    await selectView(panel, "homepage");
    let cardA = cardFor(panel, a);
    let cardB = cardFor(panel, b);
    let cardC = cardFor(panel, c);
    let buttonA = cardA.querySelector(".move-to-sidebar-button");
    let buttonB = cardB.querySelector(".move-to-sidebar-button");
    let buttonC = cardC.querySelector(".move-to-sidebar-button");
    await buttonB.updateComplete;
    buttonB.focus();
    is(
      panel.documentGlobal.document.activeElement,
      buttonB,
      "Widget B's move-to-sidebar button focused"
    );
    buttonB.scrollIntoView();
    EventUtils.synthesizeMouseAtCenter(buttonB, {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => !cardB.checkVisibility(),
      "Widget B hidden"
    );
    await TestUtils.waitForCondition(
      () => panel.documentGlobal.document.activeElement == buttonC,
      "Focus moves to Widget C's move-to-sidebar button"
    );
    is(
      panel.documentGlobal.document.activeElement,
      buttonC,
      "Widget C's move-to-sidebar button focused"
    );
    is(panel.view, "homepage", "Moving Widget B keeps the view");

    buttonC.scrollIntoView();
    EventUtils.synthesizeMouseAtCenter(buttonC, {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => !cardC.checkVisibility(),
      "Widget C hidden"
    );
    await TestUtils.waitForCondition(
      () => panel.documentGlobal.document.activeElement == buttonA,
      "Focus moves to Widget A's move-to-sidebar button"
    );
    is(
      panel.documentGlobal.document.activeElement,
      buttonA,
      "Widget A's move-to-sidebar button focused"
    );
    is(panel.view, "homepage", "Moving Widget C keeps the view");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_move_last_to_sidebar_focuses_picker() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let id = await installGeneratedWidget({ name: "Widget A" });
    WidgetManager.getWidgetByID(id).enabled = true;
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.collapsed,
      "Enabled card drawn"
    );
    await selectView(panel, "homepage");
    let card = cardFor(panel, id);
    let button = card.querySelector(".move-to-sidebar-button");
    let homepage = panel.picker.querySelector('[value="homepage"]');
    await button.updateComplete;
    button.focus();
    is(
      panel.documentGlobal.document.activeElement,
      button,
      "Move-to-sidebar button focused"
    );
    button.scrollIntoView();
    Services.fog.testResetFOG();
    EventUtils.synthesizeMouseAtCenter(button, {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => !card.checkVisibility() && panel.emptyState?.checkVisibility(),
      "The last card is hidden and the empty state is shown"
    );
    is(
      Glean.customWidgets.moveToSidebar.testGetValue()?.length,
      1,
      "Moving from the On homepage view records move_to_sidebar"
    );
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == homepage,
      "Focus moves to the On homepage picker item"
    );
    is(
      panel.shadowRoot.activeElement,
      homepage,
      "On homepage picker item focused"
    );
    ok(homepage.checked, "On homepage remains checked");
    is(panel.view, "homepage", "Moving the last widget keeps the view");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_card_menu_move_on_homepage_view() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    for (let id of [a, b]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => [a, b].every(id => cardFor(panel, id)?.collapsed),
      "Two enabled cards drawn"
    );
    await selectView(panel, "homepage");
    let cardA = cardFor(panel, a);
    let buttonB = cardFor(panel, b).querySelector(".move-to-sidebar-button");
    let menu = await openCardMenu(cardA);
    await clickCardMenuItem(
      menu,
      cardMenuItem(menu, "widget-studio-card-menu-move-to-sidebar")
    );
    await TestUtils.waitForCondition(
      () => !cardA.checkVisibility(),
      "Widget A hidden"
    );
    await TestUtils.waitForCondition(
      () => panel.documentGlobal.document.activeElement == buttonB,
      "Focus moves to Widget B's move-to-sidebar button after the menu hides"
    );
    is(
      panel.documentGlobal.document.activeElement,
      buttonB,
      "Widget B's move-to-sidebar button focused"
    );
    is(panel.view, "homepage", "Moving from the card menu keeps the view");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_card_hidden_elsewhere_moves_focus() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    for (let id of [a, b]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => [a, b].every(id => cardFor(panel, id)?.collapsed),
      "Two enabled cards drawn"
    );
    await selectView(panel, "homepage");
    let cardA = cardFor(panel, a);
    let cardB = cardFor(panel, b);
    let buttonA = cardA.querySelector(".move-to-sidebar-button");
    let buttonB = cardB.querySelector(".move-to-sidebar-button");
    let homepage = panel.picker.querySelector('[value="homepage"]');
    await buttonA.updateComplete;
    buttonA.focus();
    is(
      panel.documentGlobal.document.activeElement,
      buttonA,
      "Widget A's move-to-sidebar button focused"
    );
    WidgetManager.getWidgetByID(a).enabled = false;
    await TestUtils.waitForCondition(
      () => !cardA.checkVisibility(),
      "Disabling Widget A elsewhere hides its card"
    );
    await TestUtils.waitForCondition(
      () => panel.documentGlobal.document.activeElement == buttonB,
      "Focus moves to Widget B's move-to-sidebar button"
    );
    is(
      panel.documentGlobal.document.activeElement,
      buttonB,
      "Widget B's move-to-sidebar button focused"
    );

    buttonB.focus();
    WidgetManager.getWidgetByID(b).enabled = false;
    await TestUtils.waitForCondition(
      () => !cardB.checkVisibility() && panel.emptyState?.checkVisibility(),
      "Disabling Widget B elsewhere shows the empty state"
    );
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == homepage,
      "Focus moves to the On homepage picker item"
    );
    is(
      panel.shadowRoot.activeElement,
      homepage,
      "On homepage picker item focused"
    );
    ok(homepage.checked, "On homepage remains checked");
    is(panel.view, "homepage", "Disabling widgets elsewhere keeps the view");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_card_hidden_elsewhere_keeps_picker_focus() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    for (let id of [a, b]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => [a, b].every(id => cardFor(panel, id)?.collapsed),
      "Two enabled cards drawn"
    );
    await selectView(panel, "homepage");
    let cardA = cardFor(panel, a);
    let buttonA = cardA.querySelector(".move-to-sidebar-button");
    let homepage = panel.picker.querySelector('[value="homepage"]');
    await buttonA.updateComplete;
    buttonA.focus();
    is(
      panel.documentGlobal.document.activeElement,
      buttonA,
      "Widget A's move-to-sidebar button focused"
    );
    let blurred = BrowserTestUtils.waitForEvent(buttonA, "focusout");
    panel.picker.focus();
    let event = await blurred;
    ok(event.relatedTarget, "Focus leaves the card with a related target");
    is(
      panel.shadowRoot.activeElement,
      homepage,
      "On homepage picker item focused"
    );

    panel.focusedWidgetId = a;
    WidgetManager.getWidgetByID(a).enabled = false;
    await TestUtils.waitForCondition(
      () => !cardA.checkVisibility(),
      "Disabling Widget A elsewhere hides its card"
    );
    await panel.updateComplete;
    await cardFor(panel, b).updateComplete;
    await TestUtils.waitForTick();
    is(
      panel.shadowRoot.activeElement,
      homepage,
      "Stale widget focus does not move focus away from the picker"
    );
    ok(homepage.checked, "On homepage remains checked");
    is(panel.view, "homepage", "Disabling elsewhere keeps the view");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_delete_signed_out_focuses_sign_in() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => [a, b].every(id => cardFor(panel, id)?.frame),
      "Two cards drawn while signed out"
    );
    let menu = await openCardMenu(cardFor(panel, a));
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
    let closed = BrowserTestUtils.waitForDialogClose(
      panel.topWindow.document.getElementById("window-modal-dialog")
    );
    dialogWin.document
      .getElementById("deleteWidgetDialog")
      .getButton("accept")
      .click();
    await closed;
    await TestUtils.waitForCondition(
      () => !cardFor(panel, a),
      "Deleted card removed"
    );
    let button = await TestUtils.waitForCondition(
      () => panel.shadowRoot.querySelector("#sign-in-message #sign-in-button"),
      "Sign-in message button shown"
    );
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == button,
      "Focus moves to the sign-in button while signed out"
    );
    ok(cardFor(panel, b).checkVisibility(), "The other card remains visible");
    ok(!panel.authentication.authenticated, "Still signed out");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_delete_on_homepage_view_focuses_composer() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    for (let id of [a, b]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => [a, b].every(id => cardFor(panel, id)?.collapsed),
      "Two enabled cards drawn"
    );
    await selectView(panel, "homepage");
    let buttonB = cardFor(panel, b).querySelector(".move-to-sidebar-button");
    let buttonBFocused = false;
    buttonB.addEventListener("focus", () => (buttonBFocused = true));
    let menu = await openCardMenu(cardFor(panel, a));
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
    let closed = BrowserTestUtils.waitForDialogClose(
      panel.topWindow.document.getElementById("window-modal-dialog")
    );
    dialogWin.document
      .getElementById("deleteWidgetDialog")
      .getButton("accept")
      .click();
    await closed;
    await TestUtils.waitForCondition(
      () => !cardFor(panel, a),
      "Deleted card removed"
    );
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == panel.composer,
      "Focus moves to the composer"
    );
    await cardFor(panel, b).updateComplete;
    await TestUtils.waitForTick();
    is(panel.shadowRoot.activeElement, panel.composer, "Composer keeps focus");
    ok(!buttonBFocused, "Focus never moves to the next card");
    is(panel.view, "homepage", "Deleting keeps the view");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});
