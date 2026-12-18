/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { getFxAccountsSingleton } = ChromeUtils.importESModule(
  "resource://gre/modules/FxAccounts.sys.mjs"
);
const { PROMPT_MAJOR_VERSION } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);
const { UIState } = ChromeUtils.importESModule(
  "resource://services-sync/UIState.sys.mjs"
);

const WIDGETS_VIEW = "viewWidgetsSidebar";

registerCleanupFunction(() => {
  Services.prefs.clearUserPref("browser.widgets.studio.expandedGroups");
});

let gUIStateGet;
let gGetSignedInUser;

ChromeUtils.defineLazyGetter(this, "SidebarTestUtils", () => {
  const { SidebarTestUtils: utils } = ChromeUtils.importESModule(
    "resource://testing-common/SidebarTestUtils.sys.mjs"
  );
  utils.init(this);
  return utils;
});

/**
 * Opens Widget Studio and optionally waits for the sign-in status.
 *
 * @param {Window} [win=window] - the browser window
 * @param {object} [options]
 * @param {boolean} [options.waitForStatus=true] - pass false to return while the sign-in status is still unknown
 * @returns {Promise<SidebarWidgetStudio>} the panel
 */
async function openWidgetsSidebar(win = window, { waitForStatus = true } = {}) {
  await SidebarTestUtils.showPanel(win, WIDGETS_VIEW);
  const panel = await TestUtils.waitForCondition(
    () =>
      win.SidebarController.browser.contentDocument?.querySelector(
        "sidebar-widget-studio"
      ),
    "Panel in the sidebar"
  );
  if (waitForStatus) {
    await waitForSignInStatus(panel);
  }
  return panel;
}

/**
 * Closes Widget Studio and resets the mocked account lookup.
 */
function closeWidgetsSidebar() {
  SidebarController.hide();
  gGetSignedInUser.reset();
  gGetSignedInUser.resolves(null);
}

/**
 * Holds the account lookup until the returned deferred is settled.
 *
 * @returns {object} the deferred account lookup
 */
function holdSignedInUser() {
  setUIStatus(UIState.STATUS_NOT_CONFIGURED);
  const lookup = Promise.withResolvers();
  gGetSignedInUser.returns(lookup.promise);
  return lookup;
}

/**
 * Waits for the sign-in status and the panel's resulting update.
 *
 * @param {SidebarWidgetStudio} panel - the panel to wait for
 */
async function waitForSignInStatus(panel) {
  await TestUtils.waitForCondition(
    () => !panel.authentication.isStatusPending,
    "The sign-in status is known"
  );
  await panel.updateComplete;
}

/**
 * Mocks the FxA account state as signed out. Call setSignedIn to change it.
 */
async function mockAuthentication() {
  await SpecialPowers.pushPrefEnv({
    set: [["identity.fxaccounts.account.device.name", ""]],
  });
  gUIStateGet = sinon.stub(UIState, "get");
  gGetSignedInUser = sinon
    .stub(getFxAccountsSingleton(), "getSignedInUser")
    .resolves(null);
  setSignedIn(false);
  registerCleanupFunction(() => {
    gUIStateGet.restore();
    gGetSignedInUser.restore();
    Services.obs.notifyObservers(null, UIState.ON_UPDATE);
  });
}

/**
 * Sets the mocked FxA status without notifying observers.
 *
 * @param {string} status - a UIState.STATUS_* value
 */
function setUIStatus(status) {
  gUIStateGet.returns({ status });
}

/**
 * Sets whether the mocked FxA account is signed in.
 *
 * @param {boolean} signedIn - whether the account is signed in
 */
function setSignedIn(signedIn) {
  gUIStateGet.returns(
    signedIn
      ? { status: UIState.STATUS_SIGNED_IN, email: "test@example.com" }
      : { status: UIState.STATUS_NOT_CONFIGURED }
  );
  Services.obs.notifyObservers(null, UIState.ON_UPDATE);
}

const GENERATOR_RECORD = {
  id: "widget-generation-1-0",
  version: `${PROMPT_MAJOR_VERSION}.0`,
  model: "record-model",
  parameters: { reasoning_effort: "high" },
  prompt: "Record prompt",
};

