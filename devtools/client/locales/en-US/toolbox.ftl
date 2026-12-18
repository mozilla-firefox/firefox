# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### These messages are used in the DevTools toolbox.

## These labels are shown in the "..." menu in the toolbox, and represent different
## commands such as the docking of DevTools, toggling features, and viewing some
## external links. Some of the commands have the keyboard shortcut shown next to
## the label.

toolbox-meatball-menu-dock-bottom-label = Dock to Bottom
toolbox-meatball-menu-dock-left-label = Dock to Left
toolbox-meatball-menu-dock-right-label = Dock to Right
toolbox-meatball-menu-dock-separate-window-label = Separate Window

toolbox-meatball-menu-splitconsole-label = Show Split Console
toolbox-meatball-menu-hideconsole-label = Hide Split Console

toolbox-meatball-menu-settings-label = Settings
toolbox-meatball-menu-documentation-label = Documentation…
toolbox-meatball-menu-community-label = Community…

# This menu item is only available in the browser toolbox. It forces the popups/panels
# to stay visible on blur, which is primarily useful for addon developers and Firefox
# contributors.
toolbox-meatball-menu-noautohide-label = Disable Popup Auto-Hide

toolbox-meatball-menu-pseudo-locale-accented = Enable “accented” locale
toolbox-meatball-menu-pseudo-locale-bidi = Enable “bidi” locale

## These labels are shown in the top-toolbar in the Browser Toolbox and Browser Console

toolbox-mode-browser-toolbox-label = Browser Toolbox Mode
toolbox-mode-browser-console-label = Browser Console Mode

toolbox-mode-everything-label = Multiprocess
toolbox-mode-everything-sub-label = (Slower)
toolbox-mode-everything-container =
  .title = Debug everything in all processes

toolbox-mode-parent-process-label = Parent process only
toolbox-mode-parent-process-sub-label = (Fast)
toolbox-mode-parent-process-container =
  .title = Only focus on resources from the parent process.

toolbox-always-on-top-enabled2 = Disable always on top
  .title = This will restart the Developer Tools
toolbox-always-on-top-disabled2 = Enable always on top
  .title = This will restart the Developer Tools

## These two labels are shown when navigating to a file:// URL while having DevTools opened,
## in order to suggest enabling the Local Mode and load them from https instead.

# Variables:
#   $url (String): The local mode URL
toolbox-local-mode-notice = This document could also be loaded from “{ $url }” using DevTools “Local Mode”, which can be enabled in the settings panel.

toolbox-local-mode-notice-add-to-settings-button = Add to settings
toolbox-local-mode-notice-try-it-button = Try it
toolbox-local-mode-notice-navigate-to-existing-mapping = Navigate to existing mapping
toolbox-local-mode-notice-always-hide = Don’t show me this again

## The following labels are shown on toolbox startup, when loading
## DevTools in a tab, via "about:devtools-toolbox?type=..." URLs.

toolbox-onboarding-page-title = Proceed with Caution
toolbox-onboarding-page-message = Developer Tools should be used with caution as they may impact your security.
toolbox-onboarding-page-checkbox-label = Warn me when I attempt to open Developer Tools
toolbox-onboarding-page-accept-button = Accept the risk and open Developer Tools
