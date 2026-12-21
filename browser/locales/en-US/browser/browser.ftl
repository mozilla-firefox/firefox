# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# This is the initial default title for the browser window.
# It gets updated based on loaded tabs or private browsing state.
browser-main-window-default-title = { -brand-full-name }

# Note: only on macOS do we use a `-` separator between the brand name and the
# "Private Browsing" suffix.
browser-main-private-window-title = { PLATFORM() ->
      [macos] { -brand-full-name } — Private Browsing
     *[other] { -brand-full-name } Private Browsing
  }

# This is only used on macOS; on other OSes we use the full private window
# title (so including the brand name) as a suffix
browser-main-private-suffix-for-content = Private Browsing

# The non-variable portion of this MUST match the translation of
# "private-browsing-shortcut-title" in installer/custom.ftl
private-browsing-shortcut-text-2 = { -brand-shortcut-name } Private Browsing

# This MUST match the translation of "brief-app-desc" in installer/custom.ftl
browser-shortcut-description = Fast and private web browsing

##

# Variables
#   $count (number) - The number of blocked trackers on this page. Please leave the mention of blocked trackers out when there are none.
urlbar-identity-button2 =
    .aria-label =
        { $count ->
            [0] View site information
            [1] View site information (1 tracker blocked)
           *[other] View site information ({ $count } trackers blocked)
        }

## Tooltips for images appearing in the address bar

urlbar-services-notification-anchor =
    .tooltiptext = Open install message panel
urlbar-web-notification-anchor =
    .tooltiptext = Change whether you can receive notifications from the site
urlbar-midi-notification-anchor =
    .tooltiptext = Open MIDI panel
urlbar-serial-notification-anchor =
    .tooltiptext = Open Serial panel
urlbar-eme-notification-anchor =
    .tooltiptext = Manage use of DRM software
urlbar-web-authn-anchor =
    .tooltiptext = Open Web Authentication panel
urlbar-canvas-notification-anchor =
    .tooltiptext = Manage canvas extraction permission
urlbar-web-rtc-share-microphone-notification-anchor =
    .tooltiptext = Manage sharing your microphone with the site
urlbar-default-notification-anchor =
    .tooltiptext = Open message panel
urlbar-geolocation-notification-anchor =
    .tooltiptext = Open location request panel
urlbar-localhost-notification-anchor =
    .tooltiptext = Manage local device access for this site
urlbar-local-network-notification-anchor =
    .tooltiptext = Manage sharing your local network access with this site
urlbar-xr-notification-anchor =
    .tooltiptext = Open virtual reality permission panel
urlbar-storage-access-anchor =
    .tooltiptext = Open browsing activity permission panel
urlbar-web-rtc-share-screen-notification-anchor =
    .tooltiptext = Manage sharing your windows or screen with the site
urlbar-indexed-db-notification-anchor =
    .tooltiptext = Open offline storage message panel
urlbar-password-notification-anchor =
    .tooltiptext = Open save password message panel
urlbar-web-rtc-share-devices-notification-anchor =
    .tooltiptext = Manage sharing your camera and/or microphone with the site
# "Speakers" is used in a general sense that might include headphones or
# another audio output connection.
urlbar-web-rtc-share-speaker-notification-anchor =
    .tooltiptext = Manage sharing other speakers with the site
urlbar-autoplay-notification-anchor =
    .tooltiptext = Open autoplay panel
urlbar-persistent-storage-notification-anchor =
    .tooltiptext = Store data in Persistent Storage
urlbar-addons-notification-anchor =
    .tooltiptext = Open add-on installation message panel
urlbar-search-tips-confirm = Okay, Got It
urlbar-search-tips-confirm-short = Got it

urlbar-result-menu-button =
    .title = Open menu
urlbar-result-menu-button-feedback = Feedback
    .title = Open menu
urlbar-result-menu-learn-more2 = Learn more
    .accesskey = L
urlbar-result-menu-remove-from-history2 = Remove from history
    .accesskey = R
urlbar-result-menu-tip-get-help2 = Get help
    .accesskey = h
urlbar-result-menu-dismiss-suggestion2 = Dismiss this suggestion
    .accesskey = D
urlbar-result-menu-remove-top-site = Remove this top site
    .accesskey = T
urlbar-result-menu-manage-firefox-suggest2 = Manage { -firefox-suggest-brand-name }
    .accesskey = M
# Some urlbar suggestions show the user's approximate location as automatically
# detected by Firefox (e.g., weather suggestions), and this menu item lets the
# user tell Firefox that the location is not accurate. Typically the location
# will be a city name, or a city name combined with the name of its parent
# administrative division (e.g., a province, prefecture, or state).
urlbar-result-menu-report-inaccurate-location3 = Report inaccurate location
    .accesskey = R
urlbar-result-menu-show-less-frequently3 = Show less frequently
    .accesskey = f
urlbar-result-menu-dont-show-weather-suggestions3 = Don’t show weather suggestions
    .accesskey = o

# Shown in the urlbar input field context menu to dismiss an adaptive autofill
# suggestion.
urlbar-input-dismiss-autofill =
    .label = Dismiss this suggestion
    .accesskey = i
# Shown in the urlbar input field context menu to remove an adaptive autofill
# URL from history.
urlbar-input-remove-from-history =
    .label = Remove from history
    .accesskey = e

# Used for Split Button.
urlbar-splitbutton-dropmarker =
    .title = Open menu

# A message shown in the urlbar when the user submits feedback on a suggestion
# (e.g., it shows an inaccurate location, it's shown too often, etc.).
urlbar-feedback-acknowledgment = Thanks for your feedback

## Prompts users to use the Urlbar when they open a new tab or visit the
## homepage of their default search engine.
## Variables:
##  $engineName (String): The name of the user's default search engine. e.g. "Google" or "DuckDuckGo".

urlbar-search-tips-onboard = Type less, find more: Search { $engineName } right from your address bar.
urlbar-search-tips-redirect-2 = Start your search in the address bar to see suggestions from { $engineName } and your browsing history.

# Prompts users to use the Urlbar when they are typing in the domain of a
# search engine, e.g. google.com or amazon.com.
urlbar-tabtosearch-onboard = Select this shortcut to find what you need faster.

## Local search mode indicator labels in the urlbar

urlbar-search-mode-bookmarks = Bookmarks
urlbar-search-mode-tabs = Tabs
urlbar-search-mode-history = History
urlbar-search-mode-actions = Actions

##

urlbar-geolocation-blocked =
    .tooltiptext = You have blocked location information for this website.
urlbar-localhost-blocked =
    .tooltiptext = You have blocked local device connections for this website.
urlbar-local-network-blocked =
    .tooltiptext = You have blocked local network connections for this website.
urlbar-xr-blocked =
    .tooltiptext = You have blocked virtual reality device access for this website.
urlbar-web-notifications-blocked =
    .tooltiptext = You have blocked notifications for this website.
urlbar-camera-blocked =
    .tooltiptext = You have blocked your camera for this website.
urlbar-microphone-blocked =
    .tooltiptext = You have blocked your microphone for this website.
urlbar-screen-blocked =
    .tooltiptext = You have blocked this website from sharing your screen.
urlbar-persistent-storage-blocked =
    .tooltiptext = You have blocked persistent storage for this website.
urlbar-popup-blocked2 =
    .tooltiptext = You have blocked pop-ups and third-party redirects for this website.
urlbar-autoplay-media-blocked =
    .tooltiptext = You have blocked autoplay media with sound for this website.
urlbar-canvas-blocked =
    .tooltiptext = You have blocked canvas data extraction for this website.
urlbar-midi-blocked =
    .tooltiptext = You have blocked MIDI access for this website.
urlbar-serial-blocked =
    .tooltiptext = You have blocked serial port access for this website.
urlbar-install-blocked =
    .tooltiptext = You have blocked add-on installation for this website.

# Variables
#   $shortcut (String) - A keyboard shortcut for the edit bookmark command.
urlbar-star-edit-bookmark =
    .tooltiptext = Edit this bookmark ({ $shortcut })

# Variables
#   $shortcut (String) - A keyboard shortcut for the add bookmark command.
urlbar-star-add-bookmark =
    .tooltiptext = Bookmark this page ({ $shortcut })

# Used instead of urlbar-star-edit-bookmark and urlbar-star-add-bookmark while
# bookmarking has no keyboard shortcut, for example after it was removed in
# about:keyboard.
urlbar-star-edit-bookmark-without-shortcut =
    .tooltiptext = Edit this bookmark
urlbar-star-add-bookmark-without-shortcut =
    .tooltiptext = Bookmark this page

urlbar-split-view-button =
    .tooltiptext = Split view
    .aria-label = Split view

## URLbar context menu

urlbar-menuitem-paste-and-go =
    .label = Paste and Go
    .accesskey = G
urlbar-menuitem-paste-and-search =
    .label = Paste and Search
    .accesskey = S

## Searchbar context menu

clear-search-history =
    .label = Clear Search History
    .accesskey = H

## Page Action Context Menu

page-action-manage-extension2 =
    .label = Manage Extension…
    .accesskey = E
page-action-remove-extension2 =
    .label = Remove Extension
    .accesskey = v

## Auto-hide Context Menu

full-screen-autohide =
    .label = Hide Toolbars
    .accesskey = H
full-screen-exit =
    .label = Exit Full Screen Mode
    .accesskey = F

## Search Engine selection buttons (one-offs)

# This string prompts the user to use the list of search shortcuts in
# the Urlbar and searchbar.
search-one-offs-with-title = This time, search with:

search-one-offs-change-settings-compact-button =
    .tooltiptext = Change search settings

search-one-offs-context-open-new-tab =
    .label = Search in New Tab
    .accesskey = T
search-one-offs-context-set-as-default =
    .label = Set as Default Search Engine
    .accesskey = D
search-one-offs-context-set-as-default-private =
    .label = Set as Default Search Engine for Private Windows
    .accesskey = P

# Search engine one-off buttons with an @alias shortcut/keyword.
# Variables:
#  $engineName (String): The name of the engine.
#  $alias (String): The @alias shortcut/keyword.
search-one-offs-engine-with-alias =
    .tooltiptext = { $engineName } ({ $alias })

# Shown when adding new engines from the address bar shortcut buttons or context
# menu, or from the search bar shortcut buttons.
# Variables:
#  $engineName (String): The name of the engine.
search-one-offs-add-engine =
    .label = Add “{ $engineName }”
    .tooltiptext = Add search engine “{ $engineName }”
    .aria-label = Add search engine “{ $engineName }”
