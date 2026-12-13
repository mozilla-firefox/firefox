/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { WidgetManager } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
);

const ORDER_PREF = "browser.widgets.studio.order";
const NEWTAB_ORDER_PREF = "browser.newtabpage.activity-stream.widgets.order";

add_setup(mockAuthentication);

registerCleanupFunction(() => {
  Services.prefs.clearUserPref(ORDER_PREF);
  Services.prefs.clearUserPref(NEWTAB_ORDER_PREF);
});

add_task(async function test_signed_out_with_widgets_shows_message() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    let prompt = () => panel.shadowRoot.querySelector("#sign-in-prompt");
    let message = () => panel.shadowRoot.querySelector("#sign-in-message");
    await TestUtils.waitForCondition(message, "Sign-in message shown");
    ok(!prompt(), "No full sign-in prompt with widgets");

    let paragraph = message().querySelector("p");
    let button = message().querySelector("#sign-in-button");
    is(
      paragraph.dataset.l10nId,
      "widget-studio-signed-out-message",
      "Sign-in message localization ID"
    );
    is(
      button.dataset.l10nId,
      "widget-studio-sign-in-button",
      "Sign-in button localization ID"
    );
    is(button.type, "primary", "Sign-in button is primary");
    is(message().getAttribute("role"), "group", "The message is a group");
    is(
      panel.shadowRoot.getElementById(
        message().getAttribute("aria-labelledby")
      ),
      paragraph,
      "The group is named by its text"
    );
    await panel.ownerDocument.l10n.translateFragment(message());
    is(
      paragraph.textContent,
      "Sign in again to create or edit widgets.",
      "The message is translated"
    );
    is(button.label, "Sign in", "The button label is translated");
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_message_follows_widgets() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    let panel = await openWidgetsSidebar();
    let prompt = () => panel.shadowRoot.querySelector("#sign-in-prompt");
    let message = () => panel.shadowRoot.querySelector("#sign-in-message");
    ok(prompt(), "Full sign-in prompt shown without widgets");
    ok(!message(), "No sign-in message without widgets");

    await installGeneratedWidget({ name: "Widget A" });
    await TestUtils.waitForCondition(
      () => message() && !prompt(),
      "Installing a widget replaces the prompt with the message"
    );

    await uninstallGeneratedWidgets();
    await TestUtils.waitForCondition(
      () => prompt() && !message(),
      "Removing the last widget replaces the message with the prompt"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_message_follows_sign_in() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    let prompt = () => panel.shadowRoot.querySelector("#sign-in-prompt");
    let message = () => panel.shadowRoot.querySelector("#sign-in-message");
    await TestUtils.waitForCondition(message, "Sign-in message shown");

    setSignedIn(true);
    await TestUtils.waitForCondition(
      () => !message() && !prompt() && panel.composer,
      "Signing in replaces the message with the composer"
    );

    setSignedIn(false);
    await TestUtils.waitForCondition(
      message,
      "Signing out restores the sign-in message"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_message_sign_in_starts_flow() {
  await uninstallGeneratedWidgets();
  let fxaSignInFlow;
  try {
    const { SpecialMessageActions } = ChromeUtils.importESModule(
      "resource://messaging-system/lib/SpecialMessageActions.sys.mjs"
    );
    fxaSignInFlow = sinon
      .stub(SpecialMessageActions, "fxaSignInFlow")
      .resolves(false);
    setSignedIn(false);
    await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    let message = () => panel.shadowRoot.querySelector("#sign-in-message");
    await TestUtils.waitForCondition(message, "Sign-in message shown");
    message().querySelector("#sign-in-button").click();

    ok(fxaSignInFlow.calledOnce, "Clicking Sign in starts the FxA flow");
    let [data] = fxaSignInFlow.firstCall.args;
    is(data.entrypoint, "widget_studio", "The entrypoint is Widget Studio");
  } finally {
    fxaSignInFlow?.restore();
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_message_waits_for_status() {
  await uninstallGeneratedWidgets();
  let lookup;
  let panel;
  try {
    await installGeneratedWidget({ name: "Widget A" });
    lookup = holdSignedInUser();
    panel = await openWidgetsSidebar(window, { waitForStatus: false });
    let prompt = () => panel.shadowRoot.querySelector("#sign-in-prompt");
    let message = () => panel.shadowRoot.querySelector("#sign-in-message");
    await panel.updateComplete;
    ok(panel.authentication.isStatusPending, "The status is unknown");
    ok(!message(), "No sign-in message while status is pending");
    ok(!prompt(), "No full sign-in prompt while status is pending");

    lookup.resolve(null);
    await waitForSignInStatus(panel);
    ok(message(), "The message shows once signed-out status is known");
    ok(!prompt(), "No full sign-in prompt with widgets");
  } finally {
    lookup?.resolve(null);
    if (panel) {
      await waitForSignInStatus(panel);
    }
    await uninstallGeneratedWidgets();
    closeWidgetsSidebar();
  }
});

add_task(async function test_sidebar_focus_signed_out() {
  await uninstallGeneratedWidgets();
  for (let withWidget of [false, true]) {
    try {
      setSignedIn(false);
      if (withWidget) {
        await installGeneratedWidget({ name: "Widget A" });
      }
      let panel = await openWidgetsSidebar();
      let container = withWidget ? "#sign-in-message" : "#sign-in-prompt";
      let button = await TestUtils.waitForCondition(
        () => panel.shadowRoot.querySelector(`${container} #sign-in-button`),
        "Sign-in button shown"
      );
      await button.updateComplete;
      SidebarController.panelHeader.closeButton.focus();
      isnot(
        panel.shadowRoot.activeElement,
        button,
        "Sign-in button is not focused before the sidebar focus event"
      );

      await panel.handleSidebarFocusedEvent();
      is(
        panel.shadowRoot.activeElement,
        button,
        "Sidebar focus moves to the sign-in button while signed out"
      );
    } finally {
      await uninstallGeneratedWidgets();
      SidebarController.hide();
    }
  }
});

add_task(async function test_sidebar_focus_waits_for_status() {
  await uninstallGeneratedWidgets();
  for (let withWidget of [false, true]) {
    let lookup;
    let panel;
    try {
      if (withWidget) {
        await installGeneratedWidget({ name: "Widget A" });
      }
      lookup = holdSignedInUser();
      panel = await openWidgetsSidebar(window, { waitForStatus: false });
      ok(panel.authentication.isStatusPending, "The status is unknown");

      lookup.resolve(null);
      let container = withWidget ? "#sign-in-message" : "#sign-in-prompt";
      let button = await TestUtils.waitForCondition(
        () => panel.shadowRoot.querySelector(`${container} #sign-in-button`),
        "Sign-in button shown"
      );
      await TestUtils.waitForCondition(
        () => panel.shadowRoot.activeElement == button,
        "Focus moves to the sign-in button once the status is known"
      );
    } finally {
      lookup?.resolve(null);
      if (panel) {
        await waitForSignInStatus(panel);
      }
      await uninstallGeneratedWidgets();
      closeWidgetsSidebar();
    }
  }
});

add_task(async function test_sign_out_moves_focus_to_sign_in() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(true);
    let panel = await openWidgetsSidebar();
    await TestUtils.waitForCondition(
      () => panel.composer?.shadowRoot.activeElement?.localName == "textarea",
      "Composer textarea focused"
    );

    setSignedIn(false);
    let button = await TestUtils.waitForCondition(
      () => panel.shadowRoot.querySelector("#sign-in-prompt #sign-in-button"),
      "Full sign-in prompt button shown"
    );
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == button,
      "Signing out moves focus to the sign-in button"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(async function test_sign_in_moves_focus_to_composer() {
  await uninstallGeneratedWidgets();
  try {
    setSignedIn(false);
    await installGeneratedWidget({ name: "Widget A" });
    let panel = await openWidgetsSidebar();
    let button = await TestUtils.waitForCondition(
      () => panel.shadowRoot.querySelector("#sign-in-message #sign-in-button"),
      "Sign-in message button shown"
    );
    await button.updateComplete;
    button.focus();

    setSignedIn(true);
    let composer = await TestUtils.waitForCondition(
      () => panel.composer,
      "Composer shown"
    );
    await TestUtils.waitForCondition(
      () => panel.shadowRoot.activeElement == composer,
      "Signing in moves focus to the composer"
    );
  } finally {
    await uninstallGeneratedWidgets();
    SidebarController.hide();
  }
});

add_task(
  async function test_uninstall_last_widget_on_homepage_focuses_sign_in() {
    await uninstallGeneratedWidgets();
    try {
      setSignedIn(false);
      let id = await installGeneratedWidget({ name: "Widget A" });
      WidgetManager.getWidgetByID(id).enabled = true;
      let panel = await openWidgetsSidebar();
      await setGroupExpanded(panel, "homepage", true);
      await TestUtils.waitForCondition(
        () => cardFor(panel, id)?.frame,
        "Homepage card has a frame while signed out"
      );
      cardFor(panel, id).frame.focus();
      let moveButton = await TestUtils.waitForCondition(
        () =>
          panel.querySelector(
            `.card-actions[widget-id="${id}"] .move-to-sidebar-button`
          ),
        "Move-to-sidebar button shown"
      );
      await moveButton.updateComplete;
      moveButton.focus();

      await uninstallGeneratedWidgets();
      let button = await TestUtils.waitForCondition(
        () => panel.shadowRoot.querySelector("#sign-in-prompt #sign-in-button"),
        "Full sign-in prompt button shown"
      );
      await TestUtils.waitForCondition(
        () => panel.shadowRoot.activeElement == button,
        "Removing the last widget moves focus to the sign-in button"
      );
    } finally {
      await uninstallGeneratedWidgets();
      SidebarController.hide();
    }
  }
);
