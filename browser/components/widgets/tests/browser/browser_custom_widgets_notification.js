/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { WidgetsController } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetsController.sys.mjs"
);
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { MockRegistrar } = ChromeUtils.importESModule(
  "resource://testing-common/MockRegistrar.sys.mjs"
);
const { PURPOSES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);
const { openAIEngine } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs"
);
const { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
);

const PROVIDER_PREF = "extensions.widgets.generated.enabled";
const PROMPT = "weather in Paris";
const FILES = {
  "manifest.json": JSON.stringify({
    manifest_version: 3,
    name: "Test weather",
  }),
  "widget.html": "<!doctype html>",
};

const gShown = [];
let gL10n;
let mockEngine;
let controller;

add_setup(async function () {
  await mockAuthentication();
  setSignedIn(true);
  mockEngine = new MockEngineManager();
  let build = sinon.stub(openAIEngine, "build").callsFake(options =>
    build.wrappedMethod.call(openAIEngine, {
      ...options,
      purpose: PURPOSES.WIDGET_GENERATION,
    })
  );
  await setGeneratorRecords();
  await SpecialPowers.pushPrefEnv({ set: [[PROVIDER_PREF, true]] });

  let service = {
    QueryInterface: ChromeUtils.generateQI(["nsIAlertsService"]),
    showAlert(alert, listener) {
      gShown.push({ alert, listener });
    },
    closeAlert() {},
  };
  let cid = MockRegistrar.register("@mozilla.org/alerts-service;1", service);
  registerCleanupFunction(() => MockRegistrar.unregister(cid));

  gL10n = new Localization(["preview/widgets.ftl"]);
  controller = new WidgetsController({ addController() {} });

  registerCleanupFunction(async () => {
    for (let addon of await GeneratedWidgetsProvider.getAddonsByTypes([
      "generatedwidget",
    ])) {
      await GeneratedWidgetsProvider.uninstall(addon.id);
    }
    build.restore();
    await mockEngine.cleanupMocks();
    WidgetsController.lastFailure.clear();
    Services.prefs.clearUserPref("browser.widgets.studio.order");
    Services.prefs.clearUserPref(
      "browser.newtabpage.activity-stream.widgets.order"
    );
  });
});

async function startCreation() {
  let done = controller.create(PROMPT);
  let { respond, reject } = await mockEngine.captureRequest({
    purpose: PURPOSES.WIDGET_GENERATION,
  });
  return { done, respond, reject };
}

async function succeed(c) {
  c.respond(simulateWriteFileResponse(FILES));
  await mockEngine.respondTo({
    purpose: PURPOSES.WIDGET_GENERATION,
    response: "Done.",
  });
  return await c.done;
}

async function fail(c) {
  c.reject(new Error("Generation failed"));
  return await c.done;
}

async function title(id) {
  let [{ attributes }] = await gL10n.formatMessages([{ id }]);
  return attributes.find(attribute => attribute.name == "title").value;
}

async function waitForAlert(id) {
  let expected = await title(id);
  await TestUtils.waitForCondition(
    () => gShown.some(({ alert }) => alert.title == expected),
    `Notification shown for ${id}`
  );
}

add_task(async function test_notifies_only_success_with_sidebar_closed() {
  gShown.length = 0;
  WidgetsController.lastFailure.clear();

  let canceled = await startCreation();
  controller.cancel();
  is(await canceled.done, null, "Creation canceled");
  // Answer the canceled request so the next capture gets the new one.
  canceled.respond("A late reply.");

  await openWidgetsSidebar();
  is(await fail(await startCreation()), null, "Failed with the sidebar open");
  SidebarController.hide();

  ok(await succeed(await startCreation()), "Widget created");
  await waitForAlert("custom-widgets-notification-created");
  is(gShown.length, 1, "Only the success with the sidebar closed notified");
  ok(gShown[0].alert.textClickable, "Clickable");
});

add_task(async function test_failure_notification_opens_sidebar() {
  gShown.length = 0;
  WidgetsController.lastFailure.clear();

  is(await fail(await startCreation()), null, "Creation failed");
  await waitForAlert("custom-widgets-notification-failed");
  is(gShown.length, 1, "One alert");
  let [{ listener }] = gShown;

  listener.observe(null, "alertshow", null);
  listener.observe(null, "alertfinished", null);
  ok(!SidebarController.isOpen, "Only a click opens the sidebar");

  let focused = BrowserTestUtils.waitForEvent(window, "SidebarFocused");
  listener.observe(null, "alertclickcallback", null);
  await focused;
  is(SidebarController.currentID, WIDGETS_VIEW, "Custom Widgets sidebar open");
  let panel = SidebarController.browser.contentDocument.querySelector(
    "sidebar-widget-studio"
  );
  await waitForSignInStatus(panel);
  let { placeholder } = panel;
  ok(placeholder, "Error placeholder shown");
  await placeholder.updateComplete;
  ok(
    placeholder.shadowRoot.querySelector(
      '[data-l10n-id="widget-placeholder-edit-button"]'
    ),
    "Try again shown"
  );
  SidebarController.hide();
});