# When more than 5 engines are offered by a web page, they are grouped in a
# submenu using this as its label.
search-one-offs-add-engine-menu2 =
    .label = Add search engine
    .accesskey = h

## Local search mode one-off buttons
## Variables:
##  $restrict (String): The restriction token corresponding to the search mode.
##    Restriction tokens are special characters users can type in the urlbar to
##    restrict their searches to certain sources (e.g., "*" to search only
##    bookmarks).

search-one-offs-bookmarks =
    .tooltiptext = Bookmarks ({ $restrict })
search-one-offs-tabs =
    .tooltiptext = Tabs ({ $restrict })
search-one-offs-history =
    .tooltiptext = History ({ $restrict })
search-one-offs-actions =
    .tooltiptext = Actions ({ $restrict })

## QuickActions are shown in the urlbar as the user types a matching string
## The -cmd- strings are comma separated list of keywords that will match
## the action. English commas should be used, i.e. ,

# Opens the about:addons page in the home / recommendations section
quickactions-addons = View add-ons
# In English we provide multiple spellings for "add-ons". If that's not
# applicable to your language, only use the correct spelling (don't repeat the
# same word).
quickactions-cmd-addons3 = extensions, themes, addons, add-ons

# Opens preferences page at AI controls
quickactions-manageai = Manage AI controls
quickactions-cmd-manageai = disable ai, off ai, manage ai

# Opens the bookmarks library window
quickactions-bookmarks2 = Manage bookmarks
quickactions-cmd-bookmarks = bookmarks

# Opens a SUMO article explaining how to clear history
quickactions-clearrecenthistory = Clear recent history
quickactions-cmd-clearrecenthistory2 = cookies, clear cookies, cache, clear cache, browsing data, clear browsing data, history, clear recent history

# Opens about:downloads page
quickactions-downloads2 = View downloads
quickactions-cmd-downloads = downloads

# Opens about:addons page in the extensions section
quickactions-extensions = Manage extensions
quickactions-cmd-extensions2 = extensions, addons, add-ons

# Opens Firefox View
quickactions-firefoxview = Open { -firefoxview-brand-name }
# English is using "view" and "open view", since the feature name is
# "Firefox View". If you have translated the name in your language, you
# should use a word related to the existing translation.
quickactions-cmd-firefoxview = open { -firefoxview-brand-name }, { -firefoxview-brand-name }, open view, view

# Opens SUMO home page
quickactions-help = { -brand-product-name } help
quickactions-cmd-help = help, support

# Opens the devtools web inspector
quickactions-inspector2 = Open Developer Tools
quickactions-cmd-inspector2 = inspector, devtools, dev tools

# Opens the devtools eyedropper to pick a color from the page
quickactions-colorpicker = Pick a color
quickactions-cmd-colorpicker = color picker, eyedropper, pick color

# Opens Firefox Library
quickactions-cmd-library = library
quickactions-library = Open Library

# Opens about:logins
quickactions-logins2 = Manage passwords
quickactions-cmd-logins = logins, passwords

# Mutes all tabs playing audio
quickactions-mute = Mute tabs playing audio
# List of words that would trigger the "mute tabs" action from the address bar.
# Replace with idiomatic expressions in your language to silence something or
# someone.
quickactions-cmd-mute = mute, shush, sssssh

# Opens the print dialog
quickactions-print2 = Print page
quickactions-cmd-print = print

# Opens the print dialog at the save to PDF option
quickactions-savepdf = Save page as PDF
quickactions-cmd-savepdf2 = pdf, save page

# Opens about:pdf, the PDF editor landing page
quickactions-editpdf = Open PDF editor
quickactions-cmd-editpdf = pdf

# Opens a new private browsing window
quickactions-private2 = Open private window
quickactions-cmd-private = private browsing

# Opens a SUMO article explaining how to refresh
quickactions-refresh = Refresh { -brand-short-name }
quickactions-cmd-refresh = refresh

# Restarts the browser
quickactions-restart = Restart { -brand-short-name }
quickactions-cmd-restart = restart

# Opens the screenshot tool
quickactions-screenshot3 = Take a screenshot
quickactions-cmd-screenshot2 = screenshot, take a screenshot

# Opens about:translations
quickactions-translate = Translate
quickactions-cmd-translate = translate

# Opens about:preferences
quickactions-settings2 = Manage settings
# "manage" should match the corresponding command, which is “Manage settings” in English.
quickactions-cmd-settings2 = settings, preferences, options, manage

# Opens about:addons page in the themes section
quickactions-themes = Manage themes
# In English we provide multiple spellings for "add-ons". If that's not
# applicable to your language, only use the correct spelling (don't repeat the
# same word).
quickactions-cmd-themes2 = themes, add-ons, addons

# Opens a SUMO article explaining how to update the browser
quickactions-update = Update { -brand-short-name }
quickactions-cmd-update = update

# Opens the view-source UI with current pages source
quickactions-viewsource2 = View page source
quickactions-cmd-viewsource2 = view source, source, page source

# Opens about:preferences:experimental (Firefox Labs)
quickactions-labs = Open { -firefoxlabs-brand-name }
quickactions-cmd-labs = labs, experiment

# Tooltip text for the help button shown in the result.
quickactions-learn-more =
    .title = Learn more about Quick actions

# Will be shown to users the first configurable number of times
# they experience actions giving them instructions on how to
# select the action shown by pressing the tab key.
press-tab-label = Press tab to select:

## Bookmark Panel

bookmarks-add-bookmark = Add bookmark
bookmarks-edit-bookmark = Edit bookmark
bookmark-panel-cancel =
    .label = Cancel
    .accesskey = C
# Variables:
#  $count (number): number of bookmarks that will be removed
bookmark-panel-remove =
    .label =
        { $count ->
            [1] Remove bookmark
           *[other] Remove { $count } bookmarks
        }
    .accesskey = R
bookmark-panel-show-editor-checkbox =
    .label = Show editor when saving
    .accesskey = S
bookmark-panel-save-button2 =
    .label = Save
    .accesskey = a

# Width of the bookmark panel.
# Should be large enough to fully display the Done and
# Cancel/Remove Bookmark buttons.
bookmark-panel =
    .style = min-width: 23em

## Identity Panel

# Variables
#  $host (String): the hostname of the site that is being displayed.
identity-site-information = Site information for { $host }
# Variables
#  $host (String): the hostname of the site that is being displayed.
identity-header-security-with-host =
    .title = Connection security for { $host }
identity-connection-not-secure = Connection not secure
identity-connection-secure = Connection secure
identity-connection-failure = Connection failure
identity-connection-internal = This is a secure { -brand-short-name } page.
identity-connection-file = This page is stored on your computer.
identity-connection-associated = This page is loaded from another page.
identity-extension-page = This page is loaded from an extension.
identity-active-blocked = { -brand-short-name } has blocked parts of this page that are not secure.
identity-custom-root = Connection verified by a certificate issuer that is not recognized by Mozilla.
identity-passive-loaded = Parts of this page are not secure (such as images).
identity-active-loaded = You have disabled protection on this page.
identity-weak-encryption = This page uses weak encryption.

identity-https-only-connection-upgraded = (upgraded to HTTPS)
identity-https-only-label2 = Automatically upgrade this site to a secure connection
identity-https-only-dropdown-on =
    .label = On
identity-https-only-dropdown-off =
    .label = Off
identity-https-only-dropdown-off-temporarily =
    .label = Off temporarily
identity-https-only-info-turn-on3 = Turn on HTTPS upgrades for this site if you want { -brand-short-name } to upgrade the connection when possible.
identity-https-only-info-turn-off3 = If the page seems broken, you may want to turn off HTTPS upgrades for this site to reload using insecure HTTP.
identity-https-only-info-no-upgrade = Unable to upgrade connection from HTTP.

identity-permissions-storage-access-header = Cross-site cookies
identity-permissions-storage-access-hint = These parties can use cross-site cookies and site data while you are on this site.
identity-permissions-storage-access-learn-more = Learn more

identity-permissions-reload-hint = You may need to reload the page for changes to apply.
identity-clear-site-data =
    .label = Clear cookies and site data…
identity-connection-not-secure-security-view = You are not securely connected to this site.
identity-connection-verified = You are securely connected to this site.
identity-ev-owner-label2 = Certificate issued to
identity-verifier-label2 = Verified by
# "qualified" here refers to the qualified website authentication certificate presented by the site.
identity-etsi = Qualified as specified in Regulation (EU) 2024/1183.
identity-description-custom-root2 = Mozilla does not recognize this certificate issuer. It may have been added from your operating system or by an administrator.
identity-cert-exception-overridden = You have added a security exception for this site.
identity-remove-cert-exception =
    .label = Remove Exception
    .accesskey = R
identity-description-insecure = Your connection to this site is not private. Information you submit could be viewed by others (like passwords, messages, credit cards, etc.).
identity-description-weak-cipher-intro = Your connection to this website uses weak encryption and is not private.
identity-description-weak-cipher-risk = Other people can view your information or modify the website’s behavior.
identity-description-active-blocked2 = { -brand-short-name } has blocked parts of this page that are not secure.
identity-description-passive-loaded = Your connection is not private and information you share with the site could be viewed by others.
identity-description-passive-loaded-insecure2 = This website contains content that is not secure (such as images).
identity-description-passive-loaded-mixed2 = Although { -brand-short-name } has blocked some content, there is still content on the page that is not secure (such as images).
identity-description-active-loaded = This website contains content that is not secure (such as scripts) and your connection to it is not private.
identity-description-active-loaded-insecure = Information you share with this site could be viewed by others (like passwords, messages, credit cards, etc.).
identity-description-tls-key-logging-heading = Your connection may not be private
identity-description-tls-key-logging-message = An app or service may see your encrypted traffic from this site.
identity-more-info-link-text =
    .label = More information
