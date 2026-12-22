# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

## Built-in bookmark folders and Library queries

places-bookmarks-menu-folder-title = Bookmarks Menu
places-bookmarks-toolbar-folder-title = Bookmarks Toolbar
places-other-bookmarks-folder-title = Other Bookmarks
places-tags-folder-title = Tags
places-mobile-bookmarks-folder-title = Mobile Bookmarks
places-organizer-query-history = History
places-organizer-query-downloads = Downloads
places-organizer-query-all-bookmarks = All Bookmarks

## Containers generated when history is grouped by date

places-history-age-today = Today
places-history-age-yesterday = Yesterday
# Variables:
#   $days (Number) - Number of days included in the container.
places-history-age-last-days =
    { $days ->
        [one] Last { $days } day
       *[other] Last { $days } days
    }
places-history-age-this-month = This month
# Variables:
#   $months (Number) - Number of months after which visits are included in the container.
places-history-age-older-than-months =
    { $months ->
        [one] Older than { $months } month
       *[other] Older than { $months } months
    }

##

# Container for local files, used when history is grouped by site.
places-history-local-files = (local files)
