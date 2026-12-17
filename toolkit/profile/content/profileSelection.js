/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);
const { canDeleteProfile, deleteSharedProfilesStore } =
  ChromeUtils.importESModule(
    "moz-src:///toolkit/profile/ProfilesDatastoreService.sys.mjs"
  );

const C = Cc;
const I = Ci;

const ToolkitProfileService = "@mozilla.org/toolkit/profile-service;1";

var gDialogParams;
var gProfileService;
var gNeedsFlush = false;
var gRenameInProgress = false;

function getFluentStrings(...ids) {
  return document.l10n.formatValues(ids.map(id => ({ id })));
}

function setProfileItemTooltip(listitem, profile, name = profile.name) {
  document.l10n.setAttributes(listitem, "profile-selection-list-item", {
    name,
    path: profile.rootDir.path,
  });
}

function startup() {
  try {
    gDialogParams = window.arguments[0].QueryInterface(I.nsIDialogParamBlock);
    gDialogParams.SetNumberStrings(0);
    gDialogParams.SetInt(2, 0);

    gProfileService = C[ToolkitProfileService].getService(
      I.nsIToolkitProfileService
    );

    document.getElementById("profileWindow").centerWindowOnScreen();

    var profilesElement = document.getElementById("profiles");

    for (let profile of gProfileService.profiles.entries(I.nsIToolkitProfile)) {
      var listitem = profilesElement.appendItem(profile.name, "");
      setProfileItemTooltip(listitem, profile);
      listitem.profile = profile;
      try {
        if (profile === gProfileService.defaultProfile) {
          setTimeout(
            function (a) {
              profilesElement.ensureElementIsVisible(a);
              profilesElement.selectItem(a);
            },
            0,
            listitem
          );
        }
      } catch (e) {}
    }

    var autoSelectLastProfile = document.getElementById(
      "autoSelectLastProfile"
    );
    autoSelectLastProfile.checked = gProfileService.startWithLastProfile;
    profilesElement.focus();
  } catch (e) {
    window.close();
    throw e;
  }

  document.addEventListener("dialogaccept", dialogClosing);
  document.addEventListener("dialogcancel", dialogClosing);
  document
    .getElementById("newbutton")
    .addEventListener("command", CreateProfileWizard);
  document
    .getElementById("renbutton")
    .addEventListener("command", RenameProfile);
  document
    .getElementById("delbutton")
    .addEventListener("command", ConfirmDelete);
  document
    .getElementById("profiles")
    .addEventListener("dblclick", event => onProfilesDblClick(event));
  document
    .getElementById("profiles")
    .addEventListener("keypress", event => onProfilesKey(event));
}

function dialogClosing(event) {
  // We want to handle closing the dialog ourselves once the async operation has
  // completed. Note that this means the `dialogclosing` event is not dispatched
  // but we don't use that anyway.
  event.preventDefault();

  let promise = event.type == "dialogaccept" ? acceptDialog() : exitDialog();
  promise
    .then(shouldClose => {
      if (shouldClose === false) {
        return;
      }

      window.close();
    })
    .catch(e => {
      console.error(e);
      window.close();
    });
}

async function flush(cancelled) {
  updateStartupPrefs();

  gDialogParams.SetInt(
    1,
    document.getElementById("offlineState").checked ? 1 : 0
  );

  if (gNeedsFlush) {
    try {
      await gProfileService.asyncFlush();
    } catch (e) {
      let [title, restartButton, exitButton, message] = await getFluentStrings(
        "profile-selection-flush-failed-title",
        "profile-selection-flush-failed-restart-button",
        "profile-selection-flush-failed-exit-button",
        e.result == undefined
          ? "profile-selection-conflict-message"
          : "profile-selection-flush-failed-message"
      );

      const PS = Ci.nsIPromptService;
      let result = Services.prompt.confirmEx(
        window,
        title,
        message,
        PS.BUTTON_POS_0 * PS.BUTTON_TITLE_IS_STRING +
          PS.BUTTON_POS_1 * PS.BUTTON_TITLE_IS_STRING,
        restartButton,
        exitButton,
        null,
        null,
        {}
      );

      gDialogParams.SetInt(
        0,
        result == 0
          ? Ci.nsIToolkitProfileService.restart
          : Ci.nsIToolkitProfileService.exit
      );
      return;
    }
    gNeedsFlush = false;
  }

  gDialogParams.SetInt(
    0,
    cancelled
      ? Ci.nsIToolkitProfileService.exit
      : Ci.nsIToolkitProfileService.launchWithProfile
  );
}

