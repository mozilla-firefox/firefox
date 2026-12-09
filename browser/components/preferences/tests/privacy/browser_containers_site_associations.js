/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const DIALOG_URL =
  "chrome://browser/content/preferences/dialogs/siteContainer.xhtml";

registerCleanupFunction(() => ContextualIdentityService.resetDefault());

async function openContainersPane() {
  await openPreferencesViaOpenPreferencesAPI("containers", { leaveOpen: true });
  return gBrowser.contentWindow;
}

async function getList(win) {
  let control = await settingControlRenders("site-containers-list", win);
  await control.controlEl.updateComplete;
  return control;
}

function getRow(control, site) {
  return control.querySelector(`moz-box-item[value="${site}"]`);
}

function getRenderedSites(control) {
  return Array.from(control.querySelectorAll("moz-box-item")).map(item =>
    item.getAttribute("value")
  );
}

async function addAssociation(site, userContextId) {
  let changed = TestUtils.topicObserved(
    "contextual-identity-site-association-changed"
  );
  ContextualIdentityService.setSiteAssociation(site, userContextId);
  await changed;
}

add_task(async function test_hidden_without_pref() {
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.containers.switchDuringNavigation.enabled", false]],
  });

  let win = await openContainersPane();
  let addButton = await settingControlRenders(
    "site-containers-add-button",
    win
  );

  Assert.ok(
    addButton.hidden,
    "The site-specific containers card is hidden while the feature is off"
  );

  await BrowserTestUtils.removeTab(gBrowser.selectedTab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_idn_site_is_shown_decoded() {
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.containers.switchDuringNavigation.enabled", true]],
  });

  let [personal] = ContextualIdentityService.getPublicUserContextIds();
  await addAssociation("b\u00FCcher.example", personal);

  let win = await openContainersPane();
  let control = await getList(win);
  let row = getRow(control, "xn--bcher-kva.example");

  Assert.ok(
    row,
    "The row is keyed on the host the association is stored under"
  );
  Assert.equal(
    row.getAttribute("label"),
    "b\u00FCcher.example",
    "An IDN host is shown decoded, not in punycode"
  );
  for (let action of ["edit", "remove"]) {
    let button = row.querySelector(`moz-button[action=${action}]`);
    Assert.deepEqual(
      win.document.l10n.getAttributes(button).args,
      { site: "bücher.example" },
      `The ${action} button names the site it acts on`
    );
  }

  ContextualIdentityService.removeSiteAssociation("xn--bcher-kva.example");
  await BrowserTestUtils.removeTab(gBrowser.selectedTab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_row_shows_container_and_subdomains() {
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.containers.switchDuringNavigation.enabled", true]],
  });

  let [personal, work] = ContextualIdentityService.getPublicUserContextIds();
  ContextualIdentityService.setSiteAssociation("example.com", personal, true);
  await addAssociation("example.org", work);

  let win = await openContainersPane();
  let control = await getList(win);

  let withSubdomains = await win.document.l10n.formatValue(
    "containers-site-row-with-subdomains"
  );

  for (let [site, userContextId, description] of [
    ["example.com", personal, withSubdomains],
    ["example.org", work, null],
  ]) {
    let row = getRow(control, site);
    Assert.equal(
      row.getAttribute("description"),
      description,
      `The row of ${site} says whether its subdomains are included`
    );
    Assert.ok(
      !row.querySelector("container-select, moz-checkbox"),
      `The row of ${site} cannot be edited in place`
    );
    let badge = row.querySelector("moz-badge");
    Assert.equal(
      badge.label,
      ContextualIdentityService.getUserContextLabel(userContextId),
      `The row of ${site} names its container`
    );
    Assert.ok(
      badge.classList.contains(
        `identity-color-${ContextualIdentityService.getPublicIdentityFromId(userContextId).color}`
      ),
      `The badge of ${site} carries the color of its container`
    );
  }

  ContextualIdentityService.removeSiteAssociation("example.com");
  ContextualIdentityService.removeSiteAssociation("example.org");
  await BrowserTestUtils.removeTab(gBrowser.selectedTab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_long_container_name_keeps_site_actions_visible() {
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.containers.switchDuringNavigation.enabled", true]],
  });

  let [personal] = ContextualIdentityService.getPublicUserContextIds();
  let { userContextId } = ContextualIdentityService.create(
    "W".repeat(200),
    "briefcase",
    "blue"
  );
  let sites = ["example.com", "example.org"];
  await addAssociation(sites[0], personal);
  await addAssociation(sites[1], userContextId);

  let win = await openContainersPane();
  let control = await getList(win);
  for (let site of sites) {
    let row = getRow(control, site);
    for (let action of ["edit", "remove"]) {
      let button = row.querySelector(`moz-button[action=${action}]`);
      let { left, right, width } = button.getBoundingClientRect();
      Assert.greater(width, 0, `${action} has a visible box for ${site}`);
      Assert.greaterOrEqual(
        left,
        0,
        `${action} starts in the viewport for ${site}`
      );
      Assert.lessOrEqual(
        right,
        win.innerWidth,
        `${action} ends in the viewport for ${site}`
      );
    }
  }

  ContextualIdentityService.removeSiteAssociation(sites[0]);
  ContextualIdentityService.remove(userContextId);
  await BrowserTestUtils.removeTab(gBrowser.selectedTab);
  await SpecialPowers.popPrefEnv();
});