/**
 * Replaces the widget-generation records in remote settings.
 *
 * @param {object[]} [records] - the records to store
 */
async function setGeneratorRecords(records = [GENERATOR_RECORD]) {
  let { RemoteSettings } = ChromeUtils.importESModule(
    "resource://services-settings/remote-settings.sys.mjs"
  );
  let client = RemoteSettings("widget-generation");
  await client.db.importChanges({}, Date.now(), records, { clear: true });
  registerCleanupFunction(() => client.db.clear());
}

const WIDGET_FILES = {
  "manifest.json": JSON.stringify({
    manifest_version: 3,
    name: "Test weather",
    description: "weather in Paris",
  }),
  "widget.html": "<!doctype html>",
};

/**
 * Mocks the model that generates widgets and turns on generated widgets. At
 * cleanup, uninstalls every generated widget.
 *
 * @returns {Promise<{mockEngine: MockEngineManager, build: object}>} the mock
 *   engine and the sinon stub on openAIEngine.build
 */
async function mockWidgetCreation() {
  let { MockEngineManager } = ChromeUtils.importESModule(
    "resource://testing-common/AIWindowTestUtils.sys.mjs"
  );
  let { PURPOSES } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
  );
  let { openAIEngine } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/models/openAIEngine.sys.mjs"
  );
  let { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
  );
  let mockEngine = new MockEngineManager();
  // The widget-generation service takes no `purpose`. MockEngineManager finds
  // engines by purpose, so this stub adds one.
  let build = sinon.stub(openAIEngine, "build").callsFake(options =>
    build.wrappedMethod.call(openAIEngine, {
      ...options,
      purpose: PURPOSES.WIDGET_GENERATION,
    })
  );
  await setGeneratorRecords();
  await SpecialPowers.pushPrefEnv({
    set: [["extensions.widgets.generated.enabled", true]],
  });
  registerCleanupFunction(async () => {
    for (let addon of await GeneratedWidgetsProvider.getAddonsByTypes([
      "generatedwidget",
    ])) {
      await GeneratedWidgetsProvider.uninstall(addon.id);
    }
    build.restore();
    await mockEngine.cleanupMocks();
  });
  return { mockEngine, build };
}

/**
 * Builds a model reply that calls write_file once for each file.
 *
 * @param {{[path: string]: string}} files - the file contents, by path
 * @returns {object} the reply
 */
function simulateWriteFileResponse(files) {
  return {
    text: "",
    toolCalls: Object.entries(files).map(([file_path, content], index) => ({
      id: `call-${index}`,
      type: "function",
      function: {
        name: "write_file",
        arguments: JSON.stringify({ file_path, content }),
      },
    })),
  };
}

/**
 * Installs a generated widget and, at cleanup, uninstalls it and clears its
 * prefs.
 *
 * @param {object} widget
 * @param {string} widget.name - the widget's name
 * @param {string} [widget.prompt=widget.name] - the widget's prompt
 * @returns {Promise<string>} the widget's id
 */
async function installGeneratedWidget({ name, prompt = name }) {
  let { ExtensionTestCommon } = ChromeUtils.importESModule(
    "resource://testing-common/ExtensionTestCommon.sys.mjs"
  );
  let { GeneratedWidgetsProvider, widgetsDirectory } =
    ChromeUtils.importESModule(
      "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
    );
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  let scratch = PathUtils.join(widgetsDirectory(), "scratch");
  await IOUtils.makeDirectory(scratch);
  let path = await IOUtils.createUniqueFile(scratch, "widget.zip");
  let file = ExtensionTestCommon.generateZipFile(
    {
      "widget.html": `<!doctype html><title>${name}</title>`,
      "widget.json": JSON.stringify({ name, prompt }),
    },
    "generated-widget.zip"
  );
  await IOUtils.move(file.path, path);
  let { id } = await GeneratedWidgetsProvider.install(path);
  registerCleanupFunction(async () => {
    if (!(await GeneratedWidgetsProvider.getAddonByID(id))) {
      return;
    }
    let prefsCleanedup = WidgetManager.once("cleanupPrefsDone");
    await GeneratedWidgetsProvider.uninstall(id);
    await prefsCleanedup;
  });
  await TestUtils.waitForCondition(
    () => WidgetManager.getWidgetByID(id),
    "Widget registered"
  );
  return id;
}

