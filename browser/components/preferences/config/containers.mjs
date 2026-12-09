/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";
import { containerOptions } from "chrome://browser/content/usercontext/container-select.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ContextualIdentityService:
    "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "idnService", function () {
  return Cc["@mozilla.org/network/idn-service;1"].getService(Ci.nsIIDNService);
});

Preferences.addAll([
  {
    id: "browser.link.force_default_user_context_id_for_external_opens",
    type: "bool",
  },
  {
    id: "privacy.userContext.newTabContainerOnLeftClick.enabled",
    type: "bool",
  },
]);

const IDENTITY_CHANGE_TOPICS = [
  "contextual-identity-created",
  "contextual-identity-updated",
  "contextual-identity-deleted",
  "contextual-identity-reordered",
];

const SITE_ASSOCIATION_CHANGE_TOPIC =
  "contextual-identity-site-association-changed";

const SWITCH_DURING_NAVIGATION_PREF =
  "privacy.containers.switchDuringNavigation.enabled";

function siteContainersEnabled() {
  return Services.prefs.getBoolPref(SWITCH_DURING_NAVIGATION_PREF, false);
}

// gotoPref records a previous category only for navigations within the settings,
// where the entrypoint of the URL, if any, belongs to another section.
let pendingSource = history.state?.previousCategory
  ? "preferences"
  : URL.fromURI(document.documentURIObject).searchParams.get("entrypoint");

let sectionShown = false;

document.addEventListener("paneshown", event => {
  if (event.detail.category != "paneContainers") {
    sectionShown = false;
    return;
  }
  // Re-requesting the already selected category dispatches paneshown again.
  if (sectionShown) {
    return;
  }
  sectionShown = true;

  Glean.containers.manageContainersOpened.record({
    source: pendingSource || "unknown",
  });
  // Coming back to the section is a navigation within the settings.
  pendingSource = "preferences";
});

function openContainerDialog(userContextId) {
  let identity = {
    name: "",
    icon: lazy.ContextualIdentityService.containerIcons[0],
    color: lazy.ContextualIdentityService.containerColors[0],
  };
  if (userContextId) {
    identity =
      lazy.ContextualIdentityService.getPublicIdentityFromId(userContextId);
    identity.name = lazy.ContextualIdentityService.getUserContextLabel(
      identity.userContextId
    );
  }
  window.gSubDialog.open(
    "chrome://browser/content/preferences/dialogs/containers.xhtml",
    undefined,
    { userContextId, identity }
  );
}

/**
 * @param {string} [site] The associated site to edit, none to add a new one.
 */
function openSiteContainerDialog(site) {
  window.gSubDialog.open(
    "chrome://browser/content/preferences/dialogs/siteContainer.xhtml",
    undefined,
    { site }
  );
}