async function acceptDialog() {
  var profilesElement = document.getElementById("profiles");
  var selectedProfile = profilesElement.selectedItem;
  if (!selectedProfile) {
    let [title, msg] = await getFluentStrings(
      "profile-selection-no-profile-selected-title",
      "profile-selection-no-profile-selected-message"
    );
    Services.prompt.alert(window, title, msg);

    return false;
  }

  gDialogParams.objects.insertElementAt(selectedProfile.profile.rootDir, 0);
  gDialogParams.objects.insertElementAt(selectedProfile.profile.localDir, 1);

  if (gProfileService.defaultProfile != selectedProfile.profile) {
    try {
      gProfileService.defaultProfile = selectedProfile.profile;
      gNeedsFlush = true;
    } catch (e) {
      // This can happen on dev-edition. We'll still restart with the selected
      // profile based on the lock's directories.
    }
  }

  await flush(false);
  return true;
}

async function exitDialog() {
  await flush(true);
}

function updateStartupPrefs() {
  var autoSelectLastProfile = document.getElementById("autoSelectLastProfile");
  if (gProfileService.startWithLastProfile != autoSelectLastProfile.checked) {
    gProfileService.startWithLastProfile = autoSelectLastProfile.checked;
    gNeedsFlush = true;
  }
}

// handle key event on listboxes
function onProfilesKey(aEvent) {
  switch (aEvent.keyCode) {
    case KeyEvent.DOM_VK_BACK_SPACE:
      if (AppConstants.platform != "macosx") {
        break;
      }
    // fall through
    case KeyEvent.DOM_VK_DELETE:
      ConfirmDelete();
      break;
    case KeyEvent.DOM_VK_F2:
      RenameProfile();
      break;
  }
}

function onProfilesDblClick(aEvent) {
  if (aEvent.target.closest("richlistitem")) {
    document.getElementById("profileWindow").acceptDialog();
  }
}

// invoke the createProfile Wizard
function CreateProfileWizard() {
  window.openDialog(
    "chrome://mozapps/content/profile/createProfileWizard.xhtml",
    "",
    "centerscreen,chrome,modal,titlebar",
    gProfileService,
    { CreateProfile },
    "profile-manager"
  );
}

/**
 * Called from createProfileWizard to update the display.
 */
function CreateProfile(aProfile) {
  var profilesElement = document.getElementById("profiles");

  var listitem = profilesElement.appendItem(aProfile.name, "");
  setProfileItemTooltip(listitem, aProfile);
  listitem.profile = aProfile;

  profilesElement.ensureElementIsVisible(listitem);
  profilesElement.selectItem(listitem);

  gNeedsFlush = true;
}

// rename the selected profile
async function RenameProfile() {
  if (gRenameInProgress) {
    return false;
  }
  gRenameInProgress = true;
  try {
    return await renameSelectedProfile();
  } finally {
    gRenameInProgress = false;
  }
}