# Variables:
#   $issuer (String) - The name of the certificate authority that verified the site’s certificate.
identity-verified-by = Verified by: { $issuer }
# Variables:
#   $owner (String) - The name of the organization the site’s certificate was issued to.
identity-ev-content-owner = Certificate issued to: { $owner }
# Variables:
#   $state (String) - The state or province of the organization the site’s certificate was issued to.
#   $country (String) - The country of the organization the site’s certificate was issued to.
identity-state-and-country = { $state }, { $country }
identity-not-secure-tooltip = Connection is not secure
# Variables:
#   $extensionName (String) - The name of the extension that loaded the page.
identity-extension-label = Extension ({ $extensionName })
# Variables:
#   $extensionName (String) - The name of the extension that loaded the page.
identity-extension-tooltip = Loaded by extension: { $extensionName }
# Displayed in the address bar next to the identity icon on secure internal
# pages (like about:preferences).
identity-icon-label-brand = { -brand-shorter-name }

## Window controls

browser-window-minimize-button =
    .tooltiptext = Minimize
browser-window-maximize-button =
    .tooltiptext = Maximize
browser-window-restore-down-button =
    .tooltiptext = Restore Down
browser-window-close-button =
    .tooltiptext = Close
# Clicking this button closes the window and returns to the tab where it was opened from
browser-window-return-to-opener =
    .tooltiptext = Return

## Bookmarks toolbar items

browser-import-button2 =
    .label = Import bookmarks…
    .tooltiptext = Import bookmarks from another browser to { -brand-short-name }.

bookmarks-toolbar-empty-message = For quick access, place your bookmarks here on the bookmarks toolbar. <a data-l10n-name="manage-bookmarks">Manage bookmarks…</a>

## WebRTC Pop-up notifications

popup-select-camera-device =
    .value = Camera:
    .accesskey = C
popup-select-camera-icon =
    .tooltiptext = Camera
popup-select-microphone-device =
    .value = Microphone:
    .accesskey = M
popup-select-microphone-icon =
    .tooltiptext = Microphone
popup-select-speaker-icon =
    .tooltiptext = Speakers
popup-select-window-or-screen =
    .label = Window or screen:
    .accesskey = W
popup-all-windows-shared = All visible windows on your screen will be shared.

## WebRTC window or screen share tab switch warning

sharing-warning-window = You are sharing { -brand-short-name }. Other people can see when you switch to a new tab.
sharing-warning-screen = You are sharing your entire screen. Other people can see when you switch to a new tab.
sharing-warning-proceed-to-tab =
  .label = Proceed to Tab
sharing-warning-disable-for-session =
  .label = Disable sharing protection for this session

## WebSerial "select a port" popup

webserial-select-port-label = Select a serial port:
webserial-no-ports-available = No serial ports available

## URL Bar

# This string is used as an accessible name to the "X" button that cancels a custom search mode (i.e. exits the Amazon.com search mode).
urlbar-search-mode-indicator-close =
  .aria-label = Close

# This placeholder is used when not in search mode and the user's default search
# engine is unknown.
urlbar-placeholder =
  .placeholder = Search or enter address

# This placeholder is used when not in search mode and searching in the urlbar
# is disabled via the keyword.enabled pref.
urlbar-placeholder-keyword-disabled =
  .placeholder = Enter address

# This placeholder is used in search mode with search engines that search the
# entire web.
# Variables
#  $name (String): the name of a search engine that searches the entire Web
#  (e.g. Google).
urlbar-placeholder-search-mode-web-2 =
  .placeholder = Search the Web
  .aria-label = Search with { $name }

# This placeholder is used in search mode with search engines that search a
# specific site (e.g., Amazon).
# Variables
#  $name (String): the name of a search engine that searches a specific site
#  (e.g. Amazon).
urlbar-placeholder-search-mode-other-engine =
  .placeholder = Enter search terms
  .aria-label = Search { $name }

# This placeholder is used when searching bookmarks.
urlbar-placeholder-search-mode-other-bookmarks =
  .placeholder = Enter search terms
  .aria-label = Search bookmarks

# This placeholder is used when searching history.
urlbar-placeholder-search-mode-other-history =
  .placeholder = Enter search terms
  .aria-label = Search history

# This placeholder is used when searching open tabs.
urlbar-placeholder-search-mode-other-tabs =
  .placeholder = Enter search terms
  .aria-label = Search tabs

# This placeholder is used when searching quick actions.
urlbar-placeholder-search-mode-other-actions =
  .placeholder = Enter search terms
  .aria-label = Search actions

# Variables
#  $name (String): the name of the user's default search engine
urlbar-placeholder-with-name =
  .placeholder = Search with { $name } or enter address

# Variables
#  $component (String): the name of the component which forces remote control.
#    Example: "DevTools", "Marionette", "RemoteAgent".
urlbar-remote-control-notification-anchor2 =
  .tooltiptext = Browser is under remote control (reason: { $component })
urlbar-permissions-granted =
  .tooltiptext = You have granted this website additional permissions.
urlbar-switch-to-tab =
  .value = Switch to tab:

# Used to indicate that a selected autocomplete entry is provided by an extension.
urlbar-extension =
  .value = Extension:

urlbar-go-button2 =
  .title = Go to the address in the Location Bar
urlbar-page-action-button =
  .tooltiptext = Page actions
urlbar-revert-button =
  .tooltiptext = Show the address in the Location Bar

# Title of address bar results for bookmark keyword searches.
# Variables:
#  $domain (String): The domain name of the bookmark.
#  $searchTerms (String): The search terms the user is typing. Never empty.
urlbar-result-bookmark-keyword-search = { $domain }: { $searchTerms }

## Action text shown in urlbar results, usually appended after the search
## string or the url, like "result value - action text".

# Used for asking AI assistant chat.
urlbar-result-action-ai-chat = Ask
# Used when the private browsing engine differs from the default engine.
# The "with" format was chosen because the search engine name can end with
# "Search", and we would like to avoid strings like "Search MSN Search".
# Variables
#  $engine (String): the name of a search engine
urlbar-result-action-search-in-private-w-engine = Search with { $engine } in a Private Window
# Used when the private browsing engine is the same as the default engine.
urlbar-result-action-search-in-private = Search in a Private Window
# The "with" format was chosen because the search engine name can end with
# "Search", and we would like to avoid strings like "Search MSN Search".
# Variables
#  $engine (String): the name of a search engine
urlbar-result-action-search-w-engine = Search with { $engine }
urlbar-result-action-sponsored = Sponsored
urlbar-result-action-switch-tab = Switch to Tab
urlbar-result-action-move-tab-to-split-view = Move Tab to Split View
urlbar-result-action-visit = Visit
# "Switch to tab with container" is used when the target tab is located in a
# different container.
# Variables
# $container (String): the name of the target container
urlbar-result-action-switch-tab-with-container = Switch to Tab · <span>{ $container }</span>
# Used when the target tab is in a tab group that doesn't have a label.
urlbar-result-action-tab-group-unnamed = Unnamed group
# Allows the user to visit a URL that was previously copied to the clipboard.
urlbar-result-action-visit-from-clipboard = Visit from clipboard
# Directs a user to press the Tab key to perform a search with the specified
# engine.
# Variables
#  $engine (String): the name of a search engine that searches the entire Web
#  (e.g. Google).
urlbar-result-action-before-tabtosearch-web = Press Tab to search with { $engine }
# Directs a user to press the Tab key to perform a search with the specified
# engine.
# Variables
#  $engine (String): the name of a search engine that searches a specific site
#  (e.g. Amazon).
urlbar-result-action-before-tabtosearch-other = Press Tab to search { $engine }
# Variables
#  $engine (String): the name of a search engine that searches the entire Web
#  (e.g. Google).
urlbar-result-action-tabtosearch-web = Search with { $engine } directly from the address bar
# Variables
#  $engine (String): the name of a search engine that searches a specific site
#  (e.g. Amazon).
urlbar-result-action-tabtosearch-other-engine = Search { $engine } directly from the address bar
# Action text for copying to clipboard.
urlbar-result-action-copy-to-clipboard = Copy
# The string returned for an undefined calculator result such as when dividing by 0
urlbar-result-action-undefined-calculator-result = undefined

## "Last visited" and "bookmarked" explanation strings. For bookmarks and urlbar
## results with last-visited dates like history and top sites, these strings
## explain why the result is shown.

# This explanation is used when the last-visited date is formatted as one of the
# following relative dates: "yesterday", "today"
# Variables:
#   $date (string) - A localized relative date string
urlbar-result-explanation-last-visited-relative-2 = Last visited { $date }

# This explanation is used when the last-visited date is a small number of days,
# weeks, or months in the past.
# Variables:
#   $date (string) - A localized relative date string like one of the following:
#                    "6 days ago", "1 week ago", "4 weeks ago", "1 month ago",
#                    "11 months ago"
urlbar-result-explanation-last-visited-days-weeks-months-ago = Last visited { $date }

# This explanation is used when the last-visited date is further in the past.
# The date will be formatted as an absolute date like: "11 May", "11 May 2026"
# Variables:
#   $date (string) - A localized absolute date string
urlbar-result-explanation-last-visited-absolute-2 = Last visited { $date }

# This explanation is used when the result is bookmarked. The date will be
# formatted as an absolute date like: "11 May", "11 May 2026"
# Variables:
#   $date (string) - A localized absolute date string
urlbar-result-explanation-bookmarked = Bookmarked { $date }

# The sub title of an add-on suggestion in the urlbar.
urlbar-result-addons-subtitle = { -brand-product-name } extension

# The sub title of a mdn suggestion in the urlbar.
urlbar-result-mdn-subtitle = { -mdn-brand-name }

# The sub title of a Yelp suggestion in the urlbar.
urlbar-result-yelp-subtitle = { -yelp-brand-name }

# This string explaining that the suggestion is a recommendation.
urlbar-result-suggestion-recommended = Recommended

# The title of a weather suggestion in the urlbar. The temperature and unit
# substring should be inside a <strong> tag. If the temperature and unit are not
# adjacent in the localization, it's OK to include only the temperature in the
# tag.
# Variables:
#   $temperature (number) - The temperature value
#   $unit (String) - The unit for the temperature, either "C" or "F"
#   $city (String) - The name of the city the weather data is for
#   $region (String) - The name of the city's region or country. Depending on
#       the user's location in relation to the city, this may be the name or
#       abbreviation of one of the city's administrative divisions like a
#       province or state, or it may be the name of the city's country.
urlbar-result-weather-title = <strong>{ $temperature }°{ $unit }</strong> in { $city }, { $region }

