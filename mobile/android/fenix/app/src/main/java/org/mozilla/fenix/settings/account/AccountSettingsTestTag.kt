/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.account

internal object AccountSettingsTestTag {

    private const val ACCOUNT_SETTINGS = "accountSettings"

    // Sign Out Confirmation Dialog
    const val SIGN_OUT_DIALOG_CONFIRM_BUTTON = "$ACCOUNT_SETTINGS.SignOutDialog.ConfirmButton"
    const val SIGN_OUT_DIALOG_CANCEL_BUTTON = "$ACCOUNT_SETTINGS.SignOutDialog.CancelButton"

    // Sign In Promo Card
    const val SIGN_IN_PROMO_CARD = "$ACCOUNT_SETTINGS.SignInPromoCard"

    // Per-device Sync notice
    const val PER_DEVICE_SYNC_NOTICE = "$ACCOUNT_SETTINGS.PerDeviceSyncNotice"
}