async function renameSelectedProfile() {
  var profilesElement = document.getElementById("profiles");
  var selectedItem = profilesElement.selectedItem;
  if (!selectedItem) {
    return false;
  }

  var selectedProfile = selectedItem.profile;

  var oldName = selectedProfile.name;
  var newName = { value: oldName };

  var [dialogTitle, msg] = await document.l10n.formatValues([
    { id: "profile-selection-rename-title" },
    { id: "profile-selection-rename-prompt", args: { name: oldName } },
  ]);

  // The selection or the profile may have changed while formatting strings.
  if (
    profilesElement.selectedItem != selectedItem ||
    selectedProfile.name != oldName
  ) {
    return false;
  }

  if (
    Services.prompt.prompt(window, dialogTitle, msg, newName, null, {
      value: 0,
    })
  ) {
    newName = newName.value;

    // User hasn't changed the profile name. Treat as if cancel was pressed.
    if (newName == oldName) {
      return false;
    }

    try {
      selectedProfile.name = newName;
      gNeedsFlush = true;
    } catch (e) {
      let [alTitle, alMsg] = await document.l10n.formatValues([
        { id: "profile-selection-invalid-name-title" },
        {
          id: "profile-selection-invalid-name-message",
          args: { name: newName },
        },
      ]);
      Services.prompt.alert(window, alTitle, alMsg);
      return false;
    }

    selectedItem.firstChild.setAttribute("value", newName);
    setProfileItemTooltip(selectedItem, selectedProfile, newName);

    return true;
  }

  return false;
}

async function ConfirmDelete() {
  var profileList = document.getElementById("profiles");

  var selectedItem = profileList.selectedItem;
  if (!selectedItem) {
    return false;
  }

  var selectedProfile = selectedItem.profile;
  var deleteFiles = false;

  if (selectedProfile.rootDir.exists()) {
    if (!(await canDeleteProfile(selectedProfile))) {
      let [title, msg] = await getFluentStrings(
        "profile-has-selectable-profiles-title",
        "profile-has-selectable-profiles-message"
      );
      Services.prompt.alert(window, title, msg);

      return false;
    }

    let [dialogTitle, dialogText, dontDeleteFilesButton, deleteFilesButton] =
      await document.l10n.formatValues([
        { id: "profile-selection-delete-title" },
        {
          id: "profile-selection-delete-message",
          args: { path: selectedProfile.rootDir.path },
        },
        { id: "profile-selection-dont-delete-files-button" },
        { id: "profile-selection-delete-files-button" },
      ]);

    var buttonPressed = Services.prompt.confirmEx(
      window,
      dialogTitle,
      dialogText,
      Services.prompt.BUTTON_TITLE_IS_STRING * Services.prompt.BUTTON_POS_0 +
        Services.prompt.BUTTON_TITLE_CANCEL * Services.prompt.BUTTON_POS_1 +
        Services.prompt.BUTTON_TITLE_IS_STRING * Services.prompt.BUTTON_POS_2,
      dontDeleteFilesButton,
      null,
      deleteFilesButton,
      null,
      { value: 0 }
    );
    if (buttonPressed == 1) {
      return false;
    }

    if (buttonPressed == 2) {
      deleteFiles = true;
    }
  }

  let { storeID } = selectedProfile;

  if (AppConstants.MOZ_PUSH_NOTIFICATION_HELPER) {
    // The helper has to be stopped before the profile directory is removed
    const { PushNotificationHelper } = ChromeUtils.importESModule(
      "resource://gre/modules/PushNotificationHelper.sys.mjs"
    );
    await PushNotificationHelper.stopForProfile(selectedProfile.rootDir.path);
  }

  try {
    selectedProfile.remove(deleteFiles);
    gNeedsFlush = true;
  } catch (e) {
    let [title, msg] = await getFluentStrings(
      "profile-selection-deletion-failed-title",
      "profile-selection-deletion-failed-message"
    );
    Services.prompt.alert(window, title, msg);

    return true;
  }

  if (deleteFiles && storeID) {
    await deleteSharedProfilesStore(storeID);
  }

  profileList.removeChild(selectedItem);
  if (profileList.firstChild != undefined) {
    profileList.selectItem(profileList.firstChild);
  }

  return true;
}

window.addEventListener("load", startup);
