/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";
import {
  CLOSED_DELIVERY_AVAILABLE_PREF,
  DEFAULT_PERMISSION_PREF,
  WHEN_OPEN_PREF,
  getNotificationSites,
  isClosedDeliveryAvailable,
  isWhenOpenOffered,
  isNotificationChange,
  removeNotificationSite,
  setNotificationState,
} from "chrome://browser/content/preferences/config/notification-permissions.mjs";

/** @import { NotificationSite, NotificationState } from "chrome://browser/content/preferences/config/notification-permissions.mjs" */

const FILTER_ID = "notificationsFilter";
const LIST_ID = "notification-sites-list";
const BLOCK_NEW_REQUESTS_ID = "blockNewNotificationRequests";
const PERM_DEFAULT_BLOCK = 2;
const CLOSED_DELIVERY_ID = "closedBrowserNotifications";
const CLOSED_DELIVERY_ENABLED_PREF =
  "app.backgroundNotifications.helper.enabled";

const lazy = {};

ChromeUtils.defineLazyGetter(lazy, "siteCategory", function () {
  return Cc["@mozilla.org/site-category;1"].getService(Ci.nsISiteCategory);
});

/**
 * @param {string} siteOrigin
 * @returns {string} The site's category, such as "social". Telemetry sends this
 *   instead of the site's address.
 */
function siteCategoryFor(siteOrigin) {
  let principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(siteOrigin);
  return lazy.siteCategory.getCategory(principal);
}

/**
 * Case- and diacritic-insensitive, so searching "uber" matches "über.example".
 *
 * @param {string} value
 * @returns {string}
 */
function normalize(value) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

/**
 * @param {boolean} withState Whether to label the state column. The empty and
 *   no-results states have no rows to put under it.
 * @returns {object} The list's header row.
 */
function listHeader(withState) {
  return {
    key: "list-header",
    control: "moz-box-item",
    slot: "header",
    l10nId: withState
      ? "notifications-list-header"
      : "notifications-list-header-empty",
    controlAttrs: {
      class: "box-header-bold",
    },
    options: withState
      ? [
          {
            key: "list-header-state",
            control: "span",
            slot: "actions",
            l10nId: "notifications-list-header-state",
          },
        ]
      : [],
  };
}

/**
 * @param {string} id
 * @param {string} l10nId
 * @returns {object} A row standing in for the list, under its header.
 */
function messageRow(id, l10nId) {
  return { id, key: id, control: "moz-box-item", l10nId };
}

Preferences.addAll([
  { id: CLOSED_DELIVERY_AVAILABLE_PREF, type: "bool" },
  { id: CLOSED_DELIVERY_ENABLED_PREF, type: "bool" },
  { id: DEFAULT_PERMISSION_PREF, type: "int" },
]);

Preferences.addSetting({
  id: BLOCK_NEW_REQUESTS_ID,
  pref: DEFAULT_PERMISSION_PREF,
  get: prefVal => prefVal == PERM_DEFAULT_BLOCK,
  set: checked =>
    checked ? PERM_DEFAULT_BLOCK : Services.perms.UNKNOWN_ACTION,
  controllingExtensionInfo: {
    storeId: "webNotificationsDisabled",
    l10nId: "extension-controlling-web-notifications-noicon",
  },
  getControlConfig(config, deps, setting) {
    return {
      ...config,
      options: config.options.map(option => {
        if (option.key == "block-new-requests-locked") {
          return { ...option, hidden: !setting.locked };
        }
        if (option.key == "block-new-requests-desc") {
          return { ...option, hidden: setting.locked };
        }
        return option;
      }),
    };
  },
});

Preferences.addSetting({
  id: "closedDeliveryAvailable",
  pref: CLOSED_DELIVERY_AVAILABLE_PREF,
});

Preferences.addSetting({
  id: CLOSED_DELIVERY_ID,
  pref: CLOSED_DELIVERY_ENABLED_PREF,
  deps: ["closedDeliveryAvailable"],
  visible: isClosedDeliveryAvailable,
});

/**
 * Changes commit without a confirmation, so each is announced for screen
 * reader users, who would otherwise get no feedback.
 *
 * @param {string} l10nId
 * @param {string} site The displayed host.
 */
