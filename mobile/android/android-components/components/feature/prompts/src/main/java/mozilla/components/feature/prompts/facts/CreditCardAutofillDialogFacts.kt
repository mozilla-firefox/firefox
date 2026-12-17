/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.facts

import mozilla.components.concept.storage.CreditCardValidationDelegate.Result
import mozilla.components.feature.prompts.ext.hasSecurityCode
import mozilla.components.support.base.Component
import mozilla.components.support.base.facts.Action
import mozilla.components.support.base.facts.Fact
import mozilla.components.support.base.facts.collect

/** Facts emitted for telemetry related to the Autofill prompt feature for credit cards. */
class CreditCardAutofillDialogFacts {
    /** Specific types of telemetry items. */
    object Items {
        const val AUTOFILL_CREDIT_CARD_FORM_DETECTED = "autofill_credit_card_form_detected"
        const val AUTOFILL_CREDIT_CARD_SUCCESS = "autofill_credit_card_success"
        const val AUTOFILL_CREDIT_CARD_PROMPT_SHOWN = "autofill_credit_card_prompt_shown"
        const val AUTOFILL_CREDIT_CARD_PROMPT_EXPANDED = "autofill_credit_card_prompt_expanded"
        const val AUTOFILL_CREDIT_CARD_PROMPT_DISMISSED = "autofill_credit_card_prompt_dismissed"
        const val AUTOFILL_CREDIT_CARD_CREATED = "autofill_credit_card_created"
        const val AUTOFILL_CREDIT_CARD_UPDATED = "autofill_credit_card_updated"
        const val AUTOFILL_CREDIT_CARD_SAVE_PROMPT_SHOWN = "autofill_credit_card_save_prompt_shown"
        const val AUTOFILL_CREDIT_CARD_SAVE_PROMPT_DISMISSED = "autofill_credit_card_save_prompt_dismissed"
        const val AUTOFILL_CREDIT_CARD_SAVE_PROMPT_EDITED = "autofill_credit_card_save_prompt_edited"
    }

    /** Keys used in the metadata of the emitted facts. */
    object MetadataKeys {
        const val CARD_HAS_CVV = "card_has_cvv"
        const val CARD_STATUS = "card_status"
        const val DISMISS_METHOD = "dismiss_method"
        const val SAVE_SECURITY_CODE = "save_security_code"
    }

    /**
     * Values of [MetadataKeys.CARD_STATUS].
     *
     * @property value The value in the metadata of the emitted facts.
     */
    enum class CardStatus(val value: String) {
        NEW_CARD("new_card"),
        EXISTING_CARD_WITHOUT_CVV("existing_card_without_cvv"),
        EXISTING_CARD_WITH_CVV("existing_card_with_cvv"),
        UNKNOWN("unknown"),
    }

    /**
     * Values of [MetadataKeys.DISMISS_METHOD].
     *
     * @property value The value in the metadata of the emitted facts.
     */
    enum class DismissMethod(val value: String) {
        DISMISS_BUTTON("dismiss_button"),
        OUTSIDE_SHEET("outside_sheet"),
    }

    /**
     * Fields of the edit card sheet.
     *
     * @property value The key in the metadata of [Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_EDITED], true when the user
     *   changed the field.
     */
    enum class EditedField(val value: String) {
        CARD_NUMBER("card_number"),
        NAME_ON_CARD("name_on_card"),
        EXPIRY_MONTH("expiry_month"),
        EXPIRY_YEAR("expiry_year"),
        SECURITY_CODE("security_code"),
    }
}

private fun emitCreditCardAutofillDialogFact(
    action: Action,
    item: String,
    value: String? = null,
    metadata: Map<String, Any>? = null,
) {
    Fact(
            Component.FEATURE_PROMPTS,
            action,
            item,
            value,
            metadata,
        )
        .collect()
}

internal fun emitSuccessfulCreditCardAutofillFormDetectedFact() {
    emitCreditCardAutofillDialogFact(
        Action.INTERACTION,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_FORM_DETECTED,
    )
}