/**
 * Uninstalls all generated widgets, waits for their removal, and clears the
 * Custom Widgets sidebar's expanded groups pref.
 */
async function uninstallGeneratedWidgets() {
  let { GeneratedWidgetsProvider } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/GeneratedWidgetsProvider.sys.mjs"
  );
  let { WidgetManager } = ChromeUtils.importESModule(
    "moz-src:///toolkit/components/widgets/WidgetManager.sys.mjs"
  );
  for (let addon of await GeneratedWidgetsProvider.getAddonsByTypes([
    "generatedwidget",
  ])) {
    await GeneratedWidgetsProvider.uninstall(addon.id);
  }
  await TestUtils.waitForCondition(
    () => !WidgetManager.getWidgets().filter(widget => widget.generated).length,
    "Generated widgets removed"
  );
  Services.prefs.clearUserPref("browser.widgets.studio.expandedGroups");
}

/**
 * Opens a widget card's menu.
 *
 * @param {MozWidget} card - the widget card
 * @returns {Promise<Element>} the menu
 */
async function openCardMenu(card) {
  let menu = card.querySelector(':scope > panel-list[slot="menu"]');
  await card.updateComplete;
  let shown = BrowserTestUtils.waitForEvent(menu, "shown");
  card.shadowRoot.querySelector("#menu-button").focus();
  EventUtils.synthesizeKey("KEY_Enter", {}, window);
  await shown;
  return menu;
}

/**
 * Returns the card of a widget in the widgets sidebar.
 *
 * @param {Element} panel - the sidebar-widget-studio
 * @param {string} id - the widget's id
 * @returns {?MozWidget} the card
 */
function cardFor(panel, id) {
  return panel.querySelector(`moz-widget[widget-id="${id}"]`);
}

/**
 * Returns a group's card in the widgets sidebar.
 *
 * @param {Element} panel - the sidebar-widget-studio
 * @param {string} group - "homepage" or "sidebar"
 * @returns {?Element} the group's moz-card, or null when it isn't rendered
 */
function groupFor(panel, group) {
  return panel.shadowRoot.querySelector(`moz-card[data-group="${group}"]`);
}

/**
 * Returns the slot a group renders for a widget.
 *
 * @param {Element} panel - the sidebar-widget-studio
 * @param {string} id - the widget's id
 * @param {string} group - "homepage" or "sidebar"
 * @returns {?Element} the slot, or null when the widget isn't in that group
 */
function widgetSlotInGroup(panel, id, group) {
  return groupFor(panel, group)?.querySelector(`slot[name="widget-${id}"]`);
}

/**
 * Whether focus is on a group's heading.
 *
 * @param {Element} panel - the sidebar-widget-studio
 * @param {string} group - "homepage" or "sidebar"
 * @returns {boolean}
 */
function groupHeadingFocused(panel, group) {
  let card = groupFor(panel, group);
  return (
    !!card &&
    panel.ownerDocument.activeElement == panel &&
    card.shadowRoot.activeElement == card.summaryEl
  );
}

/**
 * Folds or unfolds a group without clicking, so focus doesn't move.
 *
 * @param {Element} panel - the sidebar-widget-studio
 * @param {string} group - "homepage" or "sidebar"
 * @param {boolean} expanded - whether the group should be open
 */
async function setGroupExpanded(panel, group, expanded) {
  let card = groupFor(panel, group);
  await card.updateComplete;
  card.expanded = expanded;
  await card.updateComplete;
  await TestUtils.waitForCondition(
    () =>
      Services.prefs
        .getStringPref("browser.widgets.studio.expandedGroups", "sidebar")
        .split(",")
        .includes(group) == expanded,
    "Custom Widgets sidebar saves the group's expansion state"
  );
}