# The title of a weather suggestion in the urlbar including a region and
# country. The temperature and unit substring should be inside a <strong> tag.
# If the temperature and unit are not adjacent in the localization, it's OK to
# include only the temperature in the tag.
# Variables:
#   $temperature (number) - The temperature value
#   $unit (String) - The unit for the temperature, either "C" or "F"
#   $city (String) - The name of the city the weather data is for
#   $region (String) - The name or abbreviation of one of the city's
#       administrative divisions like a province or state.
#   $country (String) - The name of the city's country.
urlbar-result-weather-title-with-country = <strong>{ $temperature }°{ $unit }</strong> in { $city }, { $region }, { $country }

# The title of a weather suggestion in the urlbar only including the city. The
# temperature and unit substring should be inside a <strong> tag. If the
# temperature and unit are not adjacent in the localization, it's OK to include
# only the temperature in the tag.
# Variables:
#   $temperature (number) - The temperature value
#   $unit (String) - The unit for the temperature, either "C" or "F"
#   $city (String) - The name of the city the weather data is for
urlbar-result-weather-title-city-only = <strong>{ $temperature }°{ $unit }</strong> in { $city }

# Shows the name of the provider of weather data in a weather suggestion in the
# urlbar.
# Variables:
#   $provider (String) - The name of the weather-data provider. It will be the
#       name of a company, organization, or service.
urlbar-result-weather-provider-sponsored = { $provider } · Sponsored

## These strings are used for Realtime suggestions in the urlbar.
## Market refers to stocks, indexes, and funds.

# This string is shown as title when Market suggestion are disabled.
urlbar-result-market-opt-in-title = Get stock market data right in your search bar

# This string is shown as description when Market suggestion are disabled.
urlbar-result-market-opt-in-description = Show market updates and more from our partners when you share search query data with { -vendor-short-name }. <a data-l10n-name="learn-more-link">Learn more</a>

# This string is shown as button to activate online when realtime suggestion are disabled.
urlbar-result-realtime-opt-in-allow = Show suggestions

# This string is shown in split button to dismiss activation the Realtime suggestion.
urlbar-result-realtime-opt-in-not-now = Not now
urlbar-result-realtime-opt-in-dismiss = Dismiss
urlbar-result-realtime-opt-in-dismiss-all2 = Don’t show these suggestions

# This string is shown in the result menu.
urlbar-result-menu-dont-show-market3 = Don’t show market suggestions
    .accesskey = o

# This a11y label is read by screen readers when an item in the row is selected.
urlbar-result-aria-group-market =
  .aria-label = Stock market suggestions

## These strings are used for suggestions of important dates in the urlbar.

# The name of an event and the number of days until it starts separated by a
# middot.
# Variables:
#   $name (string) - The name of the event.
#   $daysUntilStart (integer) - The number of days until the event starts.
urlbar-result-dates-countdown =
    { $daysUntilStart ->
        [one] { $name } · In { $daysUntilStart } day
        *[other] { $name } · In { $daysUntilStart } days
    }

# The name of a multiple day long event and the number of days until it starts
# separated by a middot.
# Variables:
#   $name (string) - The name of the event.
#   $daysUntilStart (integer) - The number of days until the event starts.
urlbar-result-dates-countdown-range =
    { $daysUntilStart ->
        [one] { $name } · Starts in { $daysUntilStart } day
        *[other] { $name } · Starts in { $daysUntilStart } days
    }

# The name of a multiple day long event and the number of days until it ends
# separated by a middot.
# Variables:
#   $name (string) - The name of the event.
#   $daysUntilEnd (integer) - The number of days until the event ends.
urlbar-result-dates-ongoing =
    { $daysUntilEnd ->
        [one] { $name } · Ends in { $daysUntilEnd } day
        *[other] { $name } · Ends in { $daysUntilEnd } days
    }

# The name of an event and a note that it is happening today separated by a
# middot.
# Variables:
#   $name (string) - The name of the event.
urlbar-result-dates-today = { $name } · Today

# The name of multiple day long event and a note that it is ends today
# separated by a middot.
# Variables:
#   $name (string) - The name of the event.
urlbar-result-dates-ends-today = { $name } · Ends today

## These strings are used for flight status suggestions in the urlbar.
## The flight status suggestions shows the flight time, origin and destination
## and the status like delayed, etc.

# This string is shown in the result menu.
urlbar-result-menu-dont-show-flight-status = Don’t show flight status suggestions
    .accesskey = o

urlbar-result-flight-status-status-ontime = On time
urlbar-result-flight-status-status-inflight = In flight
urlbar-result-flight-status-status-arrived = Arrived
urlbar-result-flight-status-status-cancelled = Cancelled
# Example: Delayed until 5:50pm
# Variables:
#   $departureEstimatedTime (string) - The estimated departure time.
urlbar-result-flight-status-status-delayed =
    Delayed until { $departureEstimatedTime }
# Example: 30 min left
# Variables:
#   $timeLeft (string) - Localized duration string, e.g., "1 hr, 30 min"
urlbar-result-flight-status-time-left = { $timeLeft } left
# Example: Los Angeles (LAX)
# Variables:
#   $city (string) - The city of the airport.
#   $code (string) - The code of the airport.
urlbar-result-flight-status-airport = { $city } ({ $code })
# Example: AC 8170, Air Canada
# Variables:
#   $flightNumber (string) - The flight number.
#   $airlineName (string) - The airline name.
urlbar-result-flight-status-flight-number-with-airline = { $flightNumber }, { $airlineName }

# This accessibility label is read by screen readers when an item in the row is
# selected.
urlbar-result-aria-group-flight-status =
  .aria-label = Flight status suggestions

## These strings are used for sports suggestions in the urlbar. Sports
## suggestions show team names, scores, game times, etc.

# This string is shown for a scheduled future game. Please list $homeTeam before
# $awayTeam so that the ordering of teams in the string matches the ordering of
# the team icons in the suggestion UI. Without violating the team ordering,
# please use your language's equivalent of "vs". "and" is another option.
# Variables:
#   $homeTeam (string) - Name of the home team.
#   $awayTeam (string) - Name of the visiting team.
urlbar-result-sports-team-names = { $homeTeam } vs { $awayTeam }

# This string is shown when the game is today, in the near future, or in the
# recent past.
# Variables:
#   $date (string) - Localized date string, e.g., "Today", "Oct 31"
#   $time (string) - Localized time
urlbar-result-sports-game-date-with-time = { $date } at { $time }

urlbar-result-sports-status-live = Live
urlbar-result-sports-status-final = Final
urlbar-result-menu-dont-show-sports = Don’t show sports suggestions
    .accesskey = o

# This accessibility label is read by screen readers when an item in the row is
# selected.
urlbar-result-aria-group-sports =
  .aria-label = Sports suggestions

## Strings used for buttons in the urlbar

# Searchmode Switcher button
# Variables:
#   $engine (String): the current default search engine.
urlbar-searchmode-button3 =
    .title = { $engine }, pick a search engine
urlbar-searchmode-button-no-engine2 =
    .title = No shortcut selected, pick a shortcut

# Refers to the ability to search using keywords in the address bar
urlbar-searchmode-no-keyword2 =
    .title = Keyword search is disabled

urlbar-searchmode-dropmarker2 =
    .title = Pick a search engine
urlbar-searchmode-bookmarks4 = Bookmarks
urlbar-searchmode-tabs4 = Tabs
urlbar-searchmode-history4 = History
urlbar-searchmode-actions4 = Actions
urlbar-searchmode-exit-button2 =
    .title = Close
urlbar-searchmode-default2 =
    .title = Default search engine

# Shown when adding new search engines from the search mode switcher.
# Variables:
#  $engineName (String): The name of the search engine.
urlbar-searchmode-popup-add-engine = Add “{ $engineName }”
    .title = Add search engine “{ $engineName }”

# Label shown on the top of Searchmode Switcher popup. After this label, the
# available search engines will be listed.
urlbar-searchmode-popup-one-off-header = This time search with:
# Label shown on the top of Searchmode Switcher popup when the search engine won't automatically
# reset after submitting.
urlbar-searchmode-popup-header = Search with:
urlbar-searchmode-popup-search-settings2 = Search Settings
urlbar-searchmode-popup-settings2 = Settings

# Label prompting user to search with a particular search engine.
#  $engine (String): the name of a search engine that searches a specific site
urlbar-result-search-with = Search with { $engine }

# Label for the urlbar result row, prompting the user to use a local keyword to enter search mode.
#  $keywords (String): the restrict keyword to enter search mode.
#  $localSearchMode (String): the local search mode (history, tabs, bookmarks,
#  or actions) to search with.
urlbar-result-search-with-local-search-mode = { $keywords } - Search { $localSearchMode }

# Label for the urlbar result row, prompting the user to use engine keywords to enter search mode.
#  $keywords (String): the default keyword and user's set keyword if available
#  $engine (String): the name of a search engine
urlbar-result-search-with-engine-keywords = {$keywords} - Search with { $engine }

## Action text shown in urlbar results, usually appended after the search
## string or the url, like "result value - action text".
## In these actions "Search" is a verb, followed by where the search is performed.

urlbar-result-action-search-bookmarks = Search Bookmarks
urlbar-result-action-search-history = Search History
urlbar-result-action-search-tabs = Search Tabs
urlbar-result-action-search-actions = Search Actions

# Label for a quickaction result used to switch to an open tab group.
#  $group (String): the name of the tab group to switch to
urlbar-result-action-switch-to-tabgroup = Switch to { $group }
# Label for a quickaction result used to re-opan a saved tab group.
#  $group (String): the name of the tab group to re-open
urlbar-result-action-open-saved-tabgroup = Open { $group }

## Used in the menu of a urlbar result.

urlbar-view-context-menu-open-in-tab2 = Open in New Tab
    .accesskey = w
urlbar-view-context-menu-open-in-container-tab2 = Open in New Container Tab
    .accesskey = i
urlbar-view-context-menu-open-in-window2 = Open in New Window
    .accesskey = N
urlbar-view-context-menu-open-in-private-window2 = Open in New Private Window
    .accesskey = P
urlbar-view-context-menu-search-in-tab = Search in New Tab
    .accesskey = w
urlbar-view-context-menu-search-in-container-tab = Search in New Container Tab
    .accesskey = i
urlbar-view-context-menu-search-in-window = Search in New Window
    .accesskey = N
urlbar-view-context-menu-search-in-private-window = Search in New Private Window
    .accesskey = P

