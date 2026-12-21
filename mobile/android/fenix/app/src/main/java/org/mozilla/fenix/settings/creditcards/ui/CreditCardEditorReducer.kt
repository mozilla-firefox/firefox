/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.creditcards.ui

import mozilla.components.support.utils.CreditCardNetworkType
import mozilla.components.support.utils.creditCardNetworkType
import mozilla.components.support.utils.validateCreditCardNumber

/**
 * Reducer for the [CreditCardEditorStore].
 *
 * @param state The current state of the store.
 * @param action The action to be handled.
 * @return The new state of the store.
 */
internal fun creditCardEditorReducer(
    state: CreditCardEditorState,
    action: CreditCardEditorAction,
): CreditCardEditorState {
    return when (action) {
        is CreditCardEditorAction.Initialization -> state.handleInitialization(action)
        is CreditCardEditorAction.FieldChanged -> state.handleFieldChange(action)
        is CreditCardEditorAction.DeleteClicked -> state.copy(showDeleteDialog = true)
        is CreditCardEditorAction.DeleteDialogAction -> state.copy(showDeleteDialog = false)
        is CreditCardEditorAction.Save -> state.validateInput()
        else -> state
    }
}

private fun CreditCardEditorState.validateInput(): CreditCardEditorState {
    val validCardNumber = cardNumber.validateCreditCardNumber()
    val validNameOnCard = nameOnCard.isNotBlank()
    val securityCodeError =
        showSecurityCodeField &&
            // An unchanged security code is kept as stored, so it is not validated.
            isSecurityCodeChanged &&
            securityCode.isNotEmpty() &&
            !cardNumber.creditCardNetworkType().isValidSecurityCode(securityCode)

    return copy(
        errors =
            buildSet {
                if (!validCardNumber) add(CreditCardEditorError.CardNumber)
                if (!validNameOnCard) add(CreditCardEditorError.NameOnCard)
                if (securityCodeError) add(CreditCardEditorError.SecurityCode)
            }
    )
}

/** Whether the entered card number is an American Express card number. */
internal fun CreditCardEditorState.isAmexCard() = cardNumber.creditCardNetworkType() == CreditCardNetworkType.AMEX

private fun CreditCardEditorState.handleInitialization(
    action: CreditCardEditorAction.Initialization
): CreditCardEditorState {
    return when (action) {
        is CreditCardEditorAction.Initialization.InitCompleted ->
            copy(
                guid = action.state.guid,
                cardNumber = action.state.cardNumber,
                nameOnCard = action.state.nameOnCard,
                expiryMonths = action.state.expiryMonths,
                selectedExpiryMonthIndex = action.state.selectedExpiryMonthIndex,
                expiryYears = action.state.expiryYears,
                selectedExpiryYearIndex = action.state.selectedExpiryYearIndex,
                inEditMode = action.state.inEditMode,
                showDeleteDialog = action.state.showDeleteDialog,
                showSecurityCodeField = action.state.showSecurityCodeField,
                securityCode = action.state.securityCode,
                isSecurityCodeChanged = action.state.isSecurityCodeChanged,
                storedSecurityCode = action.state.storedSecurityCode,
                isPerDeviceSyncCopyEnabled = action.state.isPerDeviceSyncCopyEnabled,
                errors = action.state.errors,
            )

        else -> this
    }
}

private fun CreditCardEditorState.handleFieldChange(
    action: CreditCardEditorAction.FieldChanged
): CreditCardEditorState {
    return when (action) {
        is CreditCardEditorAction.FieldChanged.CardNumberChanged ->
            copy(cardNumber = action.cardNumber).clearError(CreditCardEditorError.CardNumber)

        is CreditCardEditorAction.FieldChanged.MonthSelected -> copy(selectedExpiryMonthIndex = action.index)
        is CreditCardEditorAction.FieldChanged.NameOnCardChanged ->
            copy(nameOnCard = action.nameOnCard).clearError(CreditCardEditorError.NameOnCard)

        is CreditCardEditorAction.FieldChanged.YearSelected -> copy(selectedExpiryYearIndex = action.index)
        is CreditCardEditorAction.FieldChanged.SecurityCodeChanged ->
            copy(
                    securityCode =
                        action.securityCode
                            .filter { it.isDigit() }
                            .take(CreditCardNetworkType.MAX_SECURITY_CODE_LENGTH),
                    isSecurityCodeChanged = true,
                )
                .clearError(CreditCardEditorError.SecurityCode)

        is CreditCardEditorAction.FieldChanged.SecurityCodeCleared ->
            copy(securityCode = "", isSecurityCodeChanged = true).clearError(CreditCardEditorError.SecurityCode)
    }
}

private fun CreditCardEditorState.clearError(error: CreditCardEditorError) = copy(errors = errors - error)