/** @param cardHasCvv True if the selected credit card has a saved security code (CVV). */
internal fun emitSuccessfulCreditCardAutofillSuccessFact(cardHasCvv: Boolean) {
    emitCreditCardAutofillDialogFact(
        Action.INTERACTION,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SUCCESS,
        metadata = mapOf(CreditCardAutofillDialogFacts.MetadataKeys.CARD_HAS_CVV to cardHasCvv),
    )
}

internal fun emitCreditCardAutofillShownFact() {
    emitCreditCardAutofillDialogFact(
        Action.INTERACTION,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_PROMPT_SHOWN,
    )
}

internal fun emitCreditCardAutofillExpandedFact() {
    emitCreditCardAutofillDialogFact(
        Action.INTERACTION,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_PROMPT_EXPANDED,
    )
}

internal fun emitCreditCardAutofillDismissedFact() {
    emitCreditCardAutofillDialogFact(
        Action.INTERACTION,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_PROMPT_DISMISSED,
    )
}

/**
 * @param saveSecurityCode The state of the "Save security codes" toggle when the user saved, or null when the prompt
 *   did not show the toggle.
 */
internal fun emitCreditCardAutofillCreatedFact(saveSecurityCode: Boolean?) {
    emitCreditCardAutofillDialogFact(
        Action.CONFIRM,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_CREATED,
        metadata = saveSecurityCodeMetadata(saveSecurityCode),
    )
}

/**
 * @param saveSecurityCode The state of the "Save security codes" toggle when the user updated, or null when the prompt
 *   did not show the toggle.
 */
internal fun emitCreditCardAutofillUpdatedFact(saveSecurityCode: Boolean?) {
    emitCreditCardAutofillDialogFact(
        Action.CONFIRM,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_UPDATED,
        metadata = saveSecurityCodeMetadata(saveSecurityCode),
    )
}

private fun saveSecurityCodeMetadata(saveSecurityCode: Boolean?) = saveSecurityCode?.let {
    mapOf(CreditCardAutofillDialogFacts.MetadataKeys.SAVE_SECURITY_CODE to it)
}

/**
 * Returns the [CreditCardAutofillDialogFacts.CardStatus] for [result]: a new card, or a saved card with or without a
 * security code (CVV).
 */
internal fun creditCardStatus(result: Result): CreditCardAutofillDialogFacts.CardStatus =
    when (result) {
        is Result.CanBeCreated -> CreditCardAutofillDialogFacts.CardStatus.NEW_CARD
        is Result.CanBeUpdated ->
            if (result.foundCreditCard.hasSecurityCode) {
                CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITH_CVV
            } else {
                CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITHOUT_CVV
            }
    }

internal fun emitCreditCardSaveShownFact(cardStatus: CreditCardAutofillDialogFacts.CardStatus) {
    emitCreditCardAutofillDialogFact(
        Action.DISPLAY,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_SHOWN,
        metadata = mapOf(CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS to cardStatus.value),
    )
}

internal fun emitCreditCardSaveDismissedFact(
    dismissMethod: CreditCardAutofillDialogFacts.DismissMethod,
    cardStatus: CreditCardAutofillDialogFacts.CardStatus,
) {
    emitCreditCardAutofillDialogFact(
        Action.CANCEL,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_DISMISSED,
        metadata =
            mapOf(
                CreditCardAutofillDialogFacts.MetadataKeys.DISMISS_METHOD to dismissMethod.value,
                CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS to cardStatus.value,
            ),
    )
}

/** @param editedFields The fields that the user changed. */
internal fun emitCreditCardSaveEditedFact(
    editedFields: Collection<CreditCardAutofillDialogFacts.EditedField>,
    cardStatus: CreditCardAutofillDialogFacts.CardStatus,
) {
    emitCreditCardAutofillDialogFact(
        Action.CONFIRM,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_EDITED,
        metadata =
            buildMap {
                CreditCardAutofillDialogFacts.EditedField.entries.forEach { put(it.value, it in editedFields) }
                put(CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS, cardStatus.value)
            },
    )
}
