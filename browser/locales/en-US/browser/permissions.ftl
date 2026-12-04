# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this file,
# You can obtain one at http://mozilla.org/MPL/2.0/.

## Geolocation permission prompt
## Variables:
##   $host (String) - the origin of the website requesting access to the location.

perm-geolocation-share-with-site = Allow { $host } to access your location?
perm-geolocation-share-with-file = Allow this local file to access your location?
# Shown when a website embedded in another one asks for the location.
# Variables:
#   $host (String) - the origin of the website the user is visiting.
#   $thirdParty (String) - the origin of the embedded website that would receive access.
perm-geolocation-share-with-site-unsafe-delegation = Allow { $host } to give { $thirdParty } permission to access your location?
# Shown below the prompt message when the operating system will display its
# own permission dialog after the user clicks Allow.
perm-geolocation-system-will-request-permission = The system will ask you to grant this permission to { -brand-short-name }.
# Shown below the prompt message when the operating system settings don’t
# allow the browser to access the location.
perm-geolocation-needs-system-setting = This will open system location settings. Please grant location permission to { -brand-short-name }.
# Label of the checkbox used to make the user’s choice permanent.
perm-geolocation-remember = Remember this decision
perm-geolocation-allow =
    .label = Allow
    .accesskey = A
perm-geolocation-block =
    .label = Block
    .accesskey = B

## Virtual reality permission prompt
## Variables:
##   $host (String) - the origin of the website requesting access to virtual reality devices.

perm-xr-share-with-site = Allow { $host } to access virtual reality devices? This may expose sensitive information.
perm-xr-share-with-file = Allow this local file to access virtual reality devices? This may expose sensitive information.
# Label of the checkbox used to make the user’s choice permanent.
perm-xr-remember = Remember this decision
perm-xr-allow =
    .label = Allow
    .accesskey = A
perm-xr-block =
    .label = Block
    .accesskey = B

## Persistent storage permission prompt
## Variables:
##   $host (String) - the origin of the website asking to store data that is not cleared automatically when storage space runs low.

perm-persistent-storage-allow-with-site = Allow { $host } to store data in persistent storage?
# Label of the checkbox used to make the user’s choice permanent.
perm-persistent-storage-remember = Remember this decision
perm-persistent-storage-allow =
    .label = Allow
    .accesskey = A
perm-persistent-storage-block =
    .label = Block
    .accesskey = B

## Web notifications permission prompt
## Variables:
##   $host (String) - the origin of the website asking to send notifications.

perm-web-notifications-receive-from-site = Allow { $host } to send notifications?
perm-web-notifications-allow =
    .label = Allow
    .accesskey = A
# “Always Block” is shown in normal windows, where the choice is permanent.
# It’s never shown at the same time as perm-web-notifications-block, so they
# can use the same access key.
perm-web-notifications-always-block =
    .label = Always Block
    .accesskey = B
# “Block” is shown in private windows, where the choice only lasts for the
# session.
perm-web-notifications-block =
    .label = Block
    .accesskey = B

## Fullscreen permission request warnings
## Warnings shown in the web console when a website requests a permission
## right before entering DOM fullscreen, or while in DOM fullscreen.

perm-fullscreen-prompt-canceled = Canceled pending permission requests: permission requests should not be issued before entering DOM fullscreen.
perm-fullscreen-exited = Exited DOM fullscreen: permission requests should not be issued while in DOM fullscreen.

## Local network access permission prompts
## The first prompt is shown when a website tries to connect to apps and
## services running on the user’s own device (localhost). The second one is
## shown when it tries to connect to other devices on the user’s local network.
## Variables:
##   $host (String) - the origin of the website requesting access.

perm-localhost-allow-with-site = { $host } wants to access other apps and services on this device.
# Label of the checkbox used to make the user’s choice permanent.
perm-localhost-remember = Remember my choice for this site
perm-localhost-allow =
    .label = Allow
    .accesskey = A