async function openEditDialog(win, control, site) {
  let dialogPromise = promiseLoadSubDialog(DIALOG_URL);
  synthesizeClick(
    getRow(control, site).querySelector("moz-button[action=edit]")
  );
  let dialogWin = await dialogPromise;
  let dialogDoc = dialogWin.document;
  await dialogDoc.querySelector("moz-input-text").updateComplete;
  return {
    dialogWin,
    dialogDoc,
    siteInput: dialogDoc.querySelector("moz-input-text"),
    subdomains: dialogDoc.getElementById("siteContainerIncludeSubdomains"),
    select: dialogDoc.querySelector("container-select"),
    acceptButton: dialogDoc.querySelector("dialog").getButton("accept"),
  };
}

function setDialogSite({ dialogWin, siteInput }, value) {
  siteInput.value = value;
  SpecialPowers.dispatchEvent(
    dialogWin,
    siteInput,
    new dialogWin.InputEvent("input", { data: value, bubbles: true })
  );
}

async function acceptDialog(win, { acceptButton }) {
  let dialogClosed = BrowserTestUtils.waitForEvent(
    win.gSubDialog._dialogStack,
    "dialogclose"
  );
  synthesizeClick(acceptButton);
  await dialogClosed;
}

add_task(async function test_edit_dialog() {
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.containers.switchDuringNavigation.enabled", true]],
  });

  let [personal, work] = ContextualIdentityService.getPublicUserContextIds();
  ContextualIdentityService.setSiteAssociation("example.com", personal, true);
  await addAssociation("example.org", work);
  await addAssociation("192.168.0.1", work);

  let win = await openContainersPane();
  let control = await getList(win);

  let dialog = await openEditDialog(win, control, "example.com");
  Assert.equal(
    dialog.dialogDoc.documentElement.getAttribute("data-l10n-id"),
    "containers-site-window-edit",
    "The dialog is titled for editing"
  );
  Assert.equal(dialog.siteInput.value, "example.com", "The site is filled in");
  Assert.ok(
    dialog.subdomains.checked && !dialog.subdomains.disabled,
    "The subdomains checkbox reflects the association"
  );
  Assert.equal(
    dialog.select.value,
    String(personal),
    "The container of the association is selected"
  );
  Assert.ok(!dialog.acceptButton.disabled, "The dialog can be saved as is");

  synthesizeClick(dialog.subdomains);
  dialog.select.value = String(work);
  let changed = TestUtils.topicObserved(
    "contextual-identity-site-association-changed"
  );
  await acceptDialog(win, dialog);
  await changed;

  Assert.equal(
    ContextualIdentityService.getSiteAssociation("example.com"),
    work,
    "Saving rebinds the site to the chosen container"
  );
  Assert.equal(
    ContextualIdentityService.containerForNavigation(
      Services.io.newURI("https://www.example.com/"),
      0
    ),
    0,
    "Saving stops covering the subdomains"
  );

  dialog = await openEditDialog(win, control, "192.168.0.1");
  Assert.ok(
    dialog.subdomains.disabled && !dialog.subdomains.checked,
    "An IP address cannot include subdomains"
  );
  let dialogClosed = BrowserTestUtils.waitForEvent(
    win.gSubDialog._dialogStack,
    "dialogclose"
  );
  dialog.dialogDoc.querySelector("dialog").cancelDialog();
  await dialogClosed;

  dialog = await openEditDialog(win, control, "example.com");
  setDialogSite(dialog, "example.org");
  synthesizeClick(dialog.acceptButton);
  Assert.equal(
    dialog.dialogDoc
      .getElementById("siteContainerError")
      .getAttribute("data-l10n-id"),
    "containers-site-duplicate-error",
    "Renaming to another associated site reports a duplicate"
  );

  setDialogSite(dialog, "example.net");
  await acceptDialog(win, dialog);
  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true, attributes: true },
    () =>
      getRenderedSites(control).includes("example.net") &&
      !getRenderedSites(control).includes("example.com")
  );

  Assert.equal(
    ContextualIdentityService.getSiteAssociation("example.com"),
    0,
    "Renaming drops the previous site"
  );
  Assert.equal(
    ContextualIdentityService.getSiteAssociation("example.net"),
    work,
    "Renaming binds the new site to the chosen container"
  );

  for (let site of ["example.net", "example.org", "192.168.0.1"]) {
    ContextualIdentityService.removeSiteAssociation(site);
  }
  await BrowserTestUtils.removeTab(gBrowser.selectedTab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_list_and_dialog() {
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.containers.switchDuringNavigation.enabled", true]],
  });

  let [personal, work] = ContextualIdentityService.getPublicUserContextIds();
  await addAssociation("example.com", work);

  let win = await openContainersPane();
  let control = await getList(win);

  Assert.deepEqual(
    getRenderedSites(control),
    ["example.com"],
    "The associated site is listed"
  );

  let dialogPromise = promiseLoadSubDialog(DIALOG_URL);
  synthesizeClick(win.document.getElementById("site-containers-add-button"));
  let dialogWin = await dialogPromise;
  let dialogDoc = dialogWin.document;

  let siteInput = dialogDoc.querySelector("moz-input-text");
  let acceptButton = dialogDoc.querySelector("dialog").getButton("accept");

  Assert.ok(acceptButton.disabled, "The dialog opens with the button disabled");

  let dialogSelect = dialogDoc.querySelector("container-select");
  Assert.equal(
    dialogSelect.value,
    String(personal),
    "The dialog offers the first container"
  );

  let setSite = value => {
    siteInput.value = value;
    SpecialPowers.dispatchEvent(
      dialogWin,
      siteInput,
      new dialogWin.InputEvent("input", { data: value, bubbles: true })
    );
  };

  setSite("not a host");
  Assert.ok(!acceptButton.disabled, "A non-blank value enables the button");

  setSite("   ");
  Assert.ok(acceptButton.disabled, "A blank value disables the button");

  let errorLabel = dialogDoc.getElementById("siteContainerError");
  let errorId = () => errorLabel.getAttribute("data-l10n-id");

  let submitAndGetError = value => {
    setSite(value);
    Assert.equal(errorId(), null, "Typing clears the previous error");
    acceptButton.click();
    return errorId();
  };

  Assert.equal(
    submitAndGetError("not a host"),
    "containers-site-invalid-error2",
    "Saving a value that is not a host reports an invalid website"
  );
  Assert.ok(
    siteInput.hasAttribute("invalid"),
    "The website field is marked invalid"
  );

  Assert.equal(
    submitAndGetError("file:///tmp/index.html"),
    "containers-site-invalid-error2",
    "Saving a URL that is neither http nor https reports an invalid website"
  );

  Assert.equal(
    submitAndGetError("example.com"),
    "containers-site-duplicate-error",
    "Saving an already associated site reports a duplicate"
  );

  for (let site of [
    "https://example.com/path",
    // eslint-disable-next-line sdl/no-insecure-url
    "http://example.com/path",
    "https://example.com/?query",
    "https://example.com/#fragment",
    "https://example.com:8080",
    "https://user@example.com",
    "https://user:password@example.com",
  ]) {
    Assert.equal(
      submitAndGetError(site),
      "containers-site-invalid-error2",
      `Saving ${site} reports an invalid website`
    );
  }

  Assert.equal(
    submitAndGetError("https://example.com/"),
    "containers-site-duplicate-error",
    "An https origin is reduced to its host"
  );

  Assert.equal(
    // eslint-disable-next-line sdl/no-insecure-url
    submitAndGetError("http://example.com"),
    "containers-site-duplicate-error",
    "An http origin is reduced to its host"
  );

  let subdomains = dialogDoc.getElementById("siteContainerIncludeSubdomains");
  let [subdomainsMessage] = await dialogDoc.l10n.formatMessages([
    "containers-site-include-subdomains",
  ]);
  await TestUtils.waitForCondition(
    () => subdomains.description,
    "The subdomains checkbox is translated"
  );
  Assert.equal(
    subdomains.description,
    subdomainsMessage.attributes.find(({ name }) => name == "description")
      .value,
    "The subdomains checkbox shows an example subdomain"
  );

  setSite("192.168.0.1");
  Assert.ok(
    subdomains.disabled && !subdomains.checked,
    "An IP address cannot include subdomains"
  );

  setSite("https://mozilla.org");
  Assert.ok(
    !siteInput.hasAttribute("invalid"),
    "Typing clears the invalid state of the website field"
  );
  Assert.ok(
    !subdomains.disabled && subdomains.checked,
    "Subdomains are included by default"
  );

  dialogSelect.value = String(work);

  let dialogClosed = BrowserTestUtils.waitForEvent(
    win.gSubDialog._dialogStack,
    "dialogclose"
  );
  acceptButton.click();
  await dialogClosed;

  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true, attributes: true },
    () => getRenderedSites(control).includes("mozilla.org")
  );

  Assert.equal(
    ContextualIdentityService.getSiteAssociation("mozilla.org"),
    work,
    "The dialog binds the host of the given origin to the chosen container"
  );
  Assert.equal(
    ContextualIdentityService.containerForNavigation(
      Services.io.newURI("https://www.mozilla.org/"),
      0
    ),
    work,
    "The association covers the subdomains"
  );

  synthesizeClick(
    getRow(control, "mozilla.org").querySelector("moz-button[action=remove]")
  );

  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true, attributes: true },
    () => !getRenderedSites(control).includes("mozilla.org")
  );

  Assert.equal(
    ContextualIdentityService.getSiteAssociation("mozilla.org"),
    0,
    "The delete button drops the association"
  );

  ContextualIdentityService.remove(work);

  await BrowserTestUtils.waitForMutationCondition(
    control,
    { childList: true, subtree: true, attributes: true },
    () => !getRenderedSites(control).length
  );

  Assert.equal(
    ContextualIdentityService.getSiteAssociation("example.com"),
    0,
    "Removing a container drops the sites bound to it"
  );

  await BrowserTestUtils.removeTab(gBrowser.selectedTab);
  await SpecialPowers.popPrefEnv();
});
