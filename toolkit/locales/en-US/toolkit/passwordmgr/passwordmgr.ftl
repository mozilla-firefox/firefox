# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Save and update password doorhanger

# Variables
#   $host (String) - Hostname for which the password is saved for.
password-manager-save-password-message = Save password for { $host }?
password-manager-save-password-button-deny =
    .label = Not now
    .accesskey = N
password-manager-save-password-button-allow =
    .label = Save
    .accesskey = S
password-manager-save-password-button-never =
    .label = Never save
    .accesskey = e

# Variables
#   $host (String) - Hostname for which the password is updated for.
password-manager-update-password-message = Update password for { $host }?
password-manager-update-password-button-delete =
    .label = Remove saved password
    .accesskey = R
password-manager-update-login-add-username = Add username to saved password?
password-manager-password-password-button-allow =
    .label = Update
    .accesskey = U

primary-password-prompt-message = Please enter your Primary Password.

# This is displayed in place of the username when it is missing.
password-manager-no-username-placeholder = No username
password-manager-confirm-password-change = Confirm Password Change
password-manager-select-username = Select which login to update:

# Shown in the autocomplete popup and context menu for a login without a
# username, or whose username is shared by several logins.
# Variables:
#   $username (String) - The username, or the text of password-manager-no-username-placeholder.
#   $date (Date) - When the password was last changed.
password-manager-login-with-date = { $username } ({ DATETIME($date, dateStyle: "medium") })
