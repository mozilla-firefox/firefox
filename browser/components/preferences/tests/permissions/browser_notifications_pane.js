/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const SECTION_PREF = "browser.preferences.notifications-section.enabled";
const CLOSED_DELIVERY_PREF = "app.backgroundNotifications.helper.available";
const WHEN_OPEN_PREF =
  "browser.preferences.notifications-section.when-open.enabled";
const { DEFAULT_PERMISSION_PREF } = ChromeUtils.importESModule(
  "moz-src:///browser/components/preferences/NotificationPermissions.sys.mjs"
);
const NOTIFICATION_PERMISSION = "desktop-notification";
const CLOSED_DELIVERY_PERMISSION = "desktop-notification-closed";

// The www. prefix is stripped for display, so these sort alpha, beta, gamma.
const SITES = [
  ["https://beta.example.com", Services.perms.ALLOW_ACTION],
  ["https://www.alpha.example.com", Services.perms.DENY_ACTION],
  ["https://gamma.example.org", Services.perms.ALLOW_ACTION],
];
const ORIGINS = SITES.map(([origin]) => origin);
const SORTED_HOSTS = [
  "alpha.example.com",
  "beta.example.com",
  "gamma.example.org",
];

function addPermission(origin, capability) {
  PermissionTestUtils.add(origin, "desktop-notification", capability);
}

function removePermission(origin) {
  PermissionTestUtils.remove(origin, "desktop-notification");
}

function getRows(control) {
  return [...control.querySelectorAll("moz-box-item:not([slot='header'])")];
}

function getTestRows(control) {
  return getRows(control).filter(row =>
    ORIGINS.includes(row.getAttribute("value"))
  );
}

function getRow(control, origin) {
  return getRows(control).find(row => row.getAttribute("value") == origin);
}

function getSelect(control, origin) {
  return getRow(control, origin).querySelector("moz-select");
}

function getRemoveButton(control, origin) {
  return getRow(control, origin).querySelector("moz-button[action='remove']");
}

// Stores "When Firefox is open" for a site.
function storeWhenOpen(origin) {
  PermissionTestUtils.add(
    origin,
    CLOSED_DELIVERY_PERMISSION,
    Services.perms.DENY_ACTION
  );
}

function restoreSites() {
  for (let [origin, capability] of SITES) {
    addPermission(origin, capability);
  }
}

function getStates(rows) {
  return rows.map(row => row.querySelector("moz-select").value);
}

function getOptionL10nIds(row) {
  let ids = [];
  for (let option of row.querySelectorAll("moz-option")) {
    ids.push(option.getAttribute("data-l10n-id"));
  }
  return ids;
}

function stored(origin, type) {
  return PermissionTestUtils.testExactPermission(origin, type);
}

async function waitForRowState(control, origin, state) {
  let select = getSelect(control, origin);
  await TestUtils.waitForCondition(() => select.value == state);
}

// Drives the native select inside moz-select, as a user's pick would, and
// waits for the list to re-render with the new state.
async function chooseState(control, origin, state) {
  let select = getSelect(control, origin);
  await select.updateComplete;
  let rendered = waitForSettingControlChange(control);
  select.inputEl.value = state;
  select.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  select.inputEl.dispatchEvent(new Event("change", { bubbles: true }));
  await rendered;
}

async function openNotificationsPane() {
  let tab = await openPrefsTab("notifications");
  let win = tab.linkedBrowser.contentWindow;
  let control = await settingControlRenders("notification-sites-list", win);
  await control.controlEl.updateComplete;
  return { tab, win, control };
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({ set: [[SECTION_PREF, true]] });

  for (let [origin, capability] of SITES) {
    addPermission(origin, capability);
  }
  registerCleanupFunction(() => {
    for (let origin of ORIGINS) {
      removePermission(origin);
    }
  });
});

