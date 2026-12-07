/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  SyncedTabsController: "resource:///modules/SyncedTabsController.sys.mjs",
  SidebarTreeView:
    "moz-src:///browser/components/sidebar/SidebarTreeView.sys.mjs",
});

import {
  html,
  ifDefined,
  nothing,
  repeat,
  when,
} from "chrome://global/content/vendor/lit.all.mjs";
import {
  escapeHtmlEntities,
  navigateToLink,
} from "chrome://browser/content/firefoxview/helpers.mjs";

import { SidebarPage } from "./sidebar-page.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/sidebar/sidebar-tab-group.mjs";

class SyncedTabsInSidebar extends SidebarPage {
  controller = new lazy.SyncedTabsController(this, { showTabGroups: true });

  /**
   * Keys of the tab groups the user has expanded, as "clientId:groupId". A
   * collapsed group doesn't render its tab list.
   *
   * @type {Set<string>}
   */
  #expandedTabGroups = new Set();

  static queries = {
    cards: { all: ".sidebar-panel-scrollable-content > moz-card" },
    tabGroups: { all: "sidebar-tab-group" },
    lists: { all: "sidebar-tab-list" },
    searchTextbox: "moz-input-search",
  };

  constructor() {
    super();
    this.onSearchQuery = this.onSearchQuery.bind(this);
    this.onSecondaryAction = this.onSecondaryAction.bind(this);
    this.treeView = new lazy.SidebarTreeView(this, { multiSelect: false });
  }

  connectedCallback() {
    super.connectedCallback();
    this.controller.addSyncObservers();
    this.controller.updateStates().then(() =>
      Glean.syncedTabs.sidebarToggle.record({
        opened: true,
        synced_tabs_loaded: this.controller.isSyncedTabsLoaded,
        version: "new",
      })
    );
    this.addContextMenuListeners();
    this.addSidebarFocusedListeners();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.controller.removeSyncObservers();
    Glean.syncedTabs.sidebarToggle.record({
      opened: false,
      synced_tabs_loaded: this.controller.isSyncedTabsLoaded,
      version: "new",
    });
    this.removeContextMenuListeners();
    this.removeSidebarFocusedListeners();
  }

