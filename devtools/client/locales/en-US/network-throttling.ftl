# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### These strings are used in the network throttling menu, available in the
### Network Monitor and in Responsive Design Mode.

## Options of the network throttling menu. There is not much room in the UI,
## so short strings would be best if possible.

# The default option, which disables throttling.
network-throttling-no-throttling = No Throttling
# Makes the browser behave as if there was no network connection available.
network-throttling-offline = Offline

## Menu items for the predefined throttling profiles: the label of each item,
## and the tooltip shown when hovering it.
## Variables:
##   $name (String): The name of the profile, e.g. "Regular 3G".
##   $downloadValue (String): The download speed.
##   $downloadUnit (String): The unit of the download speed, "Kbps" or "Mbps".
##   $uploadValue (String): The upload speed.
##   $uploadUnit (String): The unit of the upload speed, "Kbps" or "Mbps".
##   $latency (String): The latency, in milliseconds.

network-throttling-profile-label = { $name } (↓ { $downloadValue }{ $downloadUnit } ↑ { $uploadValue }{ $uploadUnit } ⏲ { $latency }ms)
network-throttling-profile-description = download { $downloadValue }{ $downloadUnit }, upload { $uploadValue }{ $uploadUnit }, latency { $latency }ms