# A checkable menu item that controls whether pressing the Tab key while
# navigating the address bar results stops on each result's menu button. When
# checked, the Tab key moves straight from one result to the next, skipping the
# menu button that opens this menu.
urlbar-view-context-menu-skip-menu-with-tab = Skip this menu when using the tab key
    .accesskey = S

## Labels shown above groups of urlbar results

# A label shown above the "Firefox Suggest" (bookmarks/history) group in the
# urlbar results.
urlbar-group-firefox-suggest =
  .label = { -firefox-suggest-brand-name }

# A label shown above the search suggestions group in the urlbar results. It
# should use sentence case.
# Variables
#  $engine (String): the name of the search engine providing the suggestions
urlbar-group-search-suggestions =
  .label = { $engine } suggestions

# A label shown above Quick Actions in the urlbar results.
urlbar-group-quickactions =
  .label = Quick Actions

# A label shown above the recent searches group in the urlbar results.
# Variables
#  $engine (String): the name of the search engine used to search.
urlbar-group-recent-searches =
  .label = Recent searches

# A label shown above the Shortcuts aka Top Sites group in the urlbar results
# if there's another result before that group. This should be consistent with
# addressbar-locbar-shortcuts-option.
urlbar-group-shortcuts =
  .label = Shortcuts

# The header shown above trending results.
# Variables:
#  $engine (String): the name of the search engine providing the trending suggestions
urlbar-group-trending =
  .label = Trending on { $engine }

# The result menu labels shown next to trending results.
urlbar-result-menu-trending-dont-show3 = Don’t show trending searches
    .accesskey = o

## Reader View toolbar buttons

# This should match menu-view-enter-readerview in menubar.ftl
reader-view-enter-button =
    .aria-label = Enter Reader View
# This should match menu-view-close-readerview in menubar.ftl
reader-view-close-button =
    .aria-label = Close Reader View

## Picture-in-Picture urlbar button
## Variables:
##   $shortcut (String) - Keyboard shortcut to execute the command.

picture-in-picture-urlbar-button-open =
 .tooltiptext = Open Picture-in-Picture ({ $shortcut })

picture-in-picture-urlbar-button-close =
 .tooltiptext = Close Picture-in-Picture ({ $shortcut })

# Used instead of picture-in-picture-urlbar-button-open and
# picture-in-picture-urlbar-button-close while Picture-in-Picture has no
# keyboard shortcut, for example after it was removed in about:keyboard.
picture-in-picture-urlbar-button-open-without-shortcut =
 .tooltiptext = Open Picture-in-Picture
picture-in-picture-urlbar-button-close-without-shortcut =
 .tooltiptext = Close Picture-in-Picture

picture-in-picture-panel-header = Picture-in-Picture
picture-in-picture-panel-headline = This website does not recommend Picture-in-Picture
picture-in-picture-panel-body = Videos might not display as the developer intended while Picture-in-Picture is enabled.
picture-in-picture-enable-toggle =
  .label = Enable anyway

## Full Screen and Pointer Lock UI

# Please ensure that the domain stays in the `<span data-l10n-name="domain">` markup.
# Variables
#  $domain (String): the domain that is full screen, e.g. "mozilla.org"
fullscreen-warning-domain = <span data-l10n-name="domain">{ $domain }</span> is now full screen
fullscreen-warning-no-domain = This document is now full screen


fullscreen-exit-button = Exit Full Screen (Esc)
# "esc" is lowercase on mac keyboards, but uppercase elsewhere.
fullscreen-exit-mac-button = Exit Full Screen (esc)

fullscreen-keyboardlock-exit-button = Exit Full Screen (Press and hold Esc)
# "esc" is lowercase on mac keyboards, but uppercase elsewhere.
fullscreen-keyboardlock-exit-mac-button = Exit Full Screen (Press and hold esc)

# Please ensure that the domain stays in the `<span data-l10n-name="domain">` markup.
# Variables
#  $domain (String): the domain that is using pointer-lock, e.g. "mozilla.org"
pointerlock-warning-domain = <span data-l10n-name="domain">{ $domain }</span> has control of your pointer. Press Esc to take back control.
pointerlock-warning-no-domain = This document has control of your pointer. Press Esc to take back control.

## Bookmarks panels, menus and toolbar

bookmarks-manage-bookmarks =
  .label = Manage bookmarks
bookmarks-recent-bookmarks-panel-subheader = Recent bookmarks
bookmarks-toolbar-chevron =
  .tooltiptext = Show more bookmarks
bookmarks-sidebar-content =
  .aria-label = Bookmarks
bookmarks-menu-button =
  .label = Bookmarks menu
bookmarks-other-bookmarks-menu =
  .label = Other bookmarks
bookmarks-mobile-bookmarks-menu =
  .label = Mobile bookmarks

## Variables:
##   $isVisible (boolean): if the specific element (e.g. bookmarks sidebar,
##                         bookmarks toolbar, etc.) is visible or not.

bookmarks-tools-sidebar-visibility =
  .label = { $isVisible ->
     [true] Hide bookmarks sidebar
    *[other] View bookmarks sidebar
  }
bookmarks-tools-toolbar-visibility-menuitem =
  .label = { $isVisible ->
     [true] Hide Bookmarks Toolbar
    *[other] View Bookmarks Toolbar
  }
bookmarks-tools-toolbar-visibility-panel =
  .label = { $isVisible ->
     [true] Hide bookmarks toolbar
    *[other] Show bookmarks toolbar
  }

##

bookmarks-search =
  .label = Search bookmarks
bookmarks-tools =
  .label = Bookmarking Tools
bookmarks-subview-edit-bookmark =
  .label = Edit this bookmark…

# The aria-label is a spoken label that should not include the word "toolbar" or
# such, because screen readers already know that this container is a toolbar.
# This avoids double-speaking.
bookmarks-toolbar =
  .toolbarname = Bookmarks Toolbar
  .accesskey = B
  .aria-label = Bookmarks
bookmarks-toolbar-menu =
  .label = Bookmarks toolbar
bookmarks-toolbar-placeholder =
  .title = Bookmarks toolbar items
bookmarks-toolbar-placeholder-button =
  .label = Bookmarks toolbar items

# "Bookmark" is a verb, as in "Add current tab to bookmarks".
bookmarks-subview-bookmark-tab =
  .label = Bookmark current tab…

## Library Panel items

library-bookmarks-menu =
  .label = Bookmarks

## Repair text encoding toolbar button

repair-text-encoding-button =
  .label = Repair text encoding
  .tooltiptext = Guess correct text encoding from page content

## Customize Toolbar Buttons

# Variables:
#  $shortcut (String): keyboard shortcut to open settings (only on macOS)
toolbar-settings-button =
  .label = Settings
  .tooltiptext = { PLATFORM() ->
      [macos] Open settings ({ $shortcut })
     *[other] Open settings
  }

toolbar-overflow-customize-button =
  .label = Customize toolbar…
  .accesskey = C

toolbar-button-email-link =
  .label = Email link
  .tooltiptext = Email a link to this page

toolbar-button-logins =
  .label = Passwords
  .tooltiptext = View and manage your saved passwords

qrcode-panel-error =
    .message = Failed to generate QR code. Please try again.

qrcode-copy-button =
    .label = Copy
qrcode-copy-success =
    .message = QR code copied to clipboard.
qrcode-copy-error =
    .message = Failed to copy QR code.

qrcode-save-button =
    .label = Save

## Default filenames used when saving a QR code. The file extension (.png)
## is added automatically.

qrcode-save-filename-base = qrcode
# Variables:
#  $domain (String): The current page's domain used in the suggested filename.
qrcode-save-filename-with-domain-base = qrcode-{ $domain }

##

qrcode-window-title = QR Code
qrcode-dialog-title = QR Code
qrcode-dialog-title-download-mobile = Download { -brand-product-name } for mobile
qrcode-image =
    .aria-label = QR code
qrcode-close-button =
    .aria-label = Close

## Variables:
##  $shortcut (String): keyboard shortcut to perform the action

toolbar-button-save-page =
  .label = Save page
  .tooltiptext = Save this page ({ $shortcut })

toolbar-button-open-file =
  .label = Open file
  .tooltiptext = Open a file ({ $shortcut })

toolbar-button-synced-tabs =
  .label = Synced tabs
  .tooltiptext = Show tabs from other devices

toolbar-button-send-tab =
  .label = Send tab
  .tooltiptext = Send current tab to another device

toolbar-button-new-private-window =
  .label = New private window
  .tooltiptext = Open a new private browsing window ({ $shortcut })

toolbar-button-share-tab =
  .label = Share
  .tooltiptext = Share this page

toolbar-button-tab-groups =
  .label = Tab groups
  .tooltiptext = Show your tab groups

toolbar-button-history =
  .label = History
  .tooltiptext = Show your history ({ $shortcut })

toolbar-button-find =
  .label = Find
  .tooltiptext = Find in this page ({ $shortcut })

toolbar-button-developer =
  .label = Developer
  .tooltiptext = Open Web developer tools ({ $shortcut })

toolbar-button-forget =
  .label = Forget
  .tooltiptext = Forget about some browsing history

toolbar-zoom-controls =
  .label = Zoom Controls
  .title = Zoom controls

toolbar-button-zoom-out =
  .label = Zoom out
  .tooltiptext = Zoom out ({ $shortcut })

toolbar-button-zoom-reset-tooltip = Reset zoom level ({ $shortcut })

toolbar-button-zoom-in =
  .label = Zoom in
  .tooltiptext = Zoom in ({ $shortcut })

toolbar-edit-controls =
  .label = Edit controls
  .title = Edit controls

toolbar-button-cut =
  .label = Cut
  .tooltiptext = Cut ({ $shortcut })

toolbar-button-copy =
  .label = Copy
  .tooltiptext = Copy ({ $shortcut })

toolbar-button-paste =
  .label = Paste
  .tooltiptext = Paste ({ $shortcut })

## Used instead of the toolbar button messages above while the keyboard
## shortcut of the button's command is removed, for example in about:keyboard.

toolbar-button-save-page-without-shortcut =
  .label = Save page
  .tooltiptext = Save this page

toolbar-button-open-file-without-shortcut =
  .label = Open file
  .tooltiptext = Open a file

toolbar-button-new-private-window-without-shortcut =
  .label = New private window
  .tooltiptext = Open a new private browsing window

toolbar-button-history-without-shortcut =
  .label = History
  .tooltiptext = Show your history

toolbar-button-find-without-shortcut =
  .label = Find
  .tooltiptext = Find in this page

