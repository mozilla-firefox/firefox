# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### Import Logins Autocomplete

## Variables:
##   $host (String) - Host name of the current site.

autocomplete-import-logins-chrome =
    <div data-l10n-name="line1">Import your login from Google Chrome</div>
    <div data-l10n-name="line2">for { $host } and other sites</div>
autocomplete-import-logins-chromium =
    <div data-l10n-name="line1">Import your login from Chromium</div>
    <div data-l10n-name="line2">for { $host } and other sites</div>
autocomplete-import-logins-chromium-edge =
    <div data-l10n-name="line1">Import your login from Microsoft Edge</div>
    <div data-l10n-name="line2">for { $host } and other sites</div>

##

autocomplete-import-learn-more = Learn more

# Shown in the dropdown of a login field on a page that is not secure (HTTP).
autocomplete-insecure-login-warning = This connection is not secure. Logins entered here could be compromised.

## Login autocomplete

# Fills a newly generated password into the password field.
autocomplete-use-generated-password = Use a Securely Generated Password
# Shown below the generated password.
autocomplete-generated-password-will-be-saved = { -brand-shorter-name } will save this password for this website.
# Shown below a saved login that belongs to the current website.
autocomplete-login-from-this-website = From this website
# Accessible label for the edit button of a saved login.
autocomplete-edit-login = Edit login
# Footer of the popup, opens the saved passwords.
autocomplete-manage-passwords = Manage Passwords

## Secondary actions shown on form autocomplete dropdown rows.
## Gated by the browser.autocomplete.removeRecords.enabled pref.

# Tooltip for the button that opens the edit/delete menu.
autocomplete-more-options = More options
# Accessible name for the button that opens the edit/delete menu. It names the
# row so screen reader users know which entry the menu belongs to.
# Variables:
#   $entry (String) - The dropdown row the actions apply to, such as a username, an address, or a payment method.
autocomplete-more-options-for-entry = More options for { $entry }

autocomplete-edit-password = Edit this password
autocomplete-delete-password = Delete this password

# Tooltip for the trash button on an address row.
autocomplete-delete-address = Delete this address
# Accessible name for the button. Names the address so screen reader
# users know which entry the button deletes.
# Variables:
#   $entry (String) - The saved address the button would delete.
autocomplete-delete-address-entry = Delete address { $entry }

# Tooltip for the trash button on a payment method row.
autocomplete-delete-payment-method = Delete this payment method
# Accessible name for the button. Names the payment method so screen reader
# users know which entry the button deletes.
# Variables:
#   $entry (String) - The saved payment method the button would delete.
autocomplete-delete-payment-method-entry = Delete payment method { $entry }

# Tooltip for the trash button on a form history entry.
autocomplete-delete-entry = Delete
# aria-label for the trash button on a form history entry.
# Variables:
#   $entry (String) - The text of the saved form history entry that would be deleted.
autocomplete-delete-form-history-entry2 = Delete { $entry } from form history

## Confirmation shown before a record is removed from the autocomplete dropdown.
## Gated by the browser.autocomplete.removeRecords.enabled pref.

autocomplete-delete-password-title = Delete password?
autocomplete-delete-address-title = Delete address?
autocomplete-delete-payment-method-title = Delete payment method?
autocomplete-remove-record-message = You cannot undo this action.
autocomplete-delete-record-button = Delete

## Device sign-in prompt shown before a password is removed from the autocomplete
## dropdown. The -win and -macosx variants are selected at runtime; other platforms
## do not support device sign-in and fall back to the Primary Password dialog.

autocomplete-remove-password-os-auth-dialog-message-win = To delete your password, enter your Windows login credentials. This helps protect the security of your accounts.
# The macOS strings are preceded by the operating system with "Firefox is trying to "
# and includes subtitle of "Enter password for the user "xxx" to allow this." These
# strings together will be presented by the operating system.
autocomplete-remove-password-os-auth-dialog-message-macosx = delete the saved password
autocomplete-remove-password-os-auth-dialog-caption = { -brand-full-name }