add_task(async function test_hidden_without_pref() {
  await SpecialPowers.pushPrefEnv({ set: [[SECTION_PREF, false]] });
  let tab = await openPrefsTab("permissionsData");
  let win = tab.linkedBrowser.contentWindow;

  let entry = await settingControlRenders("notificationSettingsEntry", win);
  ok(entry.hidden, "Entry row is hidden while the section pref is off");
  ok(
    entry.closest("setting-group").hasAttribute("data-hidden-by-setting-group"),
    "Its card is hidden too, so the shipped page is unchanged"
  );
  ok(
    !getSettingControl("notificationSettingsButton", win).hidden,
    "The legacy row is shown"
  );

  BrowserTestUtils.removeTab(tab);

  info("The sub-page is not reachable by URL either");
  tab = await openPrefsTab("notifications");
  win = tab.linkedBrowser.contentWindow;
  ok(
    !win.document.querySelector('[data-category="paneNotifications"]'),
    "No Notifications pane was registered"
  );
  isnot(
    win.history.state?.category,
    "notifications",
    "Deep linking falls back to the default pane"
  );

  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_entry_card_and_deep_link() {
  addPermission("https://prompt.example.com", Services.perms.PROMPT_ACTION);
  let tab = await openPrefsTab("permissionsData");
  let win = tab.linkedBrowser.contentWindow;

  let entry = await settingControlRenders("notificationSettingsEntry", win);
  await entry.controlEl.updateComplete;

  ok(!entry.hidden, "Entry row is shown while the section pref is on");
  is(
    entry.controlEl.label,
    "Manage notification settings",
    "The entry row is labelled for managing existing settings"
  );
  is(
    entry.controlEl.description,
    "3 websites",
    "Subtitle counts only origins with an allowed or blocked decision"
  );
  ok(
    getSettingControl("notificationSettingsButton", win).hidden,
    "The entry row replaces the legacy row"
  );

  let paneShown = waitForPaneChange("notifications", win);
  synthesizeClick(entry.controlEl);
  await paneShown;

  BrowserTestUtils.removeTab(tab);

  info("about:preferences#notifications reaches the sub-page directly");
  let { tab: deepLinkTab } = await openNotificationsPane();
  BrowserTestUtils.removeTab(deepLinkTab);
  removePermission("https://prompt.example.com");
});

add_task(async function test_site_list() {
  let { tab, win, control } = await openNotificationsPane();

  Assert.deepEqual(
    getTestRows(control).map(row => row.label),
    SORTED_HOSTS,
    "Every origin with a stored decision is listed, sorted by display host"
  );
  Assert.deepEqual(
    getStates(getTestRows(control)),
    ["never", "always", "always"],
    "Blocked sites appear inline, each row's dropdown showing its stored state"
  );
  Assert.deepEqual(
    getOptionL10nIds(getTestRows(control)[0]),
    ["notifications-option-allow", "notifications-option-never"],
    "Where sites cannot notify while Firefox is closed, the dropdown offers Allow and Never"
  );
  let header = control.querySelector("moz-box-item[slot='header']");
  is(
    header.getAttribute("data-l10n-id"),
    "notifications-list-header",
    "The website column is headed in the singular while there are rows"
  );
  let stateHeading = header.querySelector(
    "[data-l10n-id='notifications-list-header-state']"
  );
  ok(
    stateHeading,
    "The header row labels the state column while there are rows to state"
  );
  // The state heading is slotted, so it misses the class that weights the
  // item's own label and has to be weighted separately.
  is(
    win.getComputedStyle(stateHeading).fontWeight,
    win.getComputedStyle(header.shadowRoot.querySelector(".label")).fontWeight,
    "Both column headings are weighted the same"
  );

  info("The list excludes the same permissions the dialog excludes");
  // Granted in a private window, so it never persists.
  let privatePrincipal = Services.scriptSecurityManager.createContentPrincipal(
    Services.io.newURI("https://private.example.com"),
    { privateBrowsingId: 1 }
  );
  PermissionTestUtils.add(
    privatePrincipal,
    "desktop-notification",
    Services.perms.ALLOW_ACTION
  );
  // Neither allowed nor blocked, so there is no decision to state.
  addPermission("https://prompt.example.com", Services.perms.PROMPT_ACTION);
  // A permission that does belong in the list, so the assertion below runs
  // against a refreshed list rather than one that has not caught up.
  addPermission("https://zeta.example.com", Services.perms.ALLOW_ACTION);
  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true },
    () =>
      getRows(control).some(
        row => row.getAttribute("value") == "https://zeta.example.com"
      )
  );

  Assert.deepEqual(
    getRows(control).map(row => row.label),
    [...SORTED_HOSTS, "zeta.example.com"],
    "Neither the private grant nor the prompt permission is listed"
  );

  PermissionTestUtils.remove(privatePrincipal, "desktop-notification");
  removePermission("https://prompt.example.com");
  removePermission("https://zeta.example.com");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_live_refresh() {
  let { tab, control } = await openNotificationsPane();
  let hasDelta = () =>
    getRows(control).some(
      row => row.getAttribute("value") == "https://delta.example.com"
    );

  info("A permission granted elsewhere appears without a reload");
  addPermission("https://delta.example.com", Services.perms.ALLOW_ACTION);
  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true },
    hasDelta
  );

  removePermission("https://delta.example.com");
  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true },
    () => !hasDelta()
  );
  ok(true, "Revoking it removes the row again");

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_search() {
  let { tab, win, control } = await openNotificationsPane();
  let filter = win.document.getElementById("notificationsFilter");

  async function search(query, predicate) {
    filter.focus();
    filter.inputEl.select();
    EventUtils.sendString(query, win);
    await BrowserTestUtils.waitForMutationCondition(
      control,
      { childList: true, subtree: true },
      predicate
    );
  }

  await search("beta", () => getTestRows(control).length == 1);
  Assert.deepEqual(
    getTestRows(control).map(row => row.label),
    ["beta.example.com"],
    "Typing filters the list to matching hosts"
  );

  await search("ëxample", () => getTestRows(control).length == 3);
  ok(true, "Matching ignores diacritics as well as case");

  await search("nothinghere", () =>
    control.querySelector("#notifications-no-results")
  );
  is(getTestRows(control).length, 0, "No rows are left when nothing matches");
  is(
    control
      .querySelector("moz-box-item[slot='header']")
      .getAttribute("data-l10n-id"),
    "notifications-list-header-empty",
    "The header over no results is the one used over an empty list"
  );
  let noResults = control.querySelector("#notifications-no-results");
  await win.document.l10n.translateElements([noResults]);
  await noResults.updateComplete;
  is(
    noResults.label,
    "No website notifications match your search.",
    "The no-results message describes a search without matching websites"
  );

  filter.clear();
  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true },
    () => getTestRows(control).length == 3
  );
  ok(true, "Clearing the search restores the full list");

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_empty_state() {
  for (let origin of ORIGINS) {
    removePermission(origin);
  }

  let { tab, win, control } = await openNotificationsPane();

  ok(
    control.querySelector("#notifications-empty"),
    "The card shows an empty state rather than a blank list"
  );
  let empty = control.querySelector("#notifications-empty");
  await win.document.l10n.translateElements([empty]);
  await empty.updateComplete;
  is(
    empty.label,
    "No website notifications added.",
    "The empty-list message describes having no stored website notifications"
  );
  is(
    control
      .querySelector("moz-box-item[slot='header']")
      ?.getAttribute("data-l10n-id"),
    "notifications-list-header-empty",
    "The header row stays over the empty state, headed in the plural"
  );
  ok(
    !control.querySelector("[data-l10n-id='notifications-list-header-state']"),
    "But the state column is not labelled, having nothing to state"
  );
  ok(
    win.document.getElementById("notificationsFilter"),
    "The search box is still shown over an empty list"
  );

  let paneShown = waitForPaneChange("permissionsData", win);
  win.location.hash = "permissionsData";
  await paneShown;

  let entry = await settingControlRenders("notificationSettingsEntry", win);
  await entry.controlEl.updateComplete;
  is(
    entry.controlEl.label,
    "Manage website notification settings",
    "The entry row keeps its empty-state label"
  );
  ok(
    !entry.controlEl.description,
    "The entry row drops its subtitle rather than showing a count of zero"
  );

  BrowserTestUtils.removeTab(tab);
  restoreSites();
});