toolbar-button-developer-without-shortcut =
  .label = Developer
  .tooltiptext = Open Web developer tools

toolbar-button-zoom-out-without-shortcut =
  .label = Zoom out
  .tooltiptext = Zoom out

toolbar-button-zoom-reset-without-shortcut-tooltip = Reset zoom level

toolbar-button-zoom-in-without-shortcut =
  .label = Zoom in
  .tooltiptext = Zoom in

## Tooltips of toolbar buttons and menu items that show the keyboard shortcut
## of their command. They are replaced by the name of the button or menu item
## while the shortcut is removed, for example in about:keyboard.
## Variables:
##   $shortcut (String) - The keyboard shortcut, e.g. "Ctrl+R".

dynamic-shortcut-tooltip-bookmarks-menu = Show your bookmarks ({ $shortcut })
dynamic-shortcut-tooltip-reload = Reload current page ({ $shortcut })
dynamic-shortcut-tooltip-stop = Stop loading this page ({ $shortcut })
dynamic-shortcut-tooltip-downloads = Display the progress of ongoing downloads ({ $shortcut })
dynamic-shortcut-tooltip-fullscreen = Display the window in full screen ({ $shortcut })
dynamic-shortcut-tooltip-new-window = Open a new window ({ $shortcut })
# Also used as the accessible name of the new tab button in the tab strip.
dynamic-shortcut-tooltip-new-tab = Open a new tab ({ $shortcut })
dynamic-shortcut-tooltip-new-tab-container =
    Open a new tab ({ $shortcut })
    Press and hold to open a new container tab
# Tooltip of the zoom level button in the address bar.
dynamic-shortcut-tooltip-urlbar-zoom-reset = Reset zoom level ({ $shortcut })
# Tooltip of the zoom reset button in the app menu.
dynamic-shortcut-tooltip-zoom-reset = Reset zoom level ({ $shortcut })
dynamic-shortcut-tooltip-zoom-in = Zoom in ({ $shortcut })
dynamic-shortcut-tooltip-zoom-out = Zoom out ({ $shortcut })
dynamic-shortcut-tooltip-reader-mode = Toggle reader view ({ $shortcut })

## Tooltip of the new tab button when containers are enabled and clicking the
## button always opens the container menu.

dynamic-shortcut-tooltip-new-tab-always-container = Select container to open a new tab

## EME notification panel

eme-notifications-drm-content-playing = Some audio or video on this site uses DRM software, which may limit what { -brand-short-name } can let you do with it.
eme-notifications-drm-content-playing-manage = Manage settings
eme-notifications-drm-content-playing-manage-accesskey = M
eme-notifications-drm-content-playing-dismiss = Dismiss
eme-notifications-drm-content-playing-dismiss-accesskey = D

## Notification bars for media playback issues

eme-notifications-drm-content-disabled-message = You must enable DRM to play some audio or video on this page.
eme-notifications-drm-content-disabled-button =
    .label = Enable DRM
    .accesskey = E
eme-notifications-drm-content-cdm-installing-message = { -brand-short-name } is installing components needed to play the audio or video on this page. Please try again later.

decoder-doctor-no-codecs-linux-message = To play video, you may need to install the required video codecs.
decoder-doctor-no-hw-acceleration-message = To improve video quality, you may need to install Microsoft’s Media Feature Pack.
decoder-doctor-no-pulse-audio-message = To play audio, you may need to install the required PulseAudio software.
decoder-doctor-unsupported-libavcodec-message = libavcodec may be vulnerable or is not supported, and should be updated to play video.
decoder-doctor-decode-error-message = An error occurred while decoding a media resource.
decoder-doctor-decode-warning-message = A recoverable error occurred while decoding a media resource.
decoder-doctor-learn-how-link = Learn how
decoder-doctor-report-issue-button =
    .label = Report site issue
    .accesskey = R

# Variables:
#   $pluginName (String) - The name of the media plugin that crashed (for example, “Widevine Content Decryption Module”).
plugin-crashed-notification-message = The { $pluginName } plugin has crashed.
plugin-crashed-notification-reload-button =
    .label = Reload page
    .accesskey = R
plugin-crashed-notification-submit-button =
    .label = Submit a crash report
    .accesskey = S

## Notification bar shown after the user chooses to visit a site flagged by Safe Browsing

safebrowsing-deceptive-site-message = Deceptive Site!
safebrowsing-reported-attack-site-message = Reported Attack Site!
safebrowsing-reported-unwanted-site-message = Reported Unwanted Software Site!
safebrowsing-reported-harmful-site-message = Reported Harmful Site!
safebrowsing-get-me-out-of-here-button =
    .label = Get me out of here!
    .accesskey = G
safebrowsing-not-a-deceptive-site-button =
    .label = This isn’t a deceptive site…
    .accesskey = D
safebrowsing-not-an-attack-site-button =
    .label = This isn’t an attack site…
    .accesskey = A

## Notification bar shown when a captive portal is blocking network access
## and requires the user to log in before browsing.

captive-portal-info-message = You must log in to this network before you can access the Internet.
# Shown in all tabs except the login page tab. Clicking it shows the portal
# login page tab.
captive-portal-show-login-page-button =
    .label = Open network login page

## Notification bar shown when the user tries to visit a local host, but a
## search page was already loaded for the given word by the time the DNS
## request recognized it.
## Variables:
##   $hostName (String) - The recognized host (for example, “http://example/”).

keyword-uri-fixup-message = Did you mean to go to { $hostName }?
keyword-uri-fixup-go-to-button =
    .label = Yes, take me to { $hostName }
    .accesskey = Y

## Password save/update panel

panel-save-update-username-2 =
    .label = Username
panel-save-update-password-2 =
    .label = Password

##

# Caption shown in the native macOS share picker for the items being shared.
# Variables:
#   $count (Number) - The number of links being shared.
menu-share-links =
    .label =
        { $count ->
            [one] { $count } Link
           *[other] { $count } Links
        }
# macOS-only item that opens the system share picker, used when a single link
# is shared. "AirDrop" and "Messages" are names of macOS apps, so they should
# match the macOS translation of those names where possible.
menu-share-mac-picker-single =
    .label = AirDrop, Messages, and More…
    .accesskey = M
# macOS-only item that opens the system share picker, used when more than one
# link is shared. AirDrop is not mentioned here because it can only share a
# single URL. "Messages" and "Mail" are names of macOS apps, so they should
# match the macOS translation of those names where possible.
menu-share-mac-picker-multiple =
    .label = Messages, Mail, and More…
    .accesskey = M
# Share entry in the addressbar context menu. Opens the macOS share picker
# directly, hence the ellipsis.
urlbar-share-url =
    .label = Share…
    .accesskey = h
# Variables:
#   $count (Number) - The number of links that will be copied.
menu-share-copy-links =
    .label =
        { $count ->
            [one] Copy Link
           *[other] Copy { $count } Links
        }
    .accesskey = L
menu-share-windows2 =
    .label = More Options
    .accesskey = M
ui-tour-info-panel-close =
    .tooltiptext = Close

## Variables:
##  $uriHost (String): URI host for which the popup was allowed or blocked.

popups-infobar-allow2 =
    .label = Allow pop-ups and third-party redirects for { $uriHost }
    .accesskey = p

##

popups-infobar-dont-show-message2 =
    .label = Don’t show this message when pop-ups or third-party redirects are blocked
    .accesskey = D

edit-popup-settings2 =
    .label = Manage pop-up and third-party redirect settings…
    .accesskey = M

picture-in-picture-hide-toggle =
    .label = Hide Picture-in-Picture Toggle
    .accesskey = H

## Since the default position for PiP controls does not change for RTL layout,
## right-to-left languages should use "Left" and "Right" as in the English strings,

picture-in-picture-move-toggle-right =
    .label = Move Picture-in-Picture Toggle to Right Side
    .accesskey = R

picture-in-picture-move-toggle-left =
    .label = Move Picture-in-Picture Toggle to Left Side
    .accesskey = L

##

# Navigator Toolbox

# This string is a spoken label that should not include
# the word "toolbar" or such, because screen readers already know that
# this container is a toolbar. This avoids double-speaking.
navbar-accessible =
    .aria-label = Navigation

navbar-downloads =
    .label = Downloads

navbar-overflow-2 =
    .tooltiptext = More tools

# Variables:
#   $shortcut (String): keyboard shortcut to print the page
navbar-print =
    .label = Print
    .tooltiptext = Print this page… ({ $shortcut })

# Used instead of navbar-print while the keyboard shortcut for printing is
# removed, for example in about:keyboard.
navbar-print-without-shortcut =
    .label = Print
    .tooltiptext = Print this page…

navbar-home =
    .label = Home
    .tooltiptext = { -brand-short-name } Home Page

navbar-library =
    .label = Library
    .tooltiptext = View history, saved bookmarks, and more

navbar-search =
    .title = Search

# Name for the tabs toolbar as spoken by screen readers. The word
# "toolbar" is appended automatically and should not be included in
# in the string
tabs-toolbar =
    .aria-label = Browser tabs

tabs-toolbar-new-tab =
    .label = New Tab

tabs-toolbar-list-all-tabs-2 =
    .label = Search and manage tabs
    .tooltiptext = Search and manage tabs

## Drop indicator text for pinned tabs when no tabs are pinned.

pinned-tabs-drop-indicator = Drop tab here to pin

## Infobar shown when the user tries to open a file picker and file pickers are blocked by enterprise policy

filepicker-blocked-infobar = Your organization has blocked access to local files on this computer

## Address bar result shown when someone who used the Extensions and Themes
## keyboard shortcut presses that shortcut after it moved to Search Tabs.
## Variables:
##   $searchTabsShortcut (String) - The Search Tabs keyboard shortcut, e.g. "Ctrl+Shift+A".
##   $addonsShortcut (String) - The Extensions and Themes keyboard shortcut, e.g. "Ctrl+Shift+F".

urlbar-addons-shortcut-moved-title = { $searchTabsShortcut } now searches tabs
urlbar-addons-shortcut-moved-description = To open extensions and themes, use { $addonsShortcut }.
urlbar-addons-shortcut-moved-change-shortcuts = Manage shortcuts
urlbar-addons-shortcut-moved-dismiss = Got it

## Mozilla data reporting notification (Telemetry, Firefox Health Report, etc)

