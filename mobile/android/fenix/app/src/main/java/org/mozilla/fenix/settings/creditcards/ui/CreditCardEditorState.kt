/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.creditcards.ui

import mozilla.components.lib.state.State

/**
 * State defining the "Edit Credit Card" screen
 *
 * @property guid The unique identifier for the edited credit card.
 * @property cardNumber The credit card number of the card being edited.
 * @property nameOnCard The credit card name.
 * @property expiryMonths The non-empty list of expiry month options for display.
 * @property selectedExpiryMonthIndex The index of the selected expiry month.
 * @property expiryYears The non-empty list of expiry year options for display.
 * @property selectedExpiryYearIndex The index of the selected expiry year.
 * @property inEditMode Indicates whether or not the state is in edit more, or create mode.
 * @property showDeleteDialog Indicates whether or not to show the delete dialog.
 * @property showSecurityCodeField Indicates whether to show the "CVV" field.
 * @property securityCode The credit card security code.
 * @property isSecurityCodeChanged Indicates whether the user changed the security code. An unchanged security code
 *   keeps the stored one when the card is updated.
 * @property storedSecurityCode The security code that was stored for the card when the editor opened, or an empty
 *   string for none.
 * @property isPerDeviceSyncCopyEnabled Whether the deletion dialog explains that deleting a card also removes it from
 *   all synced devices.
 * @property errors The validation errors to show on the editor fields.
 */
data class CreditCardEditorState(
    val guid: String,
    val cardNumber: String,
    val nameOnCard: String,
    val expiryMonths: List<String>,
    val selectedExpiryMonthIndex: Int,
    val expiryYears: List<String>,
    val selectedExpiryYearIndex: Int,
    val inEditMode: Boolean,
    val showDeleteDialog: Boolean = false,
    val showSecurityCodeField: Boolean = false,
    val securityCode: String = "",
    val isSecurityCodeChanged: Boolean = false,
    val storedSecurityCode: String = "",
    val isPerDeviceSyncCopyEnabled: Boolean = false,
    val errors: Set<CreditCardEditorError> = emptySet(),
) : State {

    companion object {
        val Default =
            CreditCardEditorState(
                guid = "",
                cardNumber = "",
                nameOnCard = "",
                inEditMode = false,
                expiryMonths = listOf(),
                selectedExpiryMonthIndex = 0,
                expiryYears = listOf(),
                selectedExpiryYearIndex = 0,
            )
    }
}

/** A validation error on a field of the "Edit Credit Card" screen. */
enum class CreditCardEditorError {
    CardNumber,
    NameOnCard,
    SecurityCode,
}
