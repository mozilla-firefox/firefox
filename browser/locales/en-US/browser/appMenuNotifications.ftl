# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### These notifications can appear while the user is typing. For their access keys,
### avoid the letters your locale uses for the menubar (menubar.ftl), the find bar
### (findbar.ftl) and location-open-shortcut-alt (browserSets.ftl), so those
### shortcuts can't press a notification button by accident.

appmenu-update-available2 =
    .label = Update available
    .buttonlabel = Download
    .buttonaccesskey = o
    .secondarybuttonlabel = Dismiss
    .secondarybuttonaccesskey = m
appmenu-update-available-message2 = Download the latest version of { -brand-shorter-name }.
appmenu-update-manual2 =
    .label = Update available
    .buttonlabel = Download
    .buttonaccesskey = o
    .secondarybuttonlabel = Dismiss
    .secondarybuttonaccesskey = m
appmenu-update-manual-message2 = { -brand-shorter-name } couldn’t update automatically. Download the new version — you won’t lose saved information or customizations.
appmenu-update-unsupported2 =
    .label = Unable to update
    .buttonlabel = Learn more
    .buttonaccesskey = r
    .secondarybuttonlabel = Dismiss
    .secondarybuttonaccesskey = m
appmenu-update-unsupported-message2 = Your operating system isn’t compatible with the latest version of { -brand-shorter-name }.
appmenu-update-restart2 =
    .label = Update available
    .buttonlabel = Update and restart
    .buttonaccesskey = U
    .secondarybuttonlabel = Dismiss
    .secondarybuttonaccesskey = m
appmenu-update-restart-message2 = Get the latest version of { -brand-shorter-name }. Open tabs and windows will be restored.
appmenu-update-other-instance =
    .label = { -brand-shorter-name } is unable to automatically update to the latest version.
    .buttonlabel = Update { -brand-shorter-name } anyway
    .buttonaccesskey = U
    .secondarybuttonlabel = Not Now
    .secondarybuttonaccesskey = N
appmenu-update-other-instance-message = A new { -brand-shorter-name } update is available, but it can’t be installed because another copy of { -brand-shorter-name } is running. Close it to continue the update, or choose to update anyway (the other copy may not work correctly until you restart it).

appmenu-theme-installed =
    .secondarybuttonlabel = Undo
    .secondarybuttonaccesskey = U
appmenu-addon-post-install-message3 = Manage your add-ons and themes through the application menu.

# This string is used in the confirmation popup displayed after an extension
# has been installed, when the data collection feature is enabled.
appmenu-addon-post-install-message-with-data-collection = Update permissions and data preferences any time in the <a data-l10n-name="settings-link">extension settings</a>.
appmenu-addon-post-install-pin-toolbarbutton-checkbox =
    .label = Pin extension to toolbar
    .accesskey = P

appmenu-new-tab-controlled-changes =
    .label = Your new tab has changed.
    .buttonlabel = Keep Changes
    .buttonaccesskey = K
    .secondarybuttonlabel = Manage New Tabs
    .secondarybuttonaccesskey = M
appmenu-homepage-controlled-changes =
    .label = Your homepage has changed.
    .buttonlabel = Keep Changes
    .buttonaccesskey = K
    .secondarybuttonlabel = Manage Homepage
    .secondarybuttonaccesskey = M
appmenu-tab-hide-controlled =
    .label = Access Your Hidden Tabs
    .buttonlabel = Keep Tabs Hidden
    .buttonaccesskey = K
    .secondarybuttonlabel = Disable Extension
    .secondarybuttonaccesskey = x

## Descriptions of the doorhangers shown when an extension changes a setting.
## The <img data-l10n-name="addon-icon"/> element is the icon of the extension.
## Variables:
##   $addonName (String): name of the extension.

appmenu-new-tab-controlled-message = An extension, <img data-l10n-name="addon-icon"/> { $addonName }, changed the page you see when you open a new tab.
appmenu-homepage-controlled-message = An extension, <img data-l10n-name="addon-icon"/> { $addonName }, changed what you see when you open your homepage and new windows.
# The <img data-l10n-name="all-tabs-icon"/> element is the icon of the all tabs button.
appmenu-tab-hide-controlled-message = An extension, <img data-l10n-name="addon-icon"/> { $addonName }, is hiding some of your tabs. You can still access all of your tabs from <img data-l10n-name="all-tabs-icon"/>.