async function announce(l10nId, site) {
  let message = await document.l10n.formatValue(l10nId, { site });
  document.ariaNotify(message);
}

/**
 * The allowed state reads "Always" only where sites can notify while Firefox
 * is closed, and "Allow" elsewhere.
 *
 * @param {NotificationState} state
 * @returns {string}
 */
function optionL10nId(state) {
  if (state === "never") {
    return "notifications-option-never";
  }
  if (state === "when_open") {
    return "notifications-option-when-open";
  }
  if (isClosedDeliveryAvailable()) {
    return "notifications-option-always";
  }
  return "notifications-option-allow";
}

/**
 * @param {NotificationState} state
 * @returns {string}
 */
function announcementL10nId(state) {
  if (state === "never") {
    return "notifications-announce-never";
  }
  if (state === "when_open") {
    return "notifications-announce-when-open";
  }
  if (isClosedDeliveryAvailable()) {
    return "notifications-announce-always";
  }
  return "notifications-announce-allow";
}

/**
 * @param {NotificationSite} site
 * @returns {object[]} The dropdown and Remove button for a row.
 */
function rowActions(site) {
  let states = ["always", "never"];
  if (isWhenOpenOffered()) {
    states = ["always", "when_open", "never"];
  }
  let options = [];
  for (let state of states) {
    options.push({
      key: `${site.origin}-state-${state}`,
      control: "moz-option",
      value: state,
      l10nId: optionL10nId(state),
    });
  }
  let l10nArgs = { site: site.displayHost };
  return [
    {
      key: `${site.origin}-state`,
      control: "moz-select",
      value: site.state,
      l10nId: "notifications-site-select",
      l10nArgs,
      controlAttrs: {
        slot: "actions",
        size: "small",
        "data-origin": site.origin,
        "data-site": site.displayHost,
        "?disabled": site.locked,
      },
      options,
    },
    {
      key: `${site.origin}-remove`,
      control: "moz-button",
      iconSrc: "chrome://global/skin/icons/delete.svg",
      l10nId: "notifications-site-remove-button",
      l10nArgs,
      controlAttrs: {
        slot: "actions",
        action: "remove",
        value: site.origin,
        "data-site": site.displayHost,
        "?disabled": site.locked,
      },
    },
  ];
}