data-reporting-notification-message = { -brand-short-name } automatically sends some data to { -vendor-short-name } so that we can improve your experience.
data-reporting-notification-button =
    .label = Choose What I Share
    .accesskey = C

# Label for the indicator shown in the private browsing window titlebar.
private-browsing-indicator-label = Private browsing

# Tooltip for the indicator shown in the private browsing window titlebar.
private-browsing-indicator-tooltip =
    .tooltiptext = Private browsing

# Tooltip for the private browsing indicator button that opens the info panel.
private-browsing-indicator-button =
    .tooltiptext = Private browsing info

# Title shown in the private browsing info panel.
private-browsing-info-panel-title = You’re in a Private Window

# Body copy shown in the private browsing info panel. The learn-more link text
# is embedded in the sentence.
private-browsing-info-panel-description = This helps keep your browsing hidden from others on this device, but doesn’t make you invisible online. <a data-l10n-name="learn-more">Who might be able to see my activity?</a>

# Tooltip for the indicator shown in the window titlebar when content analysis is active.
# Variables:
#   $agentName (String): The name of the DLP agent that is connected
content-analysis-indicator-tooltip =
    .tooltiptext = Data Loss Prevention (DLP) by { $agentName }. Click for more info.
content-analysis-panel-title2 = Data loss prevention
# Variables:
#   $agentName (String): The name of the DLP agent that is connected
content-analysis-panel-text-styled2 = Your organization uses <b>{ $agentName }</b> to control how sensitive data may be shared. <a data-l10n-name="info">Learn more</a>

## Unified extensions (toolbar) button

unified-extensions-button =
    .label = Extensions
    .tooltiptext = Extensions

## Unified extensions button when permission(s) are needed.
## Note that the new line is intentionally part of the tooltip.

unified-extensions-button-permissions-needed =
    .label = Extensions
    .tooltiptext =
        Extensions
        Permissions needed

## Unified extensions button when some extensions are quarantined.
## Note that the new line is intentionally part of the tooltip.

unified-extensions-button-quarantined =
    .label = Extensions
    .tooltiptext =
        Extensions
        Some extensions are not allowed

## Unified extensions button when some extensions are disabled (e.g. through add-ons blocklist).
## Note that the new line is intentionally part of the tooltip.

unified-extensions-button-blocklisted =
    .label = Extensions
    .tooltiptext =
        Extensions
        Some extensions are disabled

## Private browsing reset button

reset-pbm-toolbar-button2 =
    .label = Clear private session
    .tooltiptext = Clear private session
reset-pbm-panel-heading2 = Clear data and start a fresh private session?
reset-pbm-panel-description3 = This clears your history and cookies, and signs you out of sites. Your Private Windows will close, and a fresh one will open.
reset-pbm-panel-always-ask-checkbox =
     .label = Always ask me
     .accesskey = A
reset-pbm-panel-cancel-button =
    .label = Cancel
    .accesskey = C
reset-pbm-panel-confirm-button2 =
    .label = Clear private session
    .accesskey = l
reset-pbm-panel-complete = Private session data deleted

## Fire button. Clears the whole browsing session, then closes every window and
## opens a new one.

fire-button-toolbar-button2 =
    .label = Delete some or all data
    .tooltiptext = Delete some or all of your browsing data
fire-button-panel-heading = Delete all browsing data?
fire-button-panel-description = This deletes history, cookies, and site data. You’ll be signed out of sites. This window will close, and { -brand-short-name } will open a new one.
fire-button-panel-choose-description = If you don’t want to delete everything, choose specific data instead.
# Opens the "Delete browsing data" dialog, where the user picks
# which kinds of data to delete. The trailing ellipsis marks that a dialog
# follows rather than the action happening immediately.
fire-button-panel-choose-link = Choose…
fire-button-panel-cancel-button =
    .label = Cancel
    .accesskey = C
fire-button-panel-confirm-button =
    .label = Delete all
    .accesskey = D
fire-button-panel-complete = Browsing data deleted

## Autorefresh blocker

refresh-blocked-refresh-label = { -brand-short-name } prevented this page from automatically reloading.
refresh-blocked-redirect-label = { -brand-short-name } prevented this page from automatically redirecting to another page.

refresh-blocked-allow =
    .label = Allow
    .accesskey = A

## Firefox Relay integration

firefox-relay-offer-why-to-use-relay = Our secure, easy-to-use masks protect your identity and prevent spam by hiding your email address.

# Variables:
#  $useremail (String): user email that will receive messages
firefox-relay-offer-what-relay-provides = All emails sent to your email masks will be forwarded to <strong>{ $useremail }</strong> (unless you decide to block them).

firefox-relay-offer-legal-notice = By clicking “Use email mask”, you agree to the <label data-l10n-name="tos-url">Terms of Service</label> and <label data-l10n-name="privacy-url">Privacy Notice</label>.
firefox-relay-offer-legal-notice-1 = By signing up and creating an email mask, you agree to the <label data-l10n-name="tos-url">Terms of Service</label> and <label data-l10n-name="privacy-url">Privacy Notice</label>.

## Add-on Pop-up Notifications

popup-notification-addon-install-unsigned =
    .value = (Unverified)
popup-notification-xpinstall-prompt-learn-more = Learn more about installing add-ons safely

popup-notification-xpinstall-prompt-block-url = See details

# Note: Access key is set to p to match "private" in the corresponding localized label.
popup-notification-addon-privatebrowsing-checkbox2 =
    .label = Allow extension to run in private windows
    .accesskey = p

# This string is similar to `webext-perms-description-data-long-technicalAndInteraction`
# but it is used in the install prompt, and it needs an access key.
popup-notification-addon-technical-and-interaction-checkbox =
    .label = Share technical and interaction data with extension developer
    .accesskey = S

## Pop-up warning

# Variables:
#   $popupCount (Number): the number of pop-ups blocked.
popup-warning-message =
    { $popupCount ->
        [1] { -brand-short-name } prevented this site from opening a pop-up window.
       *[other] { -brand-short-name } prevented this site from opening { $popupCount } pop-up windows.
    }

# Variables:
#   $popupCount (Number): the number of pop-ups blocked.
redirect-warning-with-popup-message =
    { $popupCount ->
        [0] { -brand-short-name } prevented this site from redirecting.
        [1] { -brand-short-name } prevented this site from opening a pop-up window and redirecting.
       *[other] { -brand-short-name } prevented this site from opening { $popupCount } pop-up windows and redirecting.
    }

# The singular form is left out for English, since the number of blocked pop-ups is always greater than 1.
# Variables:
#   $popupCount (Number): the number of pop-ups blocked.
popup-warning-exceeded-message =
    { $popupCount ->
       *[other] { -brand-short-name } prevented this site from opening more than { $popupCount } pop-up windows.
    }

# Variables:
#   $popupCount (Number): the number of pop-ups blocked.
popup-warning-exceeded-with-redirect-message =
    { $popupCount ->
       *[other] { -brand-short-name } prevented this site from opening more than { $popupCount } pop-up windows and redirecting.
    }

popup-warning-button =
    .label =
        { PLATFORM() ->
            [windows] Options
           *[other] Preferences
        }
    .accesskey =
        { PLATFORM() ->
            [windows] O
           *[other] P
        }

# Variables:
#   $popupURI (String): the URI for the pop-up window
popup-show-popup-menuitem =
    .label = Show “{ $popupURI }”

# Variables:
#   $redirectURI (String): the URI for the redirect
popup-trigger-redirect-menuitem =
    .label = Show “{ $redirectURI }”

## File-picker crash notification ("FilePickerCrashed.sys.mjs")

file-picker-failed-open = The Windows file-dialog could not be opened. No file or folder could be selected.
#   $path (string): The full path to which the file will be saved (e.g., 'C:\Users\Default User\Downloads\readme.txt').
file-picker-failed-save-somewhere = The Windows file-dialog could not be opened. The file will be saved to { $path }.
file-picker-failed-save-nowhere = The Windows file-dialog could not be opened. No default folder could be found; the file will not be saved.

file-picker-crashed-open = The Windows file-dialog has crashed. No file or folder could be selected.
#   $path (string): The full path to which the file will be saved (e.g., 'C:\Users\Default User\Downloads\readme.txt').
file-picker-crashed-save-somewhere = The Windows file-dialog has crashed. The file will be saved to { $path }.
file-picker-crashed-save-nowhere = The Windows file-dialog has crashed. No default folder could be found; the file will not be saved.

# Button used with file-picker-crashed-save-default. Opens the folder in Windows
# Explorer, with the saved file selected and in focus.
#
# The wording here should be consistent with the Windows variant of
# `downloads-cmd-show-menuitem-2` and similar messages.

file-picker-crashed-show-in-folder =
    .label = Show in Folder
    .accessKey = F

## Unsigned add-ons notification

unsigned-addons-disabled-message = One or more installed add-ons cannot be verified and have been disabled.
unsigned-addons-disabled-learn-more =
    .label = Learn More
    .accesskey = L

## Process hang notification ("ProcessHangMonitor.sys.mjs")

process-hang-selected-tab-message = This page is slowing down { -brand-short-name }. To speed up your browser, stop this page.
process-hang-nonspecific-tab-message = A web page is slowing down { -brand-short-name }. To speed up your browser, stop that page.
# Variables:
#   $title (String): the title of the tab.
process-hang-specific-tab-message = “{ $title }” is slowing down { -brand-short-name }. To speed up your browser, stop that page.
# Variables:
#   $addonName (String): the name of the extension.
process-hang-addon-message = “{ $addonName }” is slowing down { -brand-short-name }. To speed up your browser, stop that extension.
process-hang-addon-learn-more =
    .value = Learn more
process-hang-stop-button =
    .label = Stop
    .accesskey = S

## Onboarding Finish Setup checklist

onboarding-aw-finish-setup-button =
    .label = Finish setup
    .tooltiptext = Finish setting up { -brand-short-name }

onboarding-checklist-button-label = Finish setup

## The urlbar trust icon & panel

# LOCALIZATION NOTE (trustpanel-urlbar-notsecure-label):
# Keep this string as short as possible, this is displayed in the URL bar
# use a synonym for "safe" or "private" if "secure" is too long.
urlbar-trust-icon-notsecure-label = Not Secure

# Keep this string as short as possible, this is displayed in the URL bar
# Variables
#  $count (number): the number of trackers blocked.
urlbar-trust-icon-trackers-blocked-longform-label = { $count ->
  [one] { $count } tracker blocked
  *[other] { $count } trackers blocked
}