perm-localhost-block =
    .label = Block
    .accesskey = B

perm-local-network-allow-with-site = { $host } wants to access apps and services on devices connected to your local network.
# Label of the checkbox used to make the user’s choice permanent.
perm-local-network-remember = Remember my choice for this site
perm-local-network-allow =
    .label = Allow
    .accesskey = A
perm-local-network-block =
    .label = Block
    .accesskey = B

## MIDI permission prompt
## SysEx (System Exclusive) messages are MIDI messages that can be used to
## configure a device or update its firmware.
## Variables:
##   $host (String) - the origin of the website (https://…) requesting access to MIDI devices.

perm-midi-share-with-site = Allow { $host } to access your MIDI devices?
perm-midi-share-with-file = Allow this local file to access your MIDI devices?
perm-midi-share-sysex-with-site = Allow { $host } to access your MIDI devices and send/receive SysEx messages?
perm-midi-share-sysex-with-file = Allow this local file to access your MIDI devices and send/receive SysEx messages?
# Label of the checkbox used to make the user’s choice permanent.
perm-midi-remember = Remember this decision
perm-midi-allow =
    .label = Allow
    .accesskey = A
perm-midi-block =
    .label = Block
    .accesskey = B

## Serial port permission prompt
## Variables:
##   $host (String) - the origin of the website (https://…) requesting access to serial ports.

perm-serial-share-with-site = Allow { $host } to access your serial ports?
perm-serial-share-with-file = Allow this local file to access your serial ports?
perm-serial-allow =
    .label = Allow
    .accesskey = A
perm-serial-block =
    .label = Block
    .accesskey = B

## Storage access permission prompt
## Shown when a website embedded in the page asks to use its cookies, which
## could be used to track the user across websites.
## Variables:
##   $host (String) - the name of the site (www.site1.example) trying to track the user’s activity.
##   $embeddingHost (String) - the name of the site (www.site2.example) that the user is visiting. This is the same domain name displayed in the address bar.

perm-storage-access-message = Allow { $host } to use its cookies on { $embeddingHost }?
perm-storage-access-hint = You may want to block access if it’s not clear why { $host } needs this data.
perm-storage-access-allow =
    .label = Allow
    .accesskey = A
perm-storage-access-block =
    .label = Block
    .accesskey = B

## Canvas permission prompt
## Shown when a website tries to read the image data of an HTML5 canvas while
## fingerprinting resistance is enabled.
## Variables:
##   $host (String) - the host name of the website requesting access.

perm-canvas-site-prompt = Allow { $host } to use your HTML5 canvas image data?
perm-canvas-site-prompt-warning = This may be used to uniquely identify your computer.
# Label of the checkbox used to make the user’s choice permanent.
perm-canvas-remember = Remember this decision
perm-canvas-allow =
    .label = Allow
    .accesskey = A
perm-canvas-block =
    .label = Block
    .accesskey = B

## Speech recognition model download prompt

speech-recognition-model-download-header = Set up speech recognition?
# $sizeMB (Number) - the model download size in MB.
speech-recognition-model-download-message = { -brand-short-name } runs speech recognition locally, so the audio never leaves your device. To set this up, a ~{ $sizeMB } MB download will start when you continue.
speech-recognition-model-download-allow =
    .label = Continue
    .accesskey = C
speech-recognition-model-download-not-now =
    .label = Not Now
    .accesskey = N
speech-recognition-model-download-progress-message = Downloading speech recognition model
# Accessible name of the progress bar shown while the model downloads. The
# percentage and time remaining are rendered next to it, as text.
speech-recognition-model-download-progressbar =
    .aria-label = Speech recognition model download progress
speech-recognition-model-download-cancel =
    .label = Cancel
    .accesskey = C
speech-recognition-model-download-complete-message = Speech recognition model downloaded.
speech-recognition-model-download-failed-message = Speech recognition model download failed.
speech-recognition-model-download-ok =
    .label = OK
    .accesskey = O