add_task(async function test_change_state() {
  // With new requests blocked by default, Never matches the default, which
  // SitePermissions.setForPrincipal would store by removing the permission.
  await SpecialPowers.pushPrefEnv({
    set: [[DEFAULT_PERMISSION_PREF, Services.perms.DENY_ACTION]],
  });
  let origin = "https://beta.example.com";
  let { tab, win, control } = await openNotificationsPane();
  let select = getSelect(control, origin);

  Assert.deepEqual(
    win.document.l10n.getAttributes(select),
    { id: "notifications-site-select", args: { site: "beta.example.com" } },
    "The dropdown is named for its site"
  );

  select.focus();

  await chooseState(control, origin, "never");
  is(
    stored(origin, NOTIFICATION_PERMISSION),
    Services.perms.DENY_ACTION,
    "Never: blocked"
  );

  await chooseState(control, origin, "always");
  is(
    stored(origin, NOTIFICATION_PERMISSION),
    Services.perms.ALLOW_ACTION,
    "Allow: allowed"
  );
  is(
    win.document.activeElement,
    getSelect(control, origin),
    "Focus stays on the dropdown across changes"
  );

  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

add_task(
  { skip_if: () => !AppConstants.MOZ_PUSH_NOTIFICATION_HELPER },
  async function test_change_state_when_open() {
    await SpecialPowers.pushPrefEnv({
      set: [
        [CLOSED_DELIVERY_PREF, true],
        [WHEN_OPEN_PREF, true],
        [DEFAULT_PERMISSION_PREF, Services.perms.DENY_ACTION],
      ],
    });
    let origin = "https://beta.example.com";
    let { tab, control } = await openNotificationsPane();
    Services.fog.testResetFOG();

    Assert.deepEqual(
      getOptionL10nIds(getRow(control, origin)),
      [
        "notifications-option-always",
        "notifications-option-when-open",
        "notifications-option-never",
      ],
      "Where sites can notify while Firefox is closed, the dropdown offers all three states"
    );

    await chooseState(control, origin, "when_open");
    is(
      stored(origin, NOTIFICATION_PERMISSION),
      Services.perms.ALLOW_ACTION,
      "When open: allowed"
    );
    is(
      stored(origin, CLOSED_DELIVERY_PERMISSION),
      Services.perms.DENY_ACTION,
      "When open: closed delivery off"
    );

    // Only Always clears the closed-delivery permission; Never keeps it.
    await chooseState(control, origin, "never");
    is(
      stored(origin, CLOSED_DELIVERY_PERMISSION),
      Services.perms.DENY_ACTION,
      "Never: closed delivery still off"
    );

    await chooseState(control, origin, "always");
    is(
      stored(origin, CLOSED_DELIVERY_PERMISSION),
      Services.perms.UNKNOWN_ACTION,
      "Always: closed delivery cleared"
    );

    let events =
      Glean.webNotificationPermission.centerPermissionChanged.testGetValue();
    is(events[0].extra.new_state, "when_open", "Switching to When open");
    is(events[1].extra.previous_state, "when_open", "Switching away from it");

    BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
);

add_task(async function test_when_open_kept_while_not_offered() {
  let origin = "https://gamma.example.org";
  storeWhenOpen(origin);

  for (let closedDelivery of [false, true]) {
    info(`Closed delivery available: ${closedDelivery}`);
    let allowL10nId = "notifications-option-allow";
    if (closedDelivery && AppConstants.MOZ_PUSH_NOTIFICATION_HELPER) {
      allowL10nId = "notifications-option-always";
    }
    await SpecialPowers.pushPrefEnv({
      set: [[CLOSED_DELIVERY_PREF, closedDelivery]],
    });
    let { tab, control } = await openNotificationsPane();

    Assert.deepEqual(
      getOptionL10nIds(getRow(control, origin)),
      [allowL10nId, "notifications-option-never"],
      "When open is not offered"
    );
    is(
      getSelect(control, origin).value,
      "always",
      "A When open site reads as allowed"
    );

    await chooseState(control, origin, "never");
    await chooseState(control, origin, "always");
    is(
      stored(origin, CLOSED_DELIVERY_PERMISSION),
      Services.perms.DENY_ACTION,
      "Changes keep When open for later"
    );

    BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }

  PermissionTestUtils.remove(origin, CLOSED_DELIVERY_PERMISSION);
});

add_task(async function test_telemetry_change_state() {
  let categories = JSON.stringify({ "example.com": "social" });
  await SpecialPowers.pushPrefEnv({
    set: [["toolkit.telemetry.site_categories", categories]],
  });
  let origin = "https://beta.example.com";
  let { tab, control } = await openNotificationsPane();
  Services.fog.testResetFOG();

  await chooseState(control, origin, "never");

  let events =
    Glean.webNotificationPermission.centerPermissionChanged.testGetValue();
  is(events.length, 1, "One change is recorded");
  is(events[0].extra.previous_state, "always", "Old state");
  is(events[0].extra.new_state, "never", "New state");
  is(events[0].extra.site_category, "social", "Site category");

  let revoked =
    Glean.webNotificationPermission.permissionRevokedPreferences.testGetValue();
  ok(!revoked, "A change is not a revocation");

  BrowserTestUtils.removeTab(tab);
  restoreSites();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_telemetry_remove() {
  let categories = JSON.stringify({ "example.com": "social" });
  await SpecialPowers.pushPrefEnv({
    set: [["toolkit.telemetry.site_categories", categories]],
  });
  let origin = "https://beta.example.com";
  let { tab, control } = await openNotificationsPane();
  Services.fog.testResetFOG();

  getRemoveButton(control, origin).click();
  await TestUtils.waitForCondition(() => !getRow(control, origin));

  let events =
    Glean.webNotificationPermission.centerPermissionChanged.testGetValue();
  is(events.length, 1, "One change is recorded");
  is(events[0].extra.previous_state, "always", "Old state");
  is(events[0].extra.new_state, "removed", "New state");
  is(events[0].extra.site_category, "social", "Site category");

  let revoked =
    Glean.webNotificationPermission.permissionRevokedPreferences.testGetValue();
  is(revoked.length, 1, "One revocation is recorded");
  is(revoked[0].extra.site_category, "social", "Revoked site category");

  BrowserTestUtils.removeTab(tab);
  restoreSites();
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_change_after_removal() {
  let origin = "https://beta.example.com";
  let { tab, win, control } = await openNotificationsPane();
  let select = getSelect(control, origin);
  Services.fog.testResetFOG();

  removePermission(origin);
  select.value = "never";
  select.dispatchEvent(new win.Event("change", { bubbles: true }));

  is(
    stored(origin, NOTIFICATION_PERMISSION),
    Services.perms.DENY_ACTION,
    "The change is still saved"
  );
  let events =
    Glean.webNotificationPermission.centerPermissionChanged.testGetValue();
  ok(!events, "Nothing is recorded without a previous state");

  BrowserTestUtils.removeTab(tab);
  restoreSites();
});

add_task(async function test_remove() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [CLOSED_DELIVERY_PREF, true],
      [WHEN_OPEN_PREF, true],
    ],
  });
  let origin = "https://beta.example.com";
  let next = "https://gamma.example.org";
  let { tab, win, control } = await openNotificationsPane();

  storeWhenOpen(origin);
  if (AppConstants.MOZ_PUSH_NOTIFICATION_HELPER) {
    await waitForRowState(control, origin, "when_open");
    ok(true, "When open set outside the page shows without a reload");
  }

  let button = getRemoveButton(control, origin);
  Assert.deepEqual(
    win.document.l10n.getAttributes(button),
    {
      id: "notifications-site-remove-button",
      args: { site: "beta.example.com" },
    },
    "Remove is named for its site"
  );

  await SimpleTest.promiseFocus(tab.linkedBrowser);
  button.focus();
  EventUtils.synthesizeKey("KEY_Enter", {}, win);
  await TestUtils.waitForCondition(
    () => !getRow(control, origin),
    "The removed site leaves the list"
  );
  is(
    stored(origin, CLOSED_DELIVERY_PERMISSION),
    Services.perms.UNKNOWN_ACTION,
    "Remove clears When open too"
  );
  is(
    win.document.activeElement,
    getRemoveButton(control, next),
    "Focus moves to the next row's Remove"
  );

  info("Leave one row by removing the other from elsewhere, then remove it");
  removePermission("https://www.alpha.example.com");
  await TestUtils.waitForCondition(() => getRows(control).length == 1);
  getRemoveButton(control, next).click();
  await TestUtils.waitForCondition(() =>
    control.querySelector("#notifications-empty")
  );
  is(
    win.document.activeElement,
    win.document.getElementById("notificationsFilter"),
    "With no rows left, focus moves to the search box"
  );

  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
  restoreSites();
});

add_task(
  { skip_if: () => AppConstants.platform != "win" },
  async function test_closed_delivery_cleanup() {
    let origin = "https://www.alpha.example.com";
    let principal =
      Services.scriptSecurityManager.createContentPrincipalFromOrigin(origin);
    storeWhenOpen(origin);

    info(
      "An edit in the permissions dialog removes and re-adds the permission"
    );
    SitePermissions.removeFromPrincipal(principal, NOTIFICATION_PERMISSION);
    SitePermissions.setForPrincipal(
      principal,
      NOTIFICATION_PERMISSION,
      SitePermissions.ALLOW
    );
    await TestUtils.waitForTick();
    is(
      stored(origin, CLOSED_DELIVERY_PERMISSION),
      Services.perms.DENY_ACTION,
      "An edit made elsewhere keeps When open"
    );

    SitePermissions.removeFromPrincipal(principal, NOTIFICATION_PERMISSION);
    await TestUtils.waitForCondition(
      () =>
        stored(origin, CLOSED_DELIVERY_PERMISSION) ==
        Services.perms.UNKNOWN_ACTION,
      "A removal made elsewhere clears When open"
    );

    restoreSites();
  }
);

// Last, because the permission manager refuses to remove EXPIRE_POLICY
// permissions, so this task has to clear the whole store to clean up.
add_task(async function test_policy_duplicate_excluded() {
  for (let origin of [
    "https://policy.example.com",
    "https://policy.example.com.",
  ]) {
    PermissionTestUtils.add(
      origin,
      "desktop-notification",
      Services.perms.ALLOW_ACTION,
      Services.perms.EXPIRE_POLICY,
      0
    );
  }

  let { tab, control } = await openNotificationsPane();

  Assert.deepEqual(
    getRows(control).map(row => row.label),
    [...SORTED_HOSTS, "policy.example.com"],
    "A policy permission repeated for the trailing dot host is listed once"
  );

  BrowserTestUtils.removeTab(tab);
  Services.perms.removeAll();
});

add_task(async function test_block_new_requests_checkbox() {
  registerCleanupFunction(() =>
    Services.prefs.clearUserPref(DEFAULT_PERMISSION_PREF)
  );
  let { tab, win } = await openNotificationsPane();
  try {
    let checkbox = await settingControlRenders(
      "blockNewNotificationRequests",
      win
    );
    let input = () => checkbox.controlEl;

    ok(!input().checked, "Unchecked while new requests are not blocked");
    ok(!input().disabled, "Enabled when the pref is not locked");

    input().click();
    is(
      Services.prefs.getIntPref(DEFAULT_PERMISSION_PREF),
      Services.perms.DENY_ACTION,
      "Checking blocks new requests"
    );

    input().click();
    is(
      Services.prefs.getIntPref(DEFAULT_PERMISSION_PREF),
      Services.perms.UNKNOWN_ACTION,
      "Unchecking stops blocking new requests"
    );

    Services.prefs.setIntPref(
      DEFAULT_PERMISSION_PREF,
      Services.perms.DENY_ACTION
    );
    await BrowserTestUtils.waitForMutationCondition(
      checkbox,
      { attributes: true, childList: true, subtree: true },
      () => input().checked
    );
    Services.prefs.clearUserPref(DEFAULT_PERMISSION_PREF);
    await BrowserTestUtils.waitForMutationCondition(
      checkbox,
      { attributes: true, childList: true, subtree: true },
      () => !input().checked
    );
    ok(true, "Checkbox follows the pref");
  } finally {
    Services.prefs.clearUserPref(DEFAULT_PERMISSION_PREF);
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_block_new_requests_unchecks_over_policy_default() {
  Services.prefs
    .getDefaultBranch("")
    .setIntPref(DEFAULT_PERMISSION_PREF, Services.perms.DENY_ACTION);
  registerCleanupFunction(() => {
    Services.prefs.clearUserPref(DEFAULT_PERMISSION_PREF);
    Services.prefs
      .getDefaultBranch("")
      .setIntPref(DEFAULT_PERMISSION_PREF, Services.perms.UNKNOWN_ACTION);
  });
  let { tab, win } = await openNotificationsPane();
  try {
    let checkbox = await settingControlRenders(
      "blockNewNotificationRequests",
      win
    );
    ok(checkbox.controlEl.checked, "Checked by the policy default");

    checkbox.controlEl.click();
    is(
      Services.prefs.getIntPref(DEFAULT_PERMISSION_PREF),
      Services.perms.UNKNOWN_ACTION,
      "Unchecking overrides the policy default"
    );
    await BrowserTestUtils.waitForMutationCondition(
      checkbox,
      { attributes: true, childList: true, subtree: true },
      () => !checkbox.controlEl.checked
    );
  } finally {
    Services.prefs.clearUserPref(DEFAULT_PERMISSION_PREF);
    Services.prefs
      .getDefaultBranch("")
      .setIntPref(DEFAULT_PERMISSION_PREF, Services.perms.UNKNOWN_ACTION);
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_block_new_requests_extension_controlled() {
  let { tab, win } = await openNotificationsPane();
  let extension;
  try {
    let checkbox = await settingControlRenders(
      "blockNewNotificationRequests",
      win
    );
    ok(!checkbox.controlEl.disabled, "Enabled before an extension controls it");

    extension = ExtensionTestUtils.loadExtension({
      manifest: {
        name: "TestExtension",
        browser_specific_settings: { gecko: { id: "notifications@test" } },
        permissions: ["browserSettings"],
      },
      useAddonManager: "permanent",
      background() {
        // eslint-disable-next-line no-undef
        browser.browserSettings.webNotificationsDisabled.set({ value: true });
        // eslint-disable-next-line no-undef
        browser.test.sendMessage("ready");
      },
    });
    await extension.startup();
    await extension.awaitMessage("ready");

    await BrowserTestUtils.waitForMutationCondition(
      checkbox,
      { attributes: true, childList: true, subtree: true },
      () => checkbox.controlEl.disabled,
      "Checkbox is disabled while an extension controls the pref"
    );
    await BrowserTestUtils.waitForMutationCondition(
      checkbox.extensionMessage.shadowRoot,
      { childList: true, subtree: true },
      () => checkbox.extensionMessage.controlledMessageBar,
      "The extension message is shown"
    );
    let bar = checkbox.extensionMessage.controlledMessageBar;
    is(
      bar.messageL10nId,
      "extension-controlling-web-notifications-noicon",
      "The message names the controlling extension"
    );
    is(bar.messageL10nArgs.name, "TestExtension", "The extension is named");
  } finally {
    await extension?.unload();
    Services.prefs.clearUserPref(DEFAULT_PERMISSION_PREF);
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_block_new_requests_locked() {
  registerCleanupFunction(() =>
    Services.prefs.unlockPref(DEFAULT_PERMISSION_PREF)
  );
  Services.prefs.lockPref(DEFAULT_PERMISSION_PREF);
  let { tab, win } = await openNotificationsPane();
  try {
    let checkbox = await settingControlRenders(
      "blockNewNotificationRequests",
      win
    );
    ok(
      checkbox.controlEl.disabled,
      "Checkbox is disabled while pref is locked"
    );
    Assert.strictEqual(
      checkbox.querySelector(
        "[data-l10n-id='notifications-block-new-requests-locked']"
      )?.hidden,
      false,
      "The explanation is shown"
    );
    ok(
      checkbox.querySelector(
        "[data-l10n-id='permissions-site-notification-disable-desc']"
      )?.hidden,
      "The usual helper text is hidden"
    );
  } finally {
    Services.prefs.unlockPref(DEFAULT_PERMISSION_PREF);
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_policy_locked_row() {
  let origin = "https://policy.example.com";
  PermissionTestUtils.add(
    origin,
    NOTIFICATION_PERMISSION,
    Services.perms.DENY_ACTION,
    Services.perms.EXPIRE_POLICY,
    0
  );
  addPermission("https://beta.example.com", Services.perms.ALLOW_ACTION);
  let { tab, win, control } = await openNotificationsPane();

  ok(getSelect(control, origin).disabled, "Policy row dropdown is disabled");
  ok(
    getRemoveButton(control, origin).disabled,
    "Policy row Remove is disabled"
  );
  is(
    win.document.l10n.getAttributes(getRow(control, origin)).id,
    "notifications-site-locked",
    "Policy row explains why"
  );
  let others = getRows(control).filter(
    row => row.getAttribute("value") != origin
  );
  ok(others.length, "There are other rows");
  ok(
    others.every(row => !row.querySelector("moz-select").disabled),
    "Other rows stay enabled"
  );

  Services.fog.testResetFOG();
  getSelect(control, origin).dispatchEvent(
    new win.Event("change", { bubbles: true })
  );
  getRemoveButton(control, origin).click();

  let events =
    Glean.webNotificationPermission.centerPermissionChanged.testGetValue();
  ok(!events, "A policy row records nothing");

  BrowserTestUtils.removeTab(tab);
  Services.perms.removeAll();
});
