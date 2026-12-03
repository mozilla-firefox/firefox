/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components

/**
 * Where a Firefox Accounts pairing link was opened from. [telemetryId] is recorded as the `entrypoint` extra of
 * `sync_auth.pairing_link_opened`.
 */
enum class PairingLinkEntrypoint(val telemetryId: String) {
    /** The link was opened from outside the app (for example, from the system camera). */
    INTENT("intent"),

    /** The link was scanned with the QR code scanner in the URL bar. */
    URL_BAR_QR_SCANNER("url_bar_qr_scanner"),
}
