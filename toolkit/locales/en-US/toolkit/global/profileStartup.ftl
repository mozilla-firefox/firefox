# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Prompts displayed at startup when the application is already running with
## the same profile, but is not responding to commands.

# Used as the title of the prompt, and as the label of the button closing
# the running copy of the application.
profile-locked-title = Close { -brand-product-name }
# Displayed when the running copy of the application can’t be closed
# automatically.
profile-locked-message =
  { PLATFORM() ->
    [macos] A copy of { -brand-product-name } is already open. Only one copy of { -brand-product-name } can be open at a time.
   *[other] { -brand-product-name } is already running, but is not responding. To use { -brand-product-name }, you must first close the existing { -brand-product-name } process, restart your device, or use a different profile.
  }
# Displayed when the running copy of the application can be closed
# automatically.
profile-locked-unlocker-message =
  { PLATFORM() ->
    [macos] A copy of { -brand-product-name } is already open. The running copy of { -brand-product-name } will quit in order to open this one.
   *[other] { -brand-product-name } is already running, but is not responding. The old { -brand-product-name } process must be closed to open a new window.
  }

## Prompt displayed at startup when the profile can’t be found.

profile-missing-title = Profile Missing
profile-missing-message = Your { -brand-product-name } profile cannot be loaded. It may be missing or inaccessible.

## Prompts displayed at startup when the encryption state of the profile
## databases (database-at-rest encryption) doesn’t match the configuration
## of the application.

profile-encrypted-but-pref-off-title = Encrypted Profile
profile-encrypted-but-pref-off-message = Your { -brand-product-name } profile has encrypted databases, but this build of { -brand-product-name } is configured to open them unencrypted. To avoid corrupting the profile, { -brand-product-name } will not start. Enable database encryption in your settings or policy and try again.

profile-not-encrypted-but-pref-on-title = Profile Migration Required
profile-not-encrypted-but-pref-on-message = Your { -brand-product-name } profile contains unencrypted databases, but this build of { -brand-product-name } is configured to require encryption. { -brand-product-name } cannot migrate existing data automatically. Disable the encryption requirement or use a fresh profile to continue.

##

# Name of the folder created when refreshing the profile, used to store a
# backup of the old profile. This folder is placed in a location visible to
# users (e.g. their desktop).
profile-reset-backup-folder = Old { -brand-product-name } Data
