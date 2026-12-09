/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { ContextualIdentityService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs"
);

const { containerOptions } = ChromeUtils.importESModule(
  "chrome://browser/content/usercontext/container-select.mjs",
  { global: "current" }
);

const gEditedSite = window.arguments?.[0]?.site;

// The association being edited, undefined when adding a new one.
const gEditedAssociation =
  gEditedSite &&
  ContextualIdentityService.getSiteAssociations().find(
    association => association.site === gEditedSite
  );

if (gEditedAssociation) {
  document.l10n.setAttributes(
    document.documentElement,
    "containers-site-window-edit"
  );
}

let gSiteInput;
let gSiteError;
let gSubdomainsCheckbox;
let gContainerSelect;

// The user's own choice, restored when the site stops being an IP address.
let gIncludeSubdomains = gEditedAssociation?.includeSubdomains ?? true;

/**
 * The host the given input is about, or null when it cannot be associated to a
 * container. Besides a bare host, an http or https origin is accepted and reduced
 * to its host. URLs with anything beyond the origin are rejected.
 *
 * @param {string} value
 * @returns {?string}
 */
function siteFromInput(value) {
  let site = value.trim();
  if (site.includes("://")) {
    let url = URL.parse(site);
    if (
      !url ||
      (url.protocol != "http:" && url.protocol != "https:") ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname != "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    site = url.hostname;
  }
  return ContextualIdentityService.normalizeSite(site);
}

function setSiteError(l10nId) {
  if (!l10nId && !gSiteError.hasAttribute("data-l10n-id")) {
    return;
  }

  gSiteInput.toggleAttribute("invalid", !!l10nId);
  if (l10nId) {
    gSiteInput.inputEl.setAttribute("aria-invalid", "true");
    document.l10n.setAttributes(gSiteError, l10nId);
    document.l10n
      .translateElements([gSiteError])
      .catch(console.error)
      .then(() => window.resizeDialog?.());
    return;
  }
  gSiteInput.inputEl.removeAttribute("aria-invalid");
  gSiteError.removeAttribute("data-l10n-id");
  gSiteError.textContent = "";
  window.resizeDialog?.();
}

function updateSubdomainsCheckbox() {
  let site = siteFromInput(gSiteInput.value);
  let allowed =
    !site || ContextualIdentityService.siteCanIncludeSubdomains(site);
  gSubdomainsCheckbox.disabled = !allowed;
  gSubdomainsCheckbox.checked = allowed && gIncludeSubdomains;
}

function buildForm() {
  gSiteInput = document.createElement("moz-input-text");
  document.l10n.setAttributes(gSiteInput, "containers-site-label");

  gSiteError = document.createElement("div");
  gSiteError.id = "siteContainerError";
  gSiteError.className = "site-container-error";
  gSiteError.setAttribute("role", "alert");

  let siteField = document.createElement("div");
  siteField.className = "site-container-field";
  siteField.append(gSiteInput, gSiteError);

  gSubdomainsCheckbox = document.createElement("moz-checkbox");
  gSubdomainsCheckbox.id = "siteContainerIncludeSubdomains";
  gSubdomainsCheckbox.checked = gIncludeSubdomains;
  document.l10n.setAttributes(
    gSubdomainsCheckbox,
    "containers-site-include-subdomains"
  );

  gContainerSelect = document.createElement("container-select");
  document.l10n.setAttributes(
    gContainerSelect,
    "containers-site-container-label"
  );
  gContainerSelect.append(
    ...containerOptions().map(attrs => {
      let option = document.createElement("moz-option");
      for (let [name, value] of Object.entries(attrs)) {
        option.setAttribute(name, value);
      }
      return option;
    })
  );

  if (gEditedAssociation) {
    gSiteInput.value = Cc["@mozilla.org/network/idn-service;1"]
      .getService(Ci.nsIIDNService)
      .domainToDisplay(gEditedAssociation.site);
    gContainerSelect.value = String(gEditedAssociation.userContextId);
  }

  document
    .getElementById("siteContainerForm")
    .append(siteField, gSubdomainsCheckbox, gContainerSelect);
  updateSubdomainsCheckbox();
}

window.addEventListener("DOMContentLoaded", async () => {
  buildForm();

  let acceptButton = document.querySelector("dialog").getButton("accept");
  acceptButton.disabled = !gSiteInput.value.trim();
  gSiteInput.addEventListener("input", () => {
    acceptButton.disabled = !gSiteInput.value.trim();
    setSiteError(null);
    updateSubdomainsCheckbox();
  });

  gSubdomainsCheckbox.addEventListener("change", () => {
    gIncludeSubdomains = gSubdomainsCheckbox.checked;
  });

  document.addEventListener("dialogaccept", event => {
    let site = siteFromInput(gSiteInput.value);
    if (!site) {
      event.preventDefault();
      setSiteError("containers-site-invalid-error2");
      gSiteInput.focus();
      return;
    }

    let renamed = site !== gEditedAssociation?.site;
    if (renamed && ContextualIdentityService.getSiteAssociation(site)) {
      event.preventDefault();
      setSiteError("containers-site-duplicate-error");
      gSiteInput.focus();
      return;
    }

    ContextualIdentityService.setSiteAssociation(
      site,
      parseInt(gContainerSelect.value, 10),
      gSubdomainsCheckbox.checked
    );

    if (gEditedAssociation && renamed) {
      ContextualIdentityService.removeSiteAssociation(gEditedAssociation.site);
    }
  });

  await gSiteInput.updateComplete;
  gSiteInput.focus();
});
