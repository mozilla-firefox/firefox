# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Strings used in the status bar of the DevTools Network Panel

# Tooltip for the performance button in the status bar
network-menu-summary-tooltip-perf =
    .title = Start performance analysis
network-menu-summary-tooltip-domcontentloaded =
    .title = Time when “DOMContentLoaded” event occurred
network-menu-summary-tooltip-load =
    .title = Time when “load” event occurred
# This label is displayed in the network table footer providing the
# number of requests
# Variables:
#   $requestCount (Number): The total number of requests.
network-menu-summary-requests-count =
    { $requestCount ->
        [0] No requests
        [one] { $requestCount } request
        *[other] { $requestCount } requests
    }
network-menu-summary-tooltip-requests-count =
    .title = Number of requests
# This label is displayed in the network table footer providing the
# transferred size.
# Variables:
#   $formattedContentSize (String): The formatted content size.
#   $formattedTransferredSize (String): The formatted transferred size.
network-menu-summary-transferred =
    { $formattedContentSize } / { $formattedTransferredSize } transferred
network-menu-summary-tooltip-transferred =
    .title = Size/transferred size of all requests
# This label is displayed in the network table footer providing the
# transfer time.
# Variables:
#   $formattedTime (String): The formatted transfer time.
network-menu-summary-finish = Finish: { $formattedTime }
network-menu-summary-tooltip-finish =
    .title = Total time needed to load all requests

## Context menu of a request in the request list of the DevTools Network Panel.
## Copy Value opens a submenu of the Copy items.

network-request-list-copy-value =
    .label = Copy Value
    .accesskey = C
network-request-list-copy-url =
    .label = Copy URL
    .accesskey = U
network-request-list-copy-url-params =
    .label = Copy URL Parameters
    .accesskey = P
# Variables:
#   $method (String): The HTTP method of the request, e.g. POST, PATCH, PUT or DELETE.
network-request-list-copy-request-data =
    .label = Copy { $method } Data
    .accesskey = D
network-request-list-copy-data-as-text =
    .label = Copy as text
    .accesskey = T
network-request-list-copy-data-as-b64 =
    .label = Copy as Base64
    .accesskey = B
network-request-list-copy-data-as-hex =
    .label = Copy as HEX
    .accesskey = H
# The capitalization of “cURL” is part of the official name and should be used
# throughout all languages. http://en.wikipedia.org/wiki/CURL
network-request-list-copy-as-curl =
    .label = Copy as cURL
    .accesskey = C
# Shown on Windows instead of network-request-list-copy-as-curl, together with
# network-request-list-copy-as-curl-posix.
network-request-list-copy-as-curl-windows =
    .label = Copy as cURL (Windows)
    .accesskey = C
network-request-list-copy-as-curl-posix =
    .label = Copy as cURL (POSIX)
    .accesskey = X
network-request-list-copy-as-powershell =
    .label = Copy as PowerShell
    .accesskey = S
network-request-list-copy-as-fetch =
    .label = Copy as Fetch
    .accesskey = F
network-request-list-copy-request-headers =
    .label = Copy Request Headers
    .accesskey = q
network-request-list-copy-response-headers =
    .label = Copy Response Headers
    .accesskey = n
network-request-list-copy-response =
    .label = Copy Response
    .accesskey = R
network-request-list-copy-image-as-data-uri =
    .label = Copy Image as Data URI
    .accesskey = I
network-request-list-copy-all-as-har =
    .label = Copy All as HAR
    .accesskey = o
network-request-list-save-as-har =
    .label = Save as HAR
    .accesskey = R
network-request-list-save-all-as-har =
    .label = Save All as HAR
    .accesskey = H
network-request-list-save-response-as =
    .label = Save Response As
    .accesskey = v
# Resends the request immediately.
network-request-list-resend =
    .label = Resend
    .accesskey = n
# Opens a form to edit and resend the request.
network-request-list-edit-and-resend =
    .label = Edit and Resend
    .accesskey = E
# Blocks any requests matching the URL of the request. Only one of Block URL
# and Unblock URL is shown.
network-request-list-block-url =
    .label = Block URL
    .accesskey = B
network-request-list-unblock-url =
    .label = Unblock URL
    .accesskey = U
network-request-list-set-override =
    .label = Set Network Override
    .accesskey = O
network-request-list-remove-override =
    .label = Remove Network Override
    .accesskey = m
network-request-list-open-in-new-tab =
    .label = Open in New Tab
    .accesskey = T
network-request-list-open-in-debugger =
    .label = Open in Debugger
    .accesskey = D
network-request-list-open-in-style-editor =
    .label = Open in Style Editor
    .accesskey = S
network-request-list-start-performance-analysis =
    .label = Start Performance Analysis…
    .accesskey = A
network-request-list-use-as-fetch-in-console =
    .label = Use as Fetch in Console
    .accesskey = F

## Comments added to the HAR files exported by the DevTools Network Panel,
## when the HTTP request or response bodies are not included in the exported
## data.

network-har-request-bodies-not-included = Request bodies are not included.
network-har-response-bodies-not-included = Response bodies are not included.
