/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  ContextualIdentityService:
    "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
});
XPCOMUtils.defineLazyPreferenceGetter(
  this,
  "containersEnabled",
  "privacy.userContext.enabled"
);

var { ExtensionPreferencesManager } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionPreferencesManager.sys.mjs"
);

var { ExtensionError } = ExtensionUtils;

const CONTAINER_PREF_INSTALL_DEFAULTS = {
  "privacy.userContext.extension": undefined,
};

const CONTAINERS_ENABLED_SETTING_NAME = "privacy.containers";

function getContainerIcon(iconName) {
  const iconUrl = ContextualIdentityService.getContainerIconURL(iconName);
  if (!iconUrl) {
    throw new ExtensionError(`Invalid icon ${iconName} for container`);
  }
  return iconUrl;
}

function getContainerColor(colorName) {
  colorName = ContextualIdentityService.resolveContainerColor(colorName);
  const colorCode = ContextualIdentityService.getContainerColorCode(colorName);
  if (!colorCode) {
    throw new ExtensionError(`Invalid color name ${colorName} for container`);
  }
  return colorCode;
}

const convertIdentity = identity => {
  let result = {
    name: ContextualIdentityService.getUserContextLabel(identity.userContextId),
    icon: identity.icon,
    iconUrl: getContainerIcon(identity.icon),
    color: identity.color,
    colorCode: getContainerColor(identity.color),
    cookieStoreId: getCookieStoreIdForContainer(identity.userContextId),
  };

  return result;
};

const checkAPIEnabled = () => {
  if (!containersEnabled) {
    throw new ExtensionError("Contextual identities are currently disabled");
  }
};

const convertIdentityFromObserver = wrappedIdentity => {
  let identity = wrappedIdentity.wrappedJSObject;
  let iconUrl, colorCode;
  try {
    iconUrl = getContainerIcon(identity.icon);
    colorCode = getContainerColor(identity.color);
  } catch (e) {
    return null;
  }

  let result = {
    name: identity.name,
    icon: identity.icon,
    iconUrl,
    color: identity.color,
    colorCode,
    cookieStoreId: getCookieStoreIdForContainer(identity.userContextId),
  };

  return result;
};

ExtensionPreferencesManager.addSetting(CONTAINERS_ENABLED_SETTING_NAME, {
  prefNames: Object.keys(CONTAINER_PREF_INSTALL_DEFAULTS),

  setCallback(value) {
    if (value !== true) {
      return {
        ...CONTAINER_PREF_INSTALL_DEFAULTS,
        "privacy.userContext.extension": value,
      };
    }
    return {};
  },
});