async function removeContainer(userContextId) {
  let containerName =
    lazy.ContextualIdentityService.getUserContextLabel(userContextId);
  let tabCount =
    lazy.ContextualIdentityService.countContainerTabs(userContextId);
  let [pageCount, [title, message, deleteButton, historyKept]] =
    await Promise.all([
      lazy.PlacesUtils.history.countPagesByUserContextId(userContextId),
      document.l10n.formatValues([
        { id: "containers-delete-alert-title", args: { name: containerName } },
        tabCount > 0
          ? { id: "containers-delete-alert-msg-with-tabs", args: { tabCount } }
          : { id: "containers-delete-alert-msg" },
        { id: "containers-delete-alert-ok-button" },
        { id: "containers-delete-alert-history-kept" },
      ]),
    ]);
  let historyCheckbox = null;
  if (pageCount > 0) {
    message += "\n\n" + historyKept;
    historyCheckbox = await document.l10n.formatValue(
      "containers-delete-alert-history-checkbox",
      { pageCount }
    );
  }

  let flags =
    Services.prompt.BUTTON_TITLE_IS_STRING * Services.prompt.BUTTON_POS_0 +
    Services.prompt.BUTTON_TITLE_CANCEL * Services.prompt.BUTTON_POS_1 +
    Services.prompt.BUTTON_POS_1_DEFAULT;
  let result = await Services.prompt.asyncConfirmEx(
    window.browsingContext,
    Services.prompt.MODAL_TYPE_CONTENT,
    title,
    message,
    flags,
    deleteButton,
    null,
    null,
    historyCheckbox,
    false,
    { useTitle: true }
  );
  let propertyBag = result.QueryInterface(Ci.nsIPropertyBag2);
  if (propertyBag.get("buttonNumClicked") !== 0) {
    return;
  }
  await lazy.ContextualIdentityService.closeContainerTabs(userContextId);

  // We should share this logic with web-ext too. See bug 2099306
  if (!propertyBag.get("checked")) {
    await lazy.PlacesUtils.history.moveVisitsToDefaultUserContext(
      userContextId
    );
  }
  lazy.ContextualIdentityService.remove(userContextId);
}

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "containers-list";

    containers;

    beforeRefresh() {
      this.containers = lazy.ContextualIdentityService.getPublicIdentities();
    }

    async getControlConfig() {
      let items = this.containers.map(container => {
        const containerName =
          lazy.ContextualIdentityService.getUserContextLabel(
            container.userContextId
          );
        return {
          control: "moz-box-item",
          iconSrc: lazy.ContextualIdentityService.getContainerIconURL(
            container.icon
          ),
          controlAttrs: {
            label: containerName,
            class: `containers-identity-item identity-color-${container.color}`,
            value: container.userContextId,
          },
          options: [
            {
              control: "moz-button",
              iconSrc: "chrome://global/skin/icons/edit-outline.svg",
              l10nId: "containers-settings-button2",
              controlAttrs: {
                slot: "actions",
                action: "edit",
                value: container.userContextId,
              },
            },
            {
              control: "moz-button",
              iconSrc: "chrome://global/skin/icons/delete.svg",
              l10nId: "containers-remove-button3",
              controlAttrs: {
                slot: "actions",
                action: "remove",
                value: container.userContextId,
              },
            },
          ],
        };
      });
      return { options: items };
    }

    /** @param {CustomEvent} event */
    onUserReorder(event) {
      const { draggedElement, insertAt } = event.detail;
      const userContextId = parseInt(draggedElement.getAttribute("value"), 10);
      lazy.ContextualIdentityService.move([userContextId], insertAt);
    }

    async onUserClick(e) {
      const action = e.target.getAttribute("action");
      const value = parseInt(e.target.getAttribute("value"), 10);
      if (action === "edit") {
        openContainerDialog(value);
      } else if (action === "remove") {
        await removeContainer(value);
      }
    }

    setup() {
      for (const topic of IDENTITY_CHANGE_TOPICS) {
        Services.obs.addObserver(this.emitChange, topic);
      }
      return () => {
        for (const topic of IDENTITY_CHANGE_TOPICS) {
          Services.obs.removeObserver(this.emitChange, topic);
        }
      };
    }
  }
);

Preferences.addSetting({
  id: "containers-add-button",
  onUserClick() {
    Glean.containers.addContainerClicked.record({ source: "preferences" });
    openContainerDialog(null);
  },
});

Preferences.addSetting({
  id: "containers-new-tab-check",
  pref: "privacy.userContext.newTabContainerOnLeftClick.enabled",
});