# Variables:
#   $count (Number) - Number of trackers blocked on the current site.
urlbar-trust-icon-trackers-blocked-tooltip = { $count ->
  [one] { $count } tracker blocked on this site
  *[other] { $count } trackers blocked on this site
}
urlbar-trust-icon-no-trackers-found-tooltip = No trackers found on this site
urlbar-trust-icon-tracking-protection-off-tooltip = Tracking protection is off for this site

trustpanel-etp-label-enabled = Enhanced Tracking Protection is on
trustpanel-etp-label-disabled = Enhanced Tracking Protection is off

trustpanel-etp-label-redesign = Enhanced Tracking Protection

# Variables
#  $host (String): the hostname of the site that is being displayed.
trustpanel-etp-toggle-on =
  .aria-label = Enhanced Tracking Protection: On for { $host }
# Variables
#  $host (String): the hostname of the site that is being displayed.
trustpanel-etp-toggle-off =
  .aria-label = Enhanced Tracking Protection: Off for { $host }

trustpanel-etp-description-enabled = If something looks broken on this site, try turning off protections.
trustpanel-etp-description-disabled = { -brand-product-name } thinks companies should follow you less. We block as many trackers as we can when you turn on protections.

trustpanel-trackercount-label = Show trackers blocked in address bar
trustpanel-trackercount-toggle =
    .aria-label = Show trackers blocked in address bar

trustpanel-connection-label-secure = Connection secure
trustpanel-connection-label-insecure = Connection not secure

trustpanel-header-enabled = { -brand-product-name } is on guard
trustpanel-description-enabled2 = You’re protected. If we spot something, we’ll let you know.
trustpanel-header-enabled-insecure = Be careful on this site
trustpanel-description-enabled-insecure = { -brand-product-name } noticed something suspicious.

trustpanel-header-disabled = You turned off protections
trustpanel-description-disabled = { -brand-product-name } is off-duty. We suggest turning protections back on.

trustpanel-clear-cookies-button = Clear cookies and site data
trustpanel-delete-site-data-button = Delete site data
trustpanel-fix-site-issue-button = Fix site issue
trustpanel-privacy-link = Privacy Settings
trustpanel-manage-settings-button = Manage settings

# Variables
#  $host (String): the hostname of the site that is being displayed.
trustpanel-clear-cookies-header =
    .title = Clear cookies and site data for { $host }

trustpanel-clear-cookies-description = Removing cookies and site data might log you out of websites and clear shopping carts.

trustpanel-clear-cookies-subview-button-clear = Clear
trustpanel-clear-cookies-subview-button-cancel = Cancel

# Variables
#  $host (String): the hostname of the site that is being displayed.
trustpanel-clear-cookies-header-redesign =
    .title = Delete site data for { $host }

trustpanel-clear-cookies-description-redesign = You’ll be signed out of sites. It may clear shopping carts.

# Variables
#  $host (String): the hostname of the site that is being displayed.
trustpanel-site-information-header =
    .title = Connection protections for { $host }

# Variables
#  $host (String): the hostname of the site that is being displayed.
trustpanel-connection-info-header =
    .title = Connection info for { $host }

trustpanel-connection-secure = This site’s connection is secure.
trustpanel-connection-not-secure = This site’s connection isn’t secure.
trustpanel-connection-not-secure-description = Avoid entering info like passwords or credit cards to help protect them from being stolen.

trustpanel-siteinformation-morelink = More site information

trustpanel-blocker-see-all = See All
trustpanel-blocker-see-trackers-button = See trackers

# Variables
#  $host (String): the hostname of the site that is being displayed.
trustpanel-blocker-header =
    .title = Tracking protections for { $host }

## Variables
##  $count (String): the number of trackers blocked.

trustpanel-blocker-section-header2 = { $count ->
  [one] <span data-l10n-name="count">{ $count }</span> Tracker blocked on this site
  *[other] <span data-l10n-name="count">{ $count }</span> Trackers blocked on this site
}
trustpanel-blocker-description = { -brand-product-name } thinks companies should follow you less. So we block as many as we can.

##  $count (String): the number of trackers blocked.

trustpanel-blocker-section-header2-redesign = { $count ->
  [one] { -brand-short-name } blocked <span data-l10n-name="count">{ $count }</span> tracker on this site
  *[other] { -brand-short-name } blocked <span data-l10n-name="count">{ $count }</span> trackers on this site
}
trustpanel-blocker-description-redesign = These trackers were blocked from collecting info about your browsing.

trustpanel-no-trackers-header-redesign = No trackers found on this site
trustpanel-no-trackers-description-redesign = { -brand-short-name } checked for known trackers and didn’t find any.

trustpanel-etp-off-description-redesign = Turn on protections and { -brand-short-name } will block known trackers from collecting info about your browsing.

trustpanel-blocked-header = { -brand-product-name } blocked these things for you:
trustpanel-tracking-header = { -brand-product-name } allowed these things so sites don’t break:
trustpanel-tracking-description = Without trackers, some buttons, forms, and login fields might not work.
trustpanel-insecure-section-header = Your connection isn’t secure
trustpanel-insecure-description = The data you’re sending to this site isn’t encrypted. It could be viewed, stolen, or altered.

# Title of the subview opened by trustpanel-fix-site-issue-button.
trustpanel-site-issue-header =
    .title = Site not working? Try these steps.
# Shown when the user reports that the current site isn’t working. It
# introduces a bulleted list of features (trustpanel-site-issue-step-*) that
# can break sites: turning them off one at a time helps the user find out
# whether one of them causes the problem.
trustpanel-site-issue-steps-intro = Turn these off to see if it fixes the issue:
trustpanel-report-broken-site-button = Report broken site
trustpanel-report-broken-site-description = Your report helps us improve { -brand-short-name } for everyone.

## Feature callout shown the first time the tracker count appears in the URL bar

urlbar-trust-icon-tracker-count-callout-title = Privacy that works for you
urlbar-trust-icon-tracker-count-callout-subtitle = { -brand-short-name } makes it harder for companies to keep tabs on you. Open the shield to see what trackers we blocked.

## Items of the bulleted list introduced by trustpanel-site-issue-steps-intro.
## Each one names a feature the user can turn off to check whether it causes
## the site issue.

trustpanel-site-issue-step-extensions = Extensions
trustpanel-site-issue-step-vpn = Built-in VPN
trustpanel-site-issue-step-etp = Enhanced Tracking Protection

## Variables
##  $count (String): the number of trackers blocked.

trustpanel-list-label-tracking-cookies = { $count ->
  [one] { $count } Cross-site tracking cookie
  *[other] { $count } Cross-site tracking cookies
}
trustpanel-list-label-tracking-content = Tracking content
trustpanel-list-label-fingerprinter =  { $count ->
  [one] { $count } Fingerprinters
  *[other] { $count } Fingerprinters
}
trustpanel-list-label-social-tracking = { $count ->
  [one] { $count } Social media tracker
  *[other] { $count } Social media trackers
}
trustpanel-list-label-cryptominer = { $count ->
  [one] { $count } Cryptominer
  *[other] { $count } Cryptominers
}
trustpanel-social-tracking-blocking-tab-header = { $count ->
  [one] { -brand-product-name } blocked { $count } social media tracker
  *[other] { -brand-product-name } blocked { $count } social media trackers
}
trustpanel-social-tracking-not-blocking-tab-header = { $count ->
  [one] { -brand-product-name } allowed { $count } social media tracker
  *[other] { -brand-product-name } allowed { $count } social media trackers
}

trustpanel-tracking-cookies-blocking-tab-header = { $count ->
  [one] { -brand-product-name } blocked { $count } cross-site tracking cookie
  *[other] { -brand-product-name } blocked { $count } cross-site tracking cookies
}
trustpanel-tracking-cookies-not-blocking-tab-header = { $count ->
  [one] { -brand-product-name } allowed { $count } cross-site tracking cookie
  *[other] { -brand-product-name } allowed { $count } cross-site tracking cookies
}

trustpanel-tracking-content-blocking-tab-header = { $count ->
  [one] { -brand-product-name } blocked { $count } tracker
  *[other] { -brand-product-name } blocked { $count } trackers
}
trustpanel-tracking-content-not-blocking-tab-header = { $count ->
  [one] { -brand-product-name } allowed { $count } tracker
  *[other] { -brand-product-name } allowed { $count } trackers
}
trustpanel-tracking-content-tab-list-header = These sites are trying to track you:

trustpanel-fingerprinter-blocking-tab-header = { $count ->
  [one] { -brand-product-name } blocked { $count } fingerprinter
  *[other] { -brand-product-name } blocked { $count } fingerprinters
}
trustpanel-fingerprinter-not-blocking-tab-header = { $count ->
  [one] { -brand-product-name } allowed { $count } fingerprinter
  *[other] { -brand-product-name } allowed { $count } fingerprinters
}
trustpanel-fingerprinter-list-header = These sites are trying to fingerprint you:

trustpanel-cryptominer-blocking-tab-header = { $count ->
  [one] { -brand-product-name } blocked { $count } cryptominer
  *[other] { -brand-product-name } blocked { $count } cryptominers
}
trustpanel-cryptominer-not-blocking-tab-header = { $count ->
  [one] { -brand-product-name } allowed { $count } cryptominer
  *[other] { -brand-product-name } allowed { $count } cryptominers
}
trustpanel-cryptominer-tab-list-header = These sites are trying to cryptomine:
# "account on this site" refers to the (breached) site the user is currently visiting, not a Mozilla Monitor account.
trustpanel-breachalerts-anonymous-breached-header = Have an account on this site?
trustpanel-breachalerts-anonymous-breached-description = { -brand-product-name } found that this site had a data breach in the last 12 months. Find out if you were affected.
trustpanel-breachalerts-anonymous-breached-button-dismiss = Dismiss
trustpanel-breachalerts-anonymous-breached-button-check-monitor = Start free scan

## Reduced Protection Infobar ("ReducedProtectionNotification.sys.mjs")

# "temporarily lower your tracking protection" refers to temporarily decreasing the amount of tracking protection.
reduced-protection-infobar-message = <strong>Site looks broken?</strong> Reload the page to temporarily lower your tracking protection.
reduced-protection-infobar-reload-button = Reload
  .accesskey = R
reduced-protection-infobar-never-show-button = Don’t show again
  .accesskey = D