  #setContextMenuItemsVisibility(
    contextMenu,
    selectorsToShow = [],
    selectorsToHide = []
  ) {
    for (let selector of selectorsToShow) {
      contextMenu.querySelector(selector).hidden = false;
    }
    for (let selector of selectorsToHide) {
      contextMenu.querySelector(selector).hidden = true;
    }
    // Fix up separators, ensuring we only show them if there's visible items
    // before and after
    let visibleItemBefore = false,
      lastSeparator = null;
    for (let menuChild of contextMenu.children) {
      if (menuChild.localName == "menuseparator") {
        menuChild.hidden = true;
        // hide the separators intially, but mark for possible un-hiding if
        // a visible element follows
        if (visibleItemBefore) {
          lastSeparator = menuChild;
          visibleItemBefore = false;
        }
      } else if (!menuChild.hidden) {
        visibleItemBefore = true;
        if (lastSeparator) {
          lastSeparator.hidden = false;
        }
      }
    }
  }

  handleContextMenuEvent(e) {
    const contextMenu = this._contextMenu;
    const tabItemSelectors = [
      "#sidebar-synced-tabs-context-open-in-window",
      "#sidebar-synced-tabs-context-open-in-private-window",
      "#sidebar-context-menu-close-remote-tab",
      "#sidebar-synced-tabs-context-bookmark-tab",
      "#sidebar-synced-tabs-context-copy-link",
    ];
    const deviceItemSelectors = [
      "#sidebar-synced-tabs-context-open-all-in-tabs",
      "#sidebar-synced-tabs-context-connect-another-device",
      "#sidebar-synced-tabs-context-manage-this-device",
    ];

    const openInTabItemSelectors = [
      "#sidebar-synced-tabs-context-open-in-tab",
      "#sidebar-synced-tabs-context-menu-container-tab",
    ];
    const tabGroupItemSelectors = [
      "#sidebar-synced-tabs-context-duplicate-tab-group",
      "#sidebar-synced-tabs-context-copy-tab-group-links",
    ];

    let triggerNode = this.findTriggerNode(e, "sidebar-tab-row");
    if (triggerNode) {
      this.triggerNode = triggerNode;
      const closeTabMenuItem = contextMenu.querySelector(
        "#sidebar-context-menu-close-remote-tab"
      );
      closeTabMenuItem.setAttribute(
        "data-l10n-args",
        this.triggerNode.secondaryL10nArgs
      );
      // Enable the feature only if the device supports it
      closeTabMenuItem.disabled = !this.triggerNode.canClose;
      // Show the context menu items for tab-row items and hide the device ones
      this.#setContextMenuItemsVisibility(
        contextMenu,
        [...openInTabItemSelectors, ...tabItemSelectors],
        [...deviceItemSelectors, ...tabGroupItemSelectors]
      );

      let privateWindowMenuItem = contextMenu.querySelector(
        "#sidebar-synced-tabs-context-open-in-private-window"
      );
      privateWindowMenuItem.hidden = !lazy.PrivateBrowsingUtils.enabled;
    } else if ((triggerNode = e.composedTarget.closest("summary"))) {
      this.triggerNode = triggerNode;
      const header = triggerNode.getRootNode().host;
      if (header.localName === "sidebar-tab-group") {
        this.#setContextMenuItemsVisibility(
          contextMenu,
          tabGroupItemSelectors,
          [
            ...openInTabItemSelectors,
            ...tabItemSelectors,
            ...deviceItemSelectors,
          ]
        );
        contextMenu.ownerDocument.l10n.setAttributes(
          contextMenu.querySelector(
            "#sidebar-synced-tabs-context-copy-tab-group-links"
          ),
          "sidebar-syncedtabs-context-copy-tab-group-links",
          { linkCount: this.#getTabGroupLinks(header).length }
        );
      } else {
        // Show the context menu items device ones and hide the tab-row ones
        this.#setContextMenuItemsVisibility(
          contextMenu,
          [...openInTabItemSelectors, ...deviceItemSelectors],
          [...tabItemSelectors, ...tabGroupItemSelectors]
        );
      }
    } else {
      this.triggerNode = this.findTriggerNode(e, "moz-input-search");
      if (!this.triggerNode) {
        e.preventDefault();
      }
    }
  }

  async handleCommandEvent(e) {
    let label;
    switch (e.target.id) {
      case "sidebar-context-menu-close-remote-tab":
        this.requestOrRemoveTabToClose(
          this.triggerNode.url,
          this.triggerNode.fxaDeviceId,
          this.triggerNode.secondaryActionClass
        );
        label = "close_tab_on_connected_device";
        break;
      case "sidebar-synced-tabs-context-open-in-window":
        super.handleCommandEvent(e);
        label = "open_in_new_window";
        break;
      case "sidebar-synced-tabs-context-open-in-private-window":
        super.handleCommandEvent(e);
        label = "open_in_private_window";
        break;
      case "sidebar-synced-tabs-context-bookmark-tab": {
        const guid = await super.handleCommandEvent(e);
        const outcome = guid ? "confirmed" : "cancelled";
        Glean.browserUiInteraction.sidebarSyncedTabs[
          `bookmark_tab_${outcome}`
        ].add(1);
        break;
      }
      case "sidebar-synced-tabs-context-copy-link":
        super.handleCommandEvent(e);
        label = "copy_link";
        break;
      case "sidebar-synced-tabs-context-open-all-in-tabs":
        this.openAllSyncedTabs(e);
        break;
      case "sidebar-synced-tabs-context-duplicate-tab-group":
        await this.duplicateTabGroup(this.triggerNode.getRootNode().host);
        break;
      case "sidebar-synced-tabs-context-copy-tab-group-links":
        lazy.BrowserUtils.copyLinks(
          this.#getTabGroupLinks(this.triggerNode.getRootNode().host)
        );
        break;
      case "sidebar-synced-tabs-context-connect-another-device":
        this.topWindow.gSync.openConnectAnotherDevice("syncedtabs-sidebar");
        break;
      case "sidebar-synced-tabs-context-manage-this-device":
        this.topWindow.gSync.openDevicesManagementPage("syncedtabs-sidebar");
        break;
      default:
        super.handleCommandEvent(e);
        break;
    }
    if (label) {
      Glean.browserUiInteraction.sidebarSyncedTabs[label].add(1);
    }
  }

  openAllSyncedTabs() {
    let card = this.triggerNode.getRootNode().host;
    let urls = [...card.children]
      .flatMap(section => section.syncedTabItems ?? section.tabItems ?? [])
      .map(item => item.url)
      .filter(Boolean);
    if (!urls?.length) {
      return;
    }
    this.topWindow.gBrowser.loadTabs(urls, {
      replace: false,
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
  }

  /**
   * @param {SidebarTabGroup} groupEl
   * @returns {Array<{url: string, title: string}>}
   *   The links of the tabs in the group, whether or not it is expanded.
   */
  #getTabGroupLinks(groupEl) {
    return (groupEl.syncedTabItems ?? [])
      .filter(item => item.url)
      .map(({ url, title }) => ({ url, title }));
  }

  /**
   * Open the tabs shown in a remote tab group as a new tab group in this
   * window, named after the remote group with the first unused copy number.
   *
   * @param {SidebarTabGroup} groupEl
   */
  async duplicateTabGroup(groupEl) {
    const urls = this.#getTabGroupLinks(groupEl).map(({ url }) => url);
    if (!urls.length) {
      return;
    }
    const { gBrowser } = this.topWindow;
    const { name: groupName, color } = groupEl.syncedTabGroup;
    const label = groupName
      ? await this.#getDuplicateTabGroupName(groupName)
      : "";
    const colors = this.topWindow.customElements.get("tabgroup-menu")?.COLORS;
    const tabs = gBrowser.loadTabs(urls, {
      inBackground: true,
      replace: false,
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
    gBrowser.addTabGroup(tabs, {
      color: colors?.includes(color) ? color : "gray",
      label,
      metricsContext: gBrowser.TabMetrics.userTriggeredContext(),
    });
  }

  /**
   * @param {string} groupName
   * @returns {Promise<string>}
   *   "groupName (N)" for the lowest N that no open or saved tab group uses.
   */
  async #getDuplicateTabGroupName(groupName) {
    const usedNames = new Set([
      ...this.topWindow.gBrowser.getAllTabGroups().map(group => group.label),
      ...lazy.SessionStore.getSavedTabGroups().map(group => group.name),
    ]);
    for (let copyNumber = 1; ; copyNumber++) {
      const label = await document.l10n.formatValue(
        "sidebar-syncedtabs-duplicate-tab-group-name",
        { groupName, copyNumber }
      );
      if (!usedNames.has(label)) {
        return label;
      }
    }
  }

  handleSidebarFocusedEvent() {
    this.searchTextbox?.focus();
  }

  #onCardToggle() {
    this.dispatchEvent(new CustomEvent("folder-toggle"));
  }

  #onTabGroupToggle(e, key) {
    if (e.target.expanded) {
      this.#expandedTabGroups.add(key);
    } else {
      this.#expandedTabGroups.delete(key);
    }
    this.requestUpdate();
    this.#onCardToggle();
  }

  handleNavigateToLink(e) {
    navigateToLink(e, undefined, { forceNewTab: false });
    // TO DO: update the below to handle multiple links opened at once. Bug 2024639
    Glean.sidebar.link.synced_tabs.add(1);
    this.treeView.resetSelection();
  }

  onSecondaryAction(e) {
    const { url, fxaDeviceId, secondaryActionClass } = e.originalTarget;
    this.requestOrRemoveTabToClose(url, fxaDeviceId, secondaryActionClass);
  }

  requestOrRemoveTabToClose(url, fxaDeviceId, secondaryActionClass) {
    if (secondaryActionClass === "dismiss-button") {
      // Set new pending close tab
      this.controller.requestCloseRemoteTab(fxaDeviceId, url);
    } else if (secondaryActionClass === "undo-button") {
      // User wants to undo
      this.controller.removePendingTabToClose(fxaDeviceId, url);
    }
    this.requestUpdate();
  }

  /**
   * The template shown when the list of synced devices is currently
   * unavailable.
   *
   * @param {object} options
   * @param {string} options.action
   * @param {string} options.buttonLabel
   * @param {string[]} options.descriptionArray
   * @param {string} options.descriptionLink
   * @param {string} options.header
   * @param {string} options.mainImageUrl
   * @returns {TemplateResult}
   */
  messageCardTemplate({
    action,
    buttonLabel,
    descriptionArray,
    descriptionLink,
    header,
    mainImageUrl,
  }) {
    return html`
      <fxview-empty-state
        headerLabel=${header}
        .descriptionLabels=${descriptionArray}
        .descriptionLink=${ifDefined(descriptionLink)}
        class="empty-state synced-tabs error"
        isSelectedTab
        mainImageUrl=${ifDefined(mainImageUrl)}
        id="empty-container"
      >
        <moz-button
          type="primary"
          slot="primary-action"
          ?hidden=${!buttonLabel}
          data-l10n-id=${ifDefined(buttonLabel)}
          data-action=${action}
          @click=${e => this.controller.handleEvent(e)}
        ></moz-button>
      </fxview-empty-state>
    `;
  }

  /**
   * The template shown for a device that has tabs.
   *
   * @param {string} clientId
   * @param {string} deviceName
   * @param {string} deviceType
   * @param {Array} tabItems
   * @param {{[groupId: string]: object}} tabGroups
   *   The device's tab groups, keyed by id.
   * @returns {TemplateResult}
   */
  deviceTemplate(clientId, deviceName, deviceType, tabItems, tabGroups) {
    return html`<moz-card
      type="accordion"
      expanded
      .heading=${deviceName}
      .iconSrc=${this.getDeviceIconSrc(deviceType)}
      class=${deviceType}
      @keydown=${this.keydownHandler}
      @toggle=${this.#onCardToggle}
    >
      ${repeat(
        this.groupTabItems(tabItems, tabGroups),
        ({ key }) => key,
        ({ group, groupId, items }) =>
          group
            ? this.tabGroupTemplate(`${clientId}:${groupId}`, group, items)
            : this.tabListTemplate(items)
      )}
    </moz-card>`;
  }

  /**
   * The template shown for a tab group within a device. Groups start
   * collapsed, whatever their collapsed state on the remote device, and only
   * render their tab list once expanded.
   *
   * @param {string} key
   *   Identifies the group across updates, as "clientId:groupId".
   * @param {object} group
   * @param {string} group.name
   * @param {string} group.color
   * @param {Array} tabItems
   * @returns {TemplateResult}
   */
  tabGroupTemplate(key, group, tabItems) {
    const expanded = this.#expandedTabGroups.has(key);
    return html`<sidebar-tab-group
      .syncedTabGroup=${group}
      .syncedTabItems=${tabItems}
      label=${group.name || nothing}
      data-l10n-id=${group.name
        ? nothing
        : "sidebar-syncedtabs-tab-group-unnamed"}
      color=${group.color}
      .expanded=${expanded}
      @keydown=${this.keydownHandler}
      @toggle=${e => this.#onTabGroupToggle(e, key)}
    >
      ${expanded ? this.tabListTemplate(tabItems) : nothing}
    </sidebar-tab-group>`;
  }

  /**
   * @param {Array} tabItems
   * @returns {TemplateResult}
   */
  tabListTemplate(tabItems) {
    return html`<sidebar-tab-list
      compactRows
      maxTabsLength="-1"
      .tabItems=${tabItems}
      .multiSelect=${false}
      .updatesPaused=${false}
      .searchQuery=${this.controller.searchQuery}
      @fxview-tab-list-primary-action=${this.handleNavigateToLink}
      @fxview-tab-list-secondary-action=${this.onSecondaryAction}
      @fxview-tab-list-middleclick-action=${this.handleNavigateToLink}
    ></sidebar-tab-list>`;
  }

  /**
   * Split a device's tab items into runs of ungrouped tabs and tab groups,
   * keeping their order. A group takes the place of its first tab, and holds
   * all of its tabs. Tabs whose group is unknown are treated as ungrouped.
   *
   * @param {Array} tabItems
   * @param {{[groupId: string]: object}} [tabGroups]
   * @returns {Array<{key: string, group?: object, groupId?: string, items: Array}>}
   */
  groupTabItems(tabItems, tabGroups = {}) {
    const sections = [];
    const groupSections = new Map();
    let ungroupedSection = null;
    for (const item of tabItems) {
      const group = item.tabGroupId && tabGroups[item.tabGroupId];
      if (!group) {
        if (!ungroupedSection) {
          ungroupedSection = {
            key: `ungrouped-${sections.length}`,
            items: [],
          };
          sections.push(ungroupedSection);
        }
        ungroupedSection.items.push(item);
        continue;
      }
      let groupSection = groupSections.get(group);
      if (!groupSection) {
        groupSection = {
          key: `group-${item.tabGroupId}`,
          group,
          groupId: item.tabGroupId,
          items: [],
        };
        groupSections.set(group, groupSection);
        sections.push(groupSection);
        ungroupedSection = null;
      }
      groupSection.items.push(item);
    }
    return sections;
  }

  /**
   * The template shown for a device that has no tabs.
   *
   * @param {string} deviceName
   * @param {string} deviceType
   * @returns {TemplateResult}
   */
  noDeviceTabsTemplate(deviceName, deviceType) {
    return html`<moz-card
      .heading=${deviceName}
      .iconSrc=${this.getDeviceIconSrc(deviceType)}
      type="accordion"
      expanded
      @keydown=${this.keydownHandler}
      @toggle=${this.#onCardToggle}
      class=${deviceType}
    >
      <p data-l10n-id="firefoxview-syncedtabs-device-notabs" class="notabs"></p>
    </moz-card>`;
  }

  /**
   * The template shown for a device that has tabs, but no tabs that match the
   * current search query.
   *
   * @param {string} deviceName
   * @param {string} deviceType
   * @returns {TemplateResult}
   */
  noSearchResultsTemplate(deviceName, deviceType) {
    return html`<moz-card
      .heading=${deviceName}
      .iconSrc=${this.getDeviceIconSrc(deviceType)}
      class=${deviceType}
    >
      <p
        data-l10n-id="firefoxview-search-results-empty"
        data-l10n-args=${JSON.stringify({
          query: escapeHtmlEntities(this.controller.searchQuery),
        })}
        class="notabs"
      ></p>
    </moz-card>`;
  }

  /**
   * The template shown for the list of synced devices, keyed by client id.
   *
   * @returns {DirectiveResult}
   */
  deviceListTemplate() {
    return repeat(
      Object.entries(this.controller.getRenderInfo()),
      ([clientId]) => clientId,
      ([
        clientId,
        { name: deviceName, deviceType, tabItems, canClose, tabs, tabGroups },
      ]) => {
        if (tabItems.length) {
          return this.deviceTemplate(
            clientId,
            deviceName,
            deviceType,
            this.getTabItems(tabItems, deviceName, canClose),
            tabGroups
          );
        } else if (tabs.length) {
          return this.noSearchResultsTemplate(deviceName, deviceType);
        }
        return this.noDeviceTabsTemplate(deviceName, deviceType);
      }
    );
  }

  getTabItems(items, deviceName, canClose) {
    return items
      .map(item => {
        // We always show the option to close remotely on right-click but
        // disable it if the device doesn't support actually closing it
        let secondaryL10nId = "synced-tabs-context-close-tab-title";
        let secondaryL10nArgs = JSON.stringify({ deviceName });
        if (!canClose) {
          return {
            ...item,
            canClose,
            secondaryL10nId,
            secondaryL10nArgs,
          };
        }

        // Default show the close/dismiss button
        let secondaryActionClass = "dismiss-button";
        item.closeRequested = false;

        // If this item has been requested to be closed, show
        // the undo instead
        if (item.url === this.controller.lastClosedURL) {
          secondaryActionClass = "undo-button";
          secondaryL10nId = "text-action-undo";
          secondaryL10nArgs = null;
          item.closeRequested = true;
        }

        return {
          ...item,
          canClose,
          secondaryActionClass,
          secondaryL10nId,
          secondaryL10nArgs,
        };
      })
      .filter(
        item =>
          !this.controller.isURLQueuedToClose(item.fxaDeviceId, item.url) ||
          item.url === this.controller.lastClosedURL
      );
  }

  getDeviceIconSrc(deviceType) {
    const phone = "chrome://browser/skin/device-phone.svg";
    const desktop = "chrome://browser/skin/device-desktop.svg";
    const tablet = "chrome://browser/skin/device-tablet.svg";

    const deviceIcons = {
      desktop,
      mobile: phone,
      phone,
      tablet,
    };

    return deviceIcons[deviceType] || null;
  }

  render() {
    const messageCard = this.controller.getMessageCard();
    return html`
      ${this.stylesheet()}
      <div class="sidebar-panel">
        <div class="options-container">
          <moz-input-search
            data-l10n-id="firefoxview-search-text-box-tabs"
            data-l10n-attrs="placeholder"
            @MozInputSearch:search=${this.onSearchQuery}
          ></moz-input-search>
        </div>
        <div class="sidebar-panel-scrollable-content" tabindex="-1">
          ${when(
            messageCard,
            () => this.messageCardTemplate(messageCard),
            () => html`${this.deviceListTemplate()}`
          )}
        </div>
      </div>
    `;
  }

  onSearchQuery(e) {
    this.controller.searchQuery = e.detail.query;
    this.requestUpdate();
    Glean.browserUiInteraction.sidebarSyncedTabs.search.add(1);
    this.treeView.resetActiveNode();
  }
}

customElements.define("sidebar-syncedtabs", SyncedTabsInSidebar);