Preferences.addSetting({
  id: "containers-external-links-check",
  pref: "browser.link.force_default_user_context_id_for_external_opens",
});

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "site-containers-add-button";

    containers;

    beforeRefresh() {
      this.containers = lazy.ContextualIdentityService.getPublicIdentities();
    }

    async visible() {
      return siteContainersEnabled();
    }

    async disabled() {
      return !this.containers.length;
    }

    onUserClick() {
      openSiteContainerDialog();
    }

    setup() {
      for (const topic of IDENTITY_CHANGE_TOPICS) {
        Services.obs.addObserver(this.emitChange, topic);
      }
      Services.prefs.addObserver(
        SWITCH_DURING_NAVIGATION_PREF,
        this.emitChange
      );
      return () => {
        for (const topic of IDENTITY_CHANGE_TOPICS) {
          Services.obs.removeObserver(this.emitChange, topic);
        }
        Services.prefs.removeObserver(
          SWITCH_DURING_NAVIGATION_PREF,
          this.emitChange
        );
      };
    }
  }
);

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "site-containers-list";

    associations;

    beforeRefresh() {
      let containers = new Map(
        containerOptions().map(container => [container.value, container])
      );
      this.associations = lazy.ContextualIdentityService.getSiteAssociations()
        .map(({ site, userContextId, includeSubdomains }) => ({
          site,
          includeSubdomains,
          container: containers.get(String(userContextId)),
          displaySite: lazy.idnService.domainToDisplay(site),
        }))
        .sort((a, b) => a.displaySite.localeCompare(b.displaySite));
    }

    async visible() {
      return siteContainersEnabled() && !!this.associations.length;
    }

    async getControlConfig() {
      let withSubdomains = await document.l10n.formatValue(
        "containers-site-row-with-subdomains"
      );
      return {
        options: this.associations.map(association =>
          this.#itemConfig(
            association,
            association.includeSubdomains ? withSubdomains : undefined
          )
        ),
      };
    }

    #itemConfig({ site, container, displaySite }, description) {
      return {
        key: site,
        control: "moz-box-item",
        iconSrc: `page-icon:https://${site}/`,
        controlAttrs: {
          label: displaySite,
          ...(description && { description }),
          value: site,
        },
        options: [
          {
            key: `${site}-container`,
            control: "moz-badge",
            iconSrc: container?.iconsrc,
            controlAttrs: {
              slot: "actions",
              class: `site-container-badge ${container?.itemclass ?? ""}`,
              label: container?.label ?? "",
            },
          },
          {
            key: `${site}-edit`,
            control: "moz-button",
            iconSrc: "chrome://global/skin/icons/edit-outline.svg",
            l10nId: "containers-site-edit-button",
            l10nArgs: { site: displaySite },
            controlAttrs: {
              slot: "actions",
              action: "edit",
              value: site,
            },
          },
          {
            key: `${site}-remove`,
            control: "moz-button",
            iconSrc: "chrome://global/skin/icons/delete.svg",
            l10nId: "containers-site-remove-button2",
            l10nArgs: { site: displaySite },
            controlAttrs: {
              slot: "actions",
              action: "remove",
              value: site,
            },
          },
        ],
      };
    }

    onUserClick(e) {
      let site = e.target.getAttribute("value");
      let action = e.target.getAttribute("action");
      if (action === "edit") {
        openSiteContainerDialog(site);
      } else if (action === "remove") {
        lazy.ContextualIdentityService.removeSiteAssociation(site);
      }
    }

    setup() {
      const topics = [...IDENTITY_CHANGE_TOPICS, SITE_ASSOCIATION_CHANGE_TOPIC];
      for (const topic of topics) {
        Services.obs.addObserver(this.emitChange, topic);
      }
      Services.prefs.addObserver(
        SWITCH_DURING_NAVIGATION_PREF,
        this.emitChange
      );
      return () => {
        for (const topic of topics) {
          Services.obs.removeObserver(this.emitChange, topic);
        }
        Services.prefs.removeObserver(
          SWITCH_DURING_NAVIGATION_PREF,
          this.emitChange
        );
      };
    }
  }
);

SettingGroupManager.registerGroups({
  containers: {
    l10nId: "containers-card-header2",
    supportPage: "containers",
    headingLevel: 2,
    items: [
      {
        id: "containers-add-button",
        control: "moz-button",
        l10nId: "containers-add-button2",
      },
      {
        id: "containers-list",
        l10nId: "containers-list",
        control: "moz-box-group",
        controlAttrs: {
          type: "reorderable-list",
        },
      },
      {
        id: "containers-new-tab-check",
        l10nId: "containers-new-tab-check3",
      },
      {
        id: "containers-external-links-check",
        l10nId: "containers-external-links-check",
      },
    ],
  },
  siteContainers: {
    l10nId: "containers-sites-card-header",
    headingLevel: 2,
    items: [
      {
        id: "site-containers-add-button",
        control: "moz-button",
        l10nId: "containers-sites-add-button",
      },
      {
        id: "site-containers-list",
        control: "moz-box-group",
        controlAttrs: {
          type: "list",
        },
      },
    ],
  },
});