Preferences.addSetting({
  id: FILTER_ID,
  get(val) {
    return val || "";
  },
});

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = LIST_ID;

    sites = [];
    query = "";

    beforeRefresh() {
      this.sites = getNotificationSites();
    }

    // Every branch returns options rather than items, because setting-control
    // merges each config into the last one and renders items in preference to
    // options, so a config that once had items can never show options again.
    async getControlConfig() {
      if (!this.sites.length) {
        return {
          options: [
            listHeader(false),
            messageRow("notifications-empty", "notifications-empty-message"),
          ],
        };
      }

      let query = normalize(this.query);
      let matches = query
        ? this.sites.filter(site => normalize(site.displayHost).includes(query))
        : this.sites;

      if (!matches.length) {
        return {
          options: [
            listHeader(false),
            messageRow(
              "notifications-no-results",
              "notifications-no-results-message"
            ),
          ],
        };
      }

      // The medium-icon layout draws favicons at 24px, larger than the 16px
      // page-icon defaults to.
      let iconSize = Math.ceil(24 * window.devicePixelRatio);

      return {
        options: [
          listHeader(true),
          ...matches.map(site => ({
            key: site.origin,
            control: "moz-box-item",
            l10nId: site.locked ? "notifications-site-locked" : undefined,
            l10nArgs: { site: site.displayHost },
            iconSrc: `page-icon:${site.origin}/#size=${iconSize}`,
            controlAttrs: {
              label: site.displayHost,
              value: site.origin,
              layout: "medium-icon",
            },
            options: rowActions(site),
          })),
        ],
      };
    }

    onUserClick(event) {
      let button = event.target;
      if (button.getAttribute("action") !== "remove" || button.disabled) {
        return;
      }
      // The row is about to be re-rendered away, so move focus to a row that
      // stays. Rows are keyed by origin, so their elements survive the render.
      let row = button.closest("moz-box-item");
      let nextButton = row.nextElementSibling?.querySelector(
        "moz-button[action='remove']"
      );
      let previousButton = row.previousElementSibling?.querySelector(
        "moz-button[action='remove']"
      );
      if (nextButton) {
        nextButton.focus();
      } else if (previousButton) {
        previousButton.focus();
      } else {
        document.getElementById(FILTER_ID).focus();
      }

      let siteOrigin = button.getAttribute("value");
      let site = this.sites.find(entry => entry.origin == siteOrigin);
      removeNotificationSite(siteOrigin);
      announce("notifications-announce-removed", button.dataset.site);
      if (!site) {
        return;
      }

      let category = siteCategoryFor(siteOrigin);
      Glean.webNotificationPermission.centerPermissionChanged.record({
        previous_state: site.state,
        new_state: "removed",
        site_category: category,
      });
      Glean.webNotificationPermission.permissionRevokedPreferences.record({
        site_category: category,
      });
    }

    setup() {
      Services.obs.addObserver(this.#onPermissionChanged, "perm-changed");
      // Nimbus can turn closed delivery off mid-session, which changes the
      // options every row offers.
      Services.prefs.addObserver(
        CLOSED_DELIVERY_AVAILABLE_PREF,
        this.emitChange
      );
      Services.prefs.addObserver(WHEN_OPEN_PREF, this.emitChange);
      document.addEventListener("MozInputSearch:search", this.#onSearch);
      document.addEventListener("change", this.#onStateChange);

      return () => {
        Services.obs.removeObserver(this.#onPermissionChanged, "perm-changed");
        Services.prefs.removeObserver(
          CLOSED_DELIVERY_AVAILABLE_PREF,
          this.emitChange
        );
        Services.prefs.removeObserver(WHEN_OPEN_PREF, this.emitChange);
        document.removeEventListener("MozInputSearch:search", this.#onSearch);
        document.removeEventListener("change", this.#onStateChange);
      };
    }

    #onPermissionChanged = subject => {
      if (isNotificationChange(subject)) {
        this.emitChange();
      }
    };

    // The event is composed, so it reaches the document from the input.
    #onSearch = event => {
      if (event.target.id !== FILTER_ID) {
        return;
      }
      this.query = event.detail.query;
      this.emitChange();
    };

    // Handled here rather than in onUserChange, which receives only the value
    // and not the row it came from.
    #onStateChange = event => {
      let select = event.target;
      if (select.localName !== "moz-select") {
        return;
      }
      if (!select.closest(`#${LIST_ID}`)) {
        return;
      }
      if (select.disabled) {
        return;
      }
      let siteOrigin = select.dataset.origin;
      let state = select.value;
      let site = this.sites.find(entry => entry.origin == siteOrigin);
      setNotificationState(siteOrigin, state);
      announce(announcementL10nId(state), select.dataset.site);
      if (!site) {
        return;
      }

      Glean.webNotificationPermission.centerPermissionChanged.record({
        previous_state: site.state,
        new_state: state,
        site_category: siteCategoryFor(siteOrigin),
      });
    };
  }
);

SettingGroupManager.registerGroups({
  websiteNotifications: {
    l10nId: "notifications-website-card-header",
    headingLevel: 2,
    items: [
      {
        id: FILTER_ID,
        control: "moz-input-search",
        l10nId: "notifications-filter",
        controlAttrs: {
          "aria-controls": LIST_ID,
          "data-l10n-attrs": "placeholder",
        },
      },
      {
        id: LIST_ID,
        control: "moz-box-group",
        controlAttrs: {
          type: "list",
        },
      },
      {
        id: CLOSED_DELIVERY_ID,
        l10nId: "permissions-site-notification-closed-delivery-label",
        options: [
          {
            control: "span",
            slot: "description",
            l10nId: "permissions-site-notification-closed-delivery-desc",
          },
        ],
      },
      {
        id: BLOCK_NEW_REQUESTS_ID,
        l10nId: "permissions-site-notification-disable-label",
        options: [
          {
            key: "block-new-requests-desc",
            control: "span",
            slot: "description",
            l10nId: "permissions-site-notification-disable-desc",
          },
          {
            key: "block-new-requests-locked",
            control: "span",
            slot: "description",
            l10nId: "notifications-block-new-requests-locked",
          },
        ],
      },
    ],
  },
});
