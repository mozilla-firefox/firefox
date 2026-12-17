# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

create-profile-window2 =
  .title = Create Profile Wizard
  .style = min-width: 45em; min-height: 32em;

## First wizard page

create-profile-first-page-header2 =
  { PLATFORM() ->
    [macos] Introduction
   *[other] Welcome to the { create-profile-window2.title }
  }

profile-creation-explanation-1 = { -brand-short-name } stores information about your settings and preferences in your personal profile.

profile-creation-explanation-2 = If you are sharing this copy of { -brand-short-name } with other users, you can use profiles to keep each user’s information separate. To do this, each user should create his or her own profile.

profile-creation-explanation-3 = If you are the only person using this copy of { -brand-short-name }, you must have at least one profile. If you would like, you can create multiple profiles for yourself to store different sets of settings and preferences. For example, you may want to have separate profiles for business and personal use.

profile-creation-explanation-4 =
  { PLATFORM() ->
    [macos] To begin creating your profile, click Continue.
   *[other] To begin creating your profile, click Next.
  }

## Second wizard page

create-profile-last-page-header2 =
  { PLATFORM() ->
    [macos] Conclusion
   *[other] Completing the { create-profile-window2.title }
  }

profile-creation-intro = If you create several profiles you can tell them apart by the profile names. You may use the name provided here or use one of your own.

profile-prompt = Enter new profile name:
  .accesskey = E

profile-default-name =
  .value = Default User

profile-directory-explanation = Your user settings, preferences and other user-related data will be stored in:

create-profile-choose-folder =
  .label = Choose Folder…
  .accesskey = C

create-profile-use-default =
  .label = Use Default Folder
  .accesskey = U

# Title of the file picker used to select the folder for the new profile.
create-profile-choose-folder-title = Choose Profile Folder

## Messages displayed at the bottom of the second wizard page, either to
## complete the process or to report an invalid profile name.

create-profile-finish-text =
  { PLATFORM() ->
    [macos] Click Done to create this new profile.
   *[other] Click Finish to create this new profile.
  }

create-profile-name-empty = An empty profile name is not allowed.
# Variables:
#   $character (String) - Character that can’t be used in profile names.
create-profile-name-invalid-character = The character “{ $character }” is not allowed in profile names. Please choose a different name.
create-profile-name-exists = A profile with this name already exists. Please choose another name.

## Prompt displayed when the profile couldn’t be created.

create-profile-creation-failed-title = Profile Creation failed
create-profile-creation-failed-message = Profile couldn’t be created. Probably the chosen folder isn’t writable.