this.contextualIdentities = class extends ExtensionAPIPersistent {
  eventRegistrar(eventName) {
    return ({ fire }) => {
      let observer = subject => {
        let convertedIdentity = convertIdentityFromObserver(subject);
        if (convertedIdentity) {
          fire.async({ contextualIdentity: convertedIdentity });
        }
      };

      Services.obs.addObserver(observer, eventName);
      return {
        unregister() {
          Services.obs.removeObserver(observer, eventName);
        },
        convert(_fire) {
          fire = _fire;
        },
      };
    };
  }

  siteAssociationEventRegistrar() {
    return ({ fire }) => {
      let topic = "contextual-identity-site-association-changed";
      let observer = subject => {
        let { site, userContextId, includeSubdomains } =
          subject.wrappedJSObject;
        let changeInfo = { site };
        if (userContextId) {
          changeInfo.cookieStoreId =
            getCookieStoreIdForContainer(userContextId);
          changeInfo.includeSubdomains = includeSubdomains;
        }
        fire.async(changeInfo);
      };

      Services.obs.addObserver(observer, topic);
      return {
        unregister() {
          Services.obs.removeObserver(observer, topic);
        },
        convert(_fire) {
          fire = _fire;
        },
      };
    };
  }

  PERSISTENT_EVENTS = {
    onCreated: this.eventRegistrar("contextual-identity-created"),
    onUpdated: this.eventRegistrar("contextual-identity-updated"),
    onRemoved: this.eventRegistrar("contextual-identity-deleted"),
    onSiteAssociationChanged: this.siteAssociationEventRegistrar(),
  };

  onStartup() {
    let { extension } = this;

    if (extension.hasPermission("contextualIdentities")) {
      // Turn on contextual identities, and never turn it off.  We handle
      // this here to ensure prefs are set when an addon is enabled.
      Services.prefs.setBoolPref("privacy.userContext.enabled", true);
      Services.prefs.setBoolPref("privacy.userContext.ui.enabled", true);

      ExtensionPreferencesManager.setSetting(
        extension.id,
        CONTAINERS_ENABLED_SETTING_NAME,
        extension.id
      );
    }
  }

  getAPI(context) {
    let self = {
      contextualIdentities: {
        async get(cookieStoreId) {
          checkAPIEnabled();
          let containerId = getContainerForCookieStoreId(cookieStoreId);
          if (!containerId) {
            throw new ExtensionError(
              `Invalid contextual identity: ${cookieStoreId}`
            );
          }

          let identity =
            ContextualIdentityService.getPublicIdentityFromId(containerId);
          return convertIdentity(identity);
        },

        async query(details) {
          checkAPIEnabled();
          let identities = [];
          ContextualIdentityService.getPublicIdentities().forEach(identity => {
            if (
              details.name &&
              ContextualIdentityService.getUserContextLabel(
                identity.userContextId
              ) != details.name
            ) {
              return;
            }

            identities.push(convertIdentity(identity));
          });

          return identities;
        },

        async getSupportedColors() {
          checkAPIEnabled();
          return ContextualIdentityService.containerColors.map(color => ({
            color,
            colorCode: getContainerColor(color),
          }));
        },

        async getSupportedIcons() {
          checkAPIEnabled();
          return ContextualIdentityService.containerIcons.map(icon => ({
            icon,
            iconUrl: getContainerIcon(icon),
          }));
        },

        async create(details) {
          // Lets prevent making containers that are not valid
          getContainerIcon(details.icon);
          getContainerColor(details.color);

          let identity = ContextualIdentityService.create(
            details.name,
            details.icon,
            ContextualIdentityService.resolveContainerColor(details.color)
          );
          return convertIdentity(identity);
        },

        async update(cookieStoreId, details) {
          checkAPIEnabled();
          let containerId = getContainerForCookieStoreId(cookieStoreId);
          if (!containerId) {
            throw new ExtensionError(
              `Invalid contextual identity: ${cookieStoreId}`
            );
          }

          let identity =
            ContextualIdentityService.getPublicIdentityFromId(containerId);
          if (!identity) {
            throw new ExtensionError(
              `Invalid contextual identity: ${cookieStoreId}`
            );
          }

          if (details.name !== null) {
            identity.name = details.name;
          }

          if (details.color !== null) {
            getContainerColor(details.color);
            identity.color = ContextualIdentityService.resolveContainerColor(
              details.color
            );
          }

          if (details.icon !== null) {
            getContainerIcon(details.icon);
            identity.icon = details.icon;
          }

          if (
            !ContextualIdentityService.update(
              identity.userContextId,
              identity.name,
              identity.icon,
              identity.color
            )
          ) {
            throw new ExtensionError(
              `Contextual identity failed to update: ${cookieStoreId}`
            );
          }

          return convertIdentity(identity);
        },

        async move(cookieStoreIds, position) {
          checkAPIEnabled();
          if (!Array.isArray(cookieStoreIds)) {
            cookieStoreIds = [cookieStoreIds];
          }

          if (!cookieStoreIds.length) {
            return;
          }

          const totalIds =
            ContextualIdentityService.getPublicIdentities().length;
          if (position < -1 || position > totalIds - cookieStoreIds.length) {
            throw new ExtensionError(`Moving to invalid position ${position}`);
          }

          let userContextIds = [];
          cookieStoreIds.forEach((cookieStoreId, index) => {
            if (cookieStoreIds.indexOf(cookieStoreId) !== index) {
              throw new ExtensionError(
                `Duplicate contextual identity: ${cookieStoreId}`
              );
            }

            let containerId = getContainerForCookieStoreId(cookieStoreId);
            if (!containerId) {
              throw new ExtensionError(
                `Invalid contextual identity: ${cookieStoreId}`
              );
            }

            userContextIds.push(containerId);
          });

          if (!ContextualIdentityService.move(userContextIds, position)) {
            throw new ExtensionError(
              `Contextual identities failed to move: ${cookieStoreIds}`
            );
          }
        },

        async remove(cookieStoreId) {
          checkAPIEnabled();
          let containerId = getContainerForCookieStoreId(cookieStoreId);
          if (!containerId) {
            throw new ExtensionError(
              `Invalid contextual identity: ${cookieStoreId}`
            );
          }

          let identity =
            ContextualIdentityService.getPublicIdentityFromId(containerId);
          if (!identity) {
            throw new ExtensionError(
              `Invalid contextual identity: ${cookieStoreId}`
            );
          }

          // We have to create the identity object before removing it.
          let convertedIdentity = convertIdentity(identity);

          if (!ContextualIdentityService.remove(identity.userContextId)) {
            throw new ExtensionError(
              `Contextual identity failed to remove: ${cookieStoreId}`
            );
          }

          return convertedIdentity;
        },

        async setSiteAssociation(details) {
          checkAPIEnabled();
          let containerId = getContainerForCookieStoreId(details.cookieStoreId);
          if (!containerId) {
            throw new ExtensionError(
              `Invalid contextual identity: ${details.cookieStoreId}`
            );
          }

          let site = ContextualIdentityService.normalizeSite(details.site);
          if (!site) {
            throw new ExtensionError(`Invalid site: ${details.site}`);
          }

          if (
            details.includeSubdomains &&
            !ContextualIdentityService.siteCanIncludeSubdomains(site)
          ) {
            throw new ExtensionError(
              `Site cannot include subdomains: ${details.site}`
            );
          }

          ContextualIdentityService.setSiteAssociation(
            site,
            containerId,
            details.includeSubdomains
          );
        },

        async removeSiteAssociation(details) {
          checkAPIEnabled();
          let site = ContextualIdentityService.normalizeSite(details.site);
          if (!site) {
            throw new ExtensionError(`Invalid site: ${details.site}`);
          }

          ContextualIdentityService.removeSiteAssociation(site);
        },

        async getSiteAssociation(details) {
          checkAPIEnabled();
          let site = ContextualIdentityService.normalizeSite(details.site);
          if (!site) {
            throw new ExtensionError(`Invalid site: ${details.site}`);
          }

          let association =
            ContextualIdentityService.lookupSiteAssociation(site);
          if (!association) {
            return null;
          }

          return {
            site: association.site,
            cookieStoreId: getCookieStoreIdForContainer(
              association.userContextId
            ),
            includeSubdomains: association.includeSubdomains,
          };
        },

        async querySiteAssociations(details) {
          checkAPIEnabled();
          let filterId = 0;
          if (details.cookieStoreId) {
            filterId = getContainerForCookieStoreId(details.cookieStoreId);
            if (!filterId) {
              throw new ExtensionError(
                `Invalid contextual identity: ${details.cookieStoreId}`
              );
            }
          }

          let filterSite = null;
          if (details.site != null) {
            filterSite = ContextualIdentityService.normalizeSite(details.site);
            if (!filterSite) {
              throw new ExtensionError(`Invalid site: ${details.site}`);
            }
          }

          return ContextualIdentityService.getSiteAssociations(filterId)
            .filter(
              association => !filterSite || association.site === filterSite
            )
            .map(association => ({
              site: association.site,
              cookieStoreId: getCookieStoreIdForContainer(
                association.userContextId
              ),
              includeSubdomains: association.includeSubdomains,
            }));
        },

        onCreated: new EventManager({
          context,
          module: "contextualIdentities",
          event: "onCreated",
          extensionApi: this,
        }).api(),

        onUpdated: new EventManager({
          context,
          module: "contextualIdentities",
          event: "onUpdated",
          extensionApi: this,
        }).api(),

        onRemoved: new EventManager({
          context,
          module: "contextualIdentities",
          event: "onRemoved",
          extensionApi: this,
        }).api(),

        onSiteAssociationChanged: new EventManager({
          context,
          module: "contextualIdentities",
          event: "onSiteAssociationChanged",
          extensionApi: this,
        }).api(),
      },
    };

    return self;
  }
};
