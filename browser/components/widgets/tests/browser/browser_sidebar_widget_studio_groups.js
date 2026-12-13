/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { WidgetManager } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
);

const ORDER_PREF = "browser.widgets.studio.order";
const EXPANDED_GROUPS_PREF = "browser.widgets.studio.expandedGroups";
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

add_task(async function test_groups_visibility() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    let panel = await openWidgetsSidebar();
    is(groupFor(panel, "homepage"), null, "No homepage group without widgets");
    is(groupFor(panel, "sidebar"), null, "No sidebar group without widgets");
    ok(
      panel.shadowRoot.querySelector("#sign-in-prompt").checkVisibility(),
      "Sign-in prompt shown"
    );
    ok(
      panel.shadowRoot.querySelector(".widgets").hidden,
      "Widget area is hidden while signed out without widgets"
    );

    setSignedIn(true);
    await TestUtils.waitForCondition(
      () => groupFor(panel, "homepage") && groupFor(panel, "sidebar"),
      "Both groups render while signed in without widgets"
    );
    let homepage = groupFor(panel, "homepage");
    let sidebar = groupFor(panel, "sidebar");
    await homepage.updateComplete;
    await sidebar.updateComplete;
    ok(
      !panel.shadowRoot.querySelector(".widgets").hidden,
      "Widget area is available while signed in without widgets"
    );
    for (let group of [homepage, sidebar]) {
      is(
        JSON.parse(group.dataset.l10nArgs).count,
        0,
        "Empty group has count zero"
      );
    }
    is(sidebar.expanded, true, "Empty sidebar group starts open");
    is(homepage.expanded, false, "Empty homepage group starts folded");

    let a = await installGeneratedWidget({ name: "Widget A" });
    await TestUtils.waitForCondition(
      () => JSON.parse(sidebar.dataset.l10nArgs).count == 1 && sidebar.expanded,
      "Installing a widget keeps the sidebar group open with count one"
    );
    is(groupFor(panel, "homepage"), homepage, "Homepage group stays rendered");
    is(groupFor(panel, "sidebar"), sidebar, "Sidebar group stays rendered");
    is(
      JSON.parse(homepage.dataset.l10nArgs).count,
      0,
      "Homepage count is zero"
    );
    ok(!homepage.expanded, "Empty homepage group stays folded");
    is(cardFor(panel, a).slot, "sidebar", "Card assigned to the sidebar group");

    WidgetManager.getWidgetByID(a).enabled = true;
    await TestUtils.waitForCondition(
      () =>
        JSON.parse(homepage.dataset.l10nArgs).count == 1 &&
        !homepage.expanded &&
        JSON.parse(sidebar.dataset.l10nArgs).count == 0 &&
        sidebar.expanded,
      "Enabling the widget changes counts without changing either group's expansion"
    );
    is(groupFor(panel, "homepage"), homepage, "Homepage group stays rendered");
    is(groupFor(panel, "sidebar"), sidebar, "Sidebar group stays rendered");
    is(
      cardFor(panel, a).slot,
      "homepage",
      "Card assigned to the homepage group"
    );

    await uninstallGeneratedWidgets();
    await TestUtils.waitForCondition(
      () =>
        JSON.parse(homepage.dataset.l10nArgs).count == 0 &&
        !homepage.expanded &&
        JSON.parse(sidebar.dataset.l10nArgs).count == 0 &&
        sidebar.expanded,
      "Removing the widget leaves both groups empty with their expansion unchanged"
    );
    is(
      groupFor(panel, "homepage"),
      homepage,
      "Empty homepage group stays rendered"
    );
    is(
      groupFor(panel, "sidebar"),
      sidebar,
      "Empty sidebar group stays rendered"
    );
    is(
      JSON.parse(sidebar.dataset.l10nArgs).count,
      0,
      "Sidebar count stays zero"
    );
    ok(sidebar.expanded, "Empty sidebar group stays open");

    setSignedIn(false);
    await TestUtils.waitForCondition(
      () => !groupFor(panel, "homepage") && !groupFor(panel, "sidebar"),
      "Signing out without widgets removes both groups"
    );
    ok(
      panel.shadowRoot.querySelector(".widgets").hidden,
      "Widget area is hidden again"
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
    let a = await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    let homepage = groupFor(panel, "homepage");
    await homepage.updateComplete;
    ok(!homepage.expanded, "Empty homepage group starts folded");

    await setGroupExpanded(panel, "homepage", true);
    ok(
      panel.homepageEmptyState.checkVisibility(),
      "Empty state is visible in the open group"
    );
    is(
      panel.homepageEmptyState.querySelector("h2").dataset.l10nId,
      "widget-studio-empty-title",
      "Empty state title localization ID"
    );
    is(
      panel.homepageEmptyState.querySelector("p").dataset.l10nId,
      "widget-studio-empty-description",
      "Empty state description localization ID"
    );
    is(
      panel.homepageEmptyState.querySelector("img").getAttribute("alt"),
      "",
      "Decorative image has empty alt text"
    );
    ok(
      groupFor(panel, "homepage").contains(panel.homepageEmptyState),
      "Empty state is inside the homepage group"
    );

    WidgetManager.getWidgetByID(a).enabled = true;
    await TestUtils.waitForCondition(
      () => !panel.homepageEmptyState,
      "Empty state is removed when a widget is on the homepage"
    );
    setSignedIn(false);
    let message = await TestUtils.waitForCondition(
      () => panel.shadowRoot.querySelector("#sign-in-message"),
      "Sign-in message shown"
    );
    WidgetManager.getWidgetByID(a).enabled = false;
    await TestUtils.waitForCondition(
      () => panel.homepageEmptyState,
      "Empty state returns when no widgets are on the homepage"
    );
    ok(
      message.compareDocumentPosition(panel.homepageEmptyState) &
        panel.documentGlobal.Node.DOCUMENT_POSITION_PRECEDING,
      "Empty state comes before the sign-in message"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_sidebar_empty_state() {
  await uninstallGeneratedWidgets();
  let { WidgetGenerator } = ChromeUtils.importESModule(
    "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
  );
  let generation = Promise.withResolvers();
  let generate = sinon
    .stub(WidgetGenerator, "generate")
    .returns(generation.promise);
  let panel;
  try {
    setSignedIn(true);
    let id = await installGeneratedWidget({ name: "Widget A" });
    WidgetManager.getWidgetByID(id).enabled = true;
    panel = await openWidgetsSidebar();
    await groupFor(panel, "sidebar").updateComplete;
    ok(
      panel.sidebarEmptyState.checkVisibility(),
      "Custom Widgets sidebar shows the sidebar empty state"
    );
    is(
      panel.sidebarEmptyState.querySelector("h2").dataset.l10nId,
      "widget-studio-sidebar-empty-title",
      "Sidebar empty state title localization ID"
    );
    is(
      panel.sidebarEmptyState.querySelector("p").dataset.l10nId,
      "widget-studio-sidebar-empty-description",
      "Sidebar empty state description localization ID"
    );
    let image = panel.sidebarEmptyState.querySelector("img");
    is(image.getAttribute("alt"), "", "Decorative image has empty alt text");
    is(
      image.getAttribute("src"),
      "chrome://browser/content/widgets/kit-sleep-inactive.svg",
      "Sidebar empty state uses the sleeping illustration"
    );
    ok(
      groupFor(panel, "sidebar").contains(panel.sidebarEmptyState),
      "Sidebar empty state is inside the sidebar group"
    );

    WidgetManager.getWidgetByID(id).enabled = false;
    await TestUtils.waitForCondition(
      () => !panel.sidebarEmptyState,
      "Sidebar empty state is removed when a widget moves to the sidebar"
    );
    await uninstallGeneratedWidgets();
    await TestUtils.waitForCondition(
      () => panel.sidebarEmptyState?.checkVisibility(),
      "Sidebar empty state returns with no installed widgets"
    );
    let emptyState = panel.sidebarEmptyState;
    panel.composer.focus();
    EventUtils.sendString("Make a reading log.", panel.documentGlobal);
    EventUtils.synthesizeKey("KEY_Enter", {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => panel.placeholder && generate.called,
      "Custom Widgets sidebar starts creation and shows its placeholder"
    );
    await panel.placeholder.updateComplete;
    is(
      panel.sidebarEmptyState,
      emptyState,
      "Sidebar empty state stays rendered"
    );
    ok(
      emptyState.checkVisibility() && panel.placeholder.checkVisibility(),
      "Sidebar empty state stays visible alongside the creation placeholder"
    );
  } finally {
    generate.restore();
    if (generate.called) {
      panel.widgets.cancel();
      generation.reject(new DOMException("Canceled", "AbortError"));
      await TestUtils.waitForCondition(
        () => !panel.widgets.generating,
        "Custom Widgets sidebar finishes canceling the pending creation"
      );
      await panel.updateComplete;
    }
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_count_includes_updating_widget() {
  await uninstallGeneratedWidgets();
  let { WidgetGenerator } = ChromeUtils.importESModule(
    "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
  );
  let generation = Promise.withResolvers();
  let generate = sinon
    .stub(WidgetGenerator, "generate")
    .returns(generation.promise);
  let panel;
  try {
    setSignedIn(true);
    let id = await installGeneratedWidget({ name: "Widget A" });
    panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.frame,
      "Custom Widgets sidebar draws the widget before editing"
    );
    let menu = await openCardMenu(cardFor(panel, id));
    await clickCardMenuItem(
      menu,
      cardMenuItem(menu, "widget-studio-card-menu-edit")
    );
    await TestUtils.waitForCondition(
      () =>
        panel.editing?.id == id &&
        panel.composer?.shadowRoot.activeElement?.localName == "textarea",
      "Custom Widgets sidebar opens the composer to edit the sidebar widget"
    );
    panel.composer.focus();
    EventUtils.synthesizeKey("a", { accelKey: true }, panel.documentGlobal);
    EventUtils.sendString("Make a reading log.", panel.documentGlobal);
    EventUtils.synthesizeKey("KEY_Enter", {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => panel.placeholder && generate.called,
      "Custom Widgets sidebar starts updating and shows its placeholder"
    );
    await panel.placeholder.updateComplete;
    let sidebar = groupFor(panel, "sidebar");
    is(
      JSON.parse(sidebar.dataset.l10nArgs).count,
      1,
      "Updating widget is counted"
    );
    is(
      panel.sidebarEmptyState,
      null,
      "Updating widget prevents the empty state"
    );
    ok(panel.placeholder.checkVisibility(), "Update placeholder is visible");
    ok(!cardFor(panel, id), "Update placeholder replaces the widget card");

    generation.reject(new Error("Generation failed"));
    await TestUtils.waitForCondition(
      () => panel.widgets.failed,
      "Custom Widgets sidebar records the failed update"
    );
    await panel.updateComplete;
    await panel.placeholder.updateComplete;
    is(
      JSON.parse(sidebar.dataset.l10nArgs).count,
      1,
      "Widget is still counted after its update fails"
    );
    is(panel.sidebarEmptyState, null, "Failed update prevents the empty state");
    ok(panel.placeholder.error, "Update placeholder shows the failure");
    ok(
      panel.placeholder.checkVisibility(),
      "Failed update placeholder is visible"
    );
    ok(
      !cardFor(panel, id),
      "Failed update placeholder still replaces the card"
    );
  } finally {
    generate.restore();
    if (generate.called) {
      panel.widgets.cancel();
      generation.reject(new DOMException("Canceled", "AbortError"));
      await TestUtils.waitForCondition(
        () => !panel.widgets.generating,
        "Custom Widgets sidebar settles the update before cleanup"
      );
      panel.widgets.dismiss();
      await panel.updateComplete;
    }
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_groups_keep_widget_order() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    for (let name of ["Widget A", "Widget B", "Widget C"]) {
      await installGeneratedWidget({ name });
    }
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => panel.querySelectorAll("moz-widget").length == 3,
      "Three cards drawn"
    );
    let group = groupFor(panel, "sidebar");
    await group.updateComplete;
    Assert.deepEqual(
      group
        .querySelector("slot")
        .assignedElements()
        .filter(element => element.matches("moz-widget"))
        .map(card => card.getAttribute("widget-id")),
      panel.widgets.all.map(widget => widget.id),
      "Sidebar group keeps the existing widget order"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_group_headings() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    await installGeneratedWidget({ name: "Widget B" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    let homepage = await TestUtils.waitForCondition(
      () => groupFor(panel, "homepage"),
      "Homepage group rendered"
    );
    let sidebar = await TestUtils.waitForCondition(
      () => groupFor(panel, "sidebar"),
      "Sidebar group rendered"
    );
    await homepage.updateComplete;
    await sidebar.updateComplete;
    is(sidebar.expanded, true, "Sidebar group starts open");
    is(homepage.expanded, false, "Homepage group starts folded");
    ok(
      sidebar.compareDocumentPosition(homepage) &
        panel.documentGlobal.Node.DOCUMENT_POSITION_FOLLOWING,
      "In sidebar comes before On homepage"
    );
    let accessibility = Cc["@mozilla.org/accessibilityService;1"].getService(
      Ci.nsIAccessibilityService
    );
    await TestUtils.waitForCondition(
      () =>
        accessibility.getAccessibleFor(homepage.summaryEl)?.name ==
        "On homepage (1)",
      "Homepage summary has its translated accessible name"
    );
    await TestUtils.waitForCondition(
      () =>
        accessibility.getAccessibleFor(sidebar.summaryEl)?.name ==
        "In sidebar (1)",
      "Sidebar summary has its translated accessible name"
    );
    Assert.deepEqual(
      panel.ownerDocument.l10n.getAttributes(homepage),
      { id: "widget-studio-group-homepage", args: { count: 1 } },
      "Homepage group uses the homepage heading"
    );
    Assert.deepEqual(
      panel.ownerDocument.l10n.getAttributes(sidebar),
      { id: "widget-studio-group-sidebar", args: { count: 1 } },
      "Sidebar group uses the sidebar heading"
    );

    sidebar.summaryEl.focus();
    EventUtils.synthesizeKey("KEY_Enter", {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => !sidebar.expanded,
      "Enter folds the group"
    );
    EventUtils.synthesizeKey(" ", {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => sidebar.expanded,
      "Space unfolds the group"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_long_heading_wraps() {
  await uninstallGeneratedWidgets();
  let box = SidebarController._box;
  let oldWidth = box.style.width;
  try {
    setSignedIn(true);
    await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    let group = await TestUtils.waitForCondition(
      () => groupFor(panel, "sidebar"),
      "Sidebar group rendered"
    );
    await TestUtils.waitForCondition(
      () => group.headingEl?.textContent.trim(),
      "Real group heading translated"
    );
    box.style.width = "700px";
    await TestUtils.waitForCondition(
      () => panel.documentGlobal.innerWidth > 500,
      "Custom Widgets sidebar widened before resizing to its minimum"
    );
    let before = panel.documentGlobal.innerWidth;
    box.style.width = "1px";
    await TestUtils.waitForCondition(
      () => panel.documentGlobal.innerWidth < before,
      "Custom Widgets sidebar resized to its minimum"
    );
    let height = group.headingEl.getBoundingClientRect().height;
    group.heading = "A".repeat(120);
    await group.updateComplete;
    let heading = group.headingEl;
    let rect = heading.getBoundingClientRect();
    Assert.greater(rect.height, height, "Long heading wraps onto more lines");
    Assert.lessOrEqual(
      heading.scrollWidth,
      heading.clientWidth,
      "Heading does not overflow horizontally"
    );
    Assert.lessOrEqual(
      rect.right,
      group.getBoundingClientRect().right + 1,
      "Heading stays within the group"
    );
  } finally {
    box.style.width = oldWidth;
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_fold_keeps_frames() {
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

    await setGroupExpanded(panel, "sidebar", false);
    await TestUtils.waitForCondition(
      () => !card.checkVisibility(),
      "Card hidden"
    );
    await setGroupExpanded(panel, "sidebar", true);
    await TestUtils.waitForCondition(
      () => card.checkVisibility(),
      "Card visible"
    );

    is(cardFor(panel, id), card, "Same card after folding and unfolding");
    is(card.frame, frame, "Same frame after folding and unfolding");
    is(
      frame.browsingContext.currentWindowGlobal,
      windowGlobal,
      "Same window global after folding and unfolding"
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

add_task(async function test_groups_never_fold_themselves() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    let homepage = groupFor(panel, "homepage");
    await homepage.updateComplete;
    ok(homepage.expanded, "User opens the homepage group");
    WidgetManager.getWidgetByID(a).enabled = false;
    await TestUtils.waitForCondition(
      () => JSON.parse(homepage.dataset.l10nArgs).count == 0,
      "Homepage group is empty after its last widget leaves"
    );
    is(homepage.expanded, true, "Empty homepage group stays open");
    is(
      groupFor(panel, "homepage"),
      homepage,
      "Empty homepage group stays rendered"
    );
    WidgetManager.getWidgetByID(b).enabled = true;
    await TestUtils.waitForCondition(
      () => JSON.parse(homepage.dataset.l10nArgs).count == 1,
      "Homepage count updates when it gets a widget"
    );
    is(homepage.expanded, true, "Homepage group remains open");
    await setGroupExpanded(panel, "homepage", false);
    await installGeneratedWidget({ name: "Widget C" });
    await panel.updateComplete;
    await homepage.updateComplete;
    ok(!homepage.expanded, "User fold survives an unrelated render");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_move_buttons_keep_position() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    let c = await installGeneratedWidget({ name: "Widget C" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, b)?.frame,
      "Custom Widgets sidebar draws B's frame"
    );
    await setGroupExpanded(panel, "homepage", false);
    cardFor(panel, b).frame.focus();
    let add = await TestUtils.waitForCondition(
      () =>
        panel.querySelector(
          `.card-actions[widget-id="${b}"] .add-to-homepage-button`
        ),
      "Custom Widgets sidebar shows B's move-to-homepage button"
    );
    await add.updateComplete;
    add.scrollIntoView();
    EventUtils.synthesizeMouseAtCenter(add, {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () =>
        cardFor(panel, b).collapsed &&
        panel.ownerDocument.activeElement == cardFor(panel, c).frame,
      "Custom Widgets sidebar focuses C, the next sidebar widget"
    );
    await TestUtils.waitForTick();
    ok(
      !groupFor(panel, "homepage").expanded,
      "Custom Widgets sidebar leaves the homepage group folded"
    );
    is(
      JSON.parse(groupFor(panel, "homepage").dataset.l10nArgs).count,
      2,
      "Custom Widgets sidebar counts B in the homepage heading"
    );
    is(
      Services.prefs.getStringPref(EXPANDED_GROUPS_PREF, "sidebar"),
      "sidebar",
      "Custom Widgets sidebar doesn't save the homepage group as open"
    );

    await setGroupExpanded(panel, "homepage", true);
    await setGroupExpanded(panel, "sidebar", false);
    let move = cardFor(panel, b).querySelector(".move-to-sidebar-button");
    await move.updateComplete;
    move.scrollIntoView();
    EventUtils.synthesizeMouseAtCenter(move, {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () =>
        !cardFor(panel, b).collapsed &&
        panel.ownerDocument.activeElement ==
          cardFor(panel, a).querySelector(".move-to-sidebar-button"),
      "Custom Widgets sidebar focuses A's move-to-sidebar button"
    );
    await TestUtils.waitForTick();
    ok(
      !groupFor(panel, "sidebar").expanded,
      "Custom Widgets sidebar leaves the sidebar group folded"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_card_menu_move_keeps_position() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    let c = await installGeneratedWidget({ name: "Widget C" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, b)?.frame,
      "Custom Widgets sidebar draws B's frame for menu moves"
    );
    await setGroupExpanded(panel, "homepage", false);
    cardFor(panel, b).frame.focus();
    let menu = await openCardMenu(cardFor(panel, b));
    await clickCardMenuItem(
      menu,
      cardMenuItem(menu, "widget-studio-card-menu-move-to-homepage")
    );
    await TestUtils.waitForCondition(
      () =>
        cardFor(panel, b).collapsed &&
        panel.ownerDocument.activeElement == cardFor(panel, c).frame,
      "Custom Widgets sidebar focuses C after the menu closes"
    );
    await TestUtils.waitForTick();
    ok(
      !groupFor(panel, "homepage").expanded,
      "Custom Widgets sidebar leaves the homepage group folded after a tick"
    );
    is(
      panel.ownerDocument.activeElement,
      cardFor(panel, c).frame,
      "Custom Widgets sidebar keeps focus on C's frame after a tick"
    );

    await setGroupExpanded(panel, "homepage", true);
    menu = await openCardMenu(cardFor(panel, c));
    await clickCardMenuItem(
      menu,
      cardMenuItem(menu, "widget-studio-card-menu-move-to-homepage")
    );
    await TestUtils.waitForCondition(
      () =>
        cardFor(panel, c).collapsed && groupHeadingFocused(panel, "sidebar"),
      "Menu move out of the last sidebar widget focuses the sidebar heading"
    );
    await TestUtils.waitForTick();
    ok(
      groupHeadingFocused(panel, "sidebar"),
      "Custom Widgets sidebar keeps focus on the sidebar heading after a tick"
    );
    ok(
      panel.sidebarEmptyState.checkVisibility(),
      "Custom Widgets sidebar shows the sidebar empty state"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_failed_creation_opens_nothing() {
  await uninstallGeneratedWidgets();
  let { WidgetGenerator } = ChromeUtils.importESModule(
    "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
  );
  let generation = Promise.withResolvers();
  let generate = sinon
    .stub(WidgetGenerator, "generate")
    .returns(generation.promise);
  try {
    setSignedIn(true);
    await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "sidebar", false);
    panel.composer.focus();
    EventUtils.sendString("Make a reading log.", panel.documentGlobal);
    EventUtils.synthesizeKey("KEY_Enter", {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => panel.placeholder,
      "Custom Widgets sidebar shows the creation placeholder"
    );
    await TestUtils.waitForCondition(
      () => generate.called,
      "Custom Widgets sidebar starts generation through the composer"
    );
    generation.reject(new Error("Generation failed"));
    await TestUtils.waitForCondition(
      () => panel.widgets.failed,
      "Custom Widgets sidebar records the failed creation"
    );
    await panel.updateComplete;
    await TestUtils.waitForTick();
    ok(
      !groupFor(panel, "sidebar").expanded,
      "Custom Widgets sidebar leaves the sidebar group folded after failed creation"
    );
    let { placeholder } = panel;
    await placeholder.updateComplete;
    EventUtils.synthesizeMouseAtCenter(
      placeholder.shadowRoot.querySelector(
        '[data-l10n-id="widget-placeholder-dismiss-button"]'
      ),
      {},
      panel.documentGlobal
    );
    await TestUtils.waitForCondition(
      () => !panel.placeholder,
      "Custom Widgets sidebar dismisses the failed placeholder before cleanup"
    );
  } finally {
    generate.restore();
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_move_elsewhere_focus() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    let c = await installGeneratedWidget({ name: "Widget C" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    await TestUtils.waitForCondition(
      () =>
        cardFor(panel, a)?.querySelector(".move-to-sidebar-button") &&
        cardFor(panel, b)?.frame &&
        cardFor(panel, c)?.frame,
      "Enabled and disabled cards drawn"
    );
    let button = cardFor(panel, a).querySelector(".move-to-sidebar-button");
    await button.updateComplete;
    button.focus();
    is(
      panel.ownerDocument.activeElement,
      button,
      "Move-to-sidebar button focused before external move"
    );
    WidgetManager.getWidgetByID(a).enabled = false;
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == panel.composer,
      "External move from the homepage focuses the composer"
    );

    cardFor(panel, b).frame.focus();
    is(
      panel.ownerDocument.activeElement,
      cardFor(panel, b).frame,
      "Widget frame focused before external move"
    );
    WidgetManager.getWidgetByID(b).enabled = true;
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == panel.composer,
      "External move focuses the composer after removing the frame"
    );

    let sidebar = groupFor(panel, "sidebar");
    await sidebar.updateComplete;
    sidebar.summaryEl.focus();
    panel.focusedWidgetId = c;
    WidgetManager.getWidgetByID(c).enabled = true;
    await panel.updateComplete;
    await cardFor(panel, c).updateComplete;
    await TestUtils.waitForTick();
    is(
      groupFor(panel, "sidebar").shadowRoot.activeElement,
      groupFor(panel, "sidebar").summaryEl,
      "Stale widget focus leaves focus on the sidebar summary"
    );

    await TestUtils.waitForCondition(
      () => cardFor(panel, a)?.frame,
      "Sidebar card frame drawn"
    );
    cardFor(panel, a).frame.focus();
    gBrowser.selectedBrowser.focus();
    WidgetManager.getWidgetByID(a).enabled = true;
    await TestUtils.waitForCondition(
      () => cardFor(panel, a).collapsed,
      "External move collapses the card"
    );
    await TestUtils.waitForTick();
    is(
      document.activeElement,
      gBrowser.selectedBrowser,
      "Custom Widgets sidebar leaves focus in the selected browser"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_fallback_after_local_move() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    WidgetManager.getWidgetByID(b).enabled = true;
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () =>
        cardFor(panel, a)?.frame &&
        cardFor(panel, b)?.querySelector(".move-to-sidebar-button"),
      "Enabled and disabled cards drawn"
    );
    cardFor(panel, a).frame.focus();
    let add = await TestUtils.waitForCondition(
      () =>
        panel.querySelector(
          `.card-actions[widget-id="${a}"] .add-to-homepage-button`
        ),
      "Move-to-homepage button shown"
    );
    await add.updateComplete;
    add.scrollIntoView();
    EventUtils.synthesizeMouseAtCenter(add, {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () => groupHeadingFocused(panel, "sidebar"),
      "Local move focuses the emptied sidebar heading"
    );

    await setGroupExpanded(panel, "homepage", true);
    let button = cardFor(panel, b).querySelector(".move-to-sidebar-button");
    await button.updateComplete;
    button.focus();
    WidgetManager.getWidgetByID(b).enabled = false;
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == panel.composer,
      "Focus fallback still works after a local move"
    );
    is(
      panel.shadowRoot.activeElement,
      panel.composer,
      "External move falls back to the composer after a local move"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_delete_focuses_composer() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    for (let id of [a, b]) {
      WidgetManager.getWidgetByID(id).enabled = true;
    }
    let panel = await openWidgetsSidebar();
    await setGroupExpanded(panel, "homepage", true);
    await TestUtils.waitForCondition(
      () => [a, b].every(id => cardFor(panel, id)?.collapsed),
      "Two enabled cards drawn"
    );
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

add_task(async function test_signed_out_groups() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    let a = await installGeneratedWidget({ name: "Widget A" });
    let b = await installGeneratedWidget({ name: "Widget B" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () =>
        groupFor(panel, "homepage") &&
        groupFor(panel, "sidebar") &&
        cardFor(panel, b)?.frame,
      "Both groups show while signed out"
    );
    ok(
      groupFor(panel, "homepage").checkVisibility(),
      "Homepage group visible while signed out"
    );
    ok(
      groupFor(panel, "sidebar").checkVisibility(),
      "Sidebar group visible while signed out"
    );
    cardFor(panel, b).frame.focus();
    let button = await TestUtils.waitForCondition(
      () =>
        panel.querySelector(
          `.card-actions[widget-id="${b}"] .add-to-homepage-button`
        ),
      "Move-to-homepage button shown while signed out"
    );
    await button.updateComplete;
    button.scrollIntoView();
    EventUtils.synthesizeMouseAtCenter(button, {}, panel.documentGlobal);
    await TestUtils.waitForCondition(
      () =>
        cardFor(panel, b).slot == "homepage" &&
        groupFor(panel, "sidebar") &&
        JSON.parse(groupFor(panel, "sidebar").dataset.l10nArgs).count == 0 &&
        groupFor(panel, "sidebar").expanded,
      "Signed-out move puts both widgets in the homepage group"
    );
    let sidebar = groupFor(panel, "sidebar");
    ok(sidebar, "Empty sidebar group stays rendered while signed out");
    is(JSON.parse(sidebar.dataset.l10nArgs).count, 0, "Sidebar count is zero");
    is(sidebar.expanded, true, "Empty sidebar group stays open");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_groups_remember_state() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let a = await installGeneratedWidget({ name: "Widget A" });
    await installGeneratedWidget({ name: "Widget B" });
    WidgetManager.getWidgetByID(a).enabled = true;
    let panel = await openWidgetsSidebar();
    let homepage = groupFor(panel, "homepage");
    let sidebar = groupFor(panel, "sidebar");
    await homepage.updateComplete;
    await sidebar.updateComplete;
    ok(
      !Services.prefs.prefHasUserValue(EXPANDED_GROUPS_PREF),
      "Custom Widgets sidebar starts without a saved expansion state"
    );
    ok(sidebar.expanded, "Custom Widgets sidebar starts with sidebar open");
    ok(
      !homepage.expanded,
      "Custom Widgets sidebar starts with homepage folded"
    );
    await setGroupExpanded(panel, "sidebar", false);
    await setGroupExpanded(panel, "homepage", true);
    is(
      Services.prefs.getStringPref(EXPANDED_GROUPS_PREF),
      "homepage",
      "Custom Widgets sidebar saves only the open homepage group"
    );
    SidebarController.hide();
    panel = await openWidgetsSidebar();
    homepage = await TestUtils.waitForCondition(
      () => groupFor(panel, "homepage"),
      "Homepage group rendered after reopening"
    );
    sidebar = await TestUtils.waitForCondition(
      () => groupFor(panel, "sidebar"),
      "Sidebar group rendered after reopening"
    );
    await homepage.updateComplete;
    await sidebar.updateComplete;
    ok(
      homepage.expanded,
      "Custom Widgets sidebar remembers the open homepage group after reopening"
    );
    ok(
      !sidebar.expanded,
      "Custom Widgets sidebar remembers the folded sidebar group after reopening"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_pref_change_updates_panel() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let panel = await openWidgetsSidebar();
    Services.prefs.setStringPref(EXPANDED_GROUPS_PREF, "homepage");
    await TestUtils.waitForCondition(
      () =>
        !groupFor(panel, "sidebar").expanded &&
        groupFor(panel, "homepage").expanded,
      "Custom Widgets sidebar updates both groups from the expansion pref"
    );
    Services.prefs.setStringPref(EXPANDED_GROUPS_PREF, "");
    await TestUtils.waitForCondition(
      () =>
        !groupFor(panel, "sidebar").expanded &&
        !groupFor(panel, "homepage").expanded,
      "Custom Widgets sidebar folds both groups for an empty expansion pref"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_pref_junk_ignored() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    Services.prefs.setStringPref(EXPANDED_GROUPS_PREF, "foo,,homepage");
    let panel = await openWidgetsSidebar();
    let homepage = groupFor(panel, "homepage");
    let sidebar = groupFor(panel, "sidebar");
    await homepage.updateComplete;
    await sidebar.updateComplete;
    ok(
      homepage.expanded,
      "Custom Widgets sidebar opens the saved homepage group"
    );
    ok(
      !sidebar.expanded,
      "Custom Widgets sidebar leaves the sidebar group folded"
    );
    Assert.deepEqual(
      panel.widgets.expandedGroups,
      ["foo", "homepage"],
      "Custom Widgets sidebar keeps unknown group names and drops empty names"
    );
    await setGroupExpanded(panel, "homepage", false);
    is(
      Services.prefs.getStringPref(EXPANDED_GROUPS_PREF),
      "foo",
      "Custom Widgets sidebar removes only its own group name when folding"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_remote_fold_moves_focus() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let id = await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => cardFor(panel, id)?.frame,
      "Custom Widgets sidebar draws the widget's frame before a remote fold"
    );
    cardFor(panel, id).frame.focus();
    is(
      panel.ownerDocument.activeElement,
      cardFor(panel, id).frame,
      "Custom Widgets sidebar focuses the widget's frame before a remote fold"
    );
    Services.prefs.setStringPref(EXPANDED_GROUPS_PREF, "");
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == panel.composer,
      "Custom Widgets sidebar moves focus to the composer after a remote fold"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});
