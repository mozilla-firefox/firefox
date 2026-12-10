/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.facts

import mozilla.components.concept.storage.CreditCardValidationDelegate.Result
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
    }

    /** Keys used in the metadata of the emitted facts. */
    object MetadataKeys {
        const val CARD_HAS_CVV = "card_has_cvv"
        const val CARD_STATUS = "card_status"
    }

    /** Values of [MetadataKeys.CARD_STATUS]. */
    object CardStatus {
        const val NEW_CARD = "new_card"
        const val EXISTING_CARD_WITHOUT_CVV = "existing_card_without_cvv"
        const val EXISTING_CARD_WITH_CVV = "existing_card_with_cvv"
        const val UNKNOWN = "unknown"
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

internal fun emitCreditCardAutofillCreatedFact() {
    emitCreditCardAutofillDialogFact(
        Action.CONFIRM,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_CREATED,
    )
}

internal fun emitCreditCardAutofillUpdatedFact() {
    emitCreditCardAutofillDialogFact(
        Action.CONFIRM,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_UPDATED,
    )
}

/**
 * @param result Whether the card in the prompt is new or an update to a saved card. A saved card is reported with
 *   whether it already has a security code (CVV). Null when the prompt could not check the card.
 */
internal fun emitCreditCardSaveShownFact(result: Result?) {
    val cardStatus =
        when (result) {
            null -> CreditCardAutofillDialogFacts.CardStatus.UNKNOWN
            is Result.CanBeCreated -> CreditCardAutofillDialogFacts.CardStatus.NEW_CARD
            is Result.CanBeUpdated ->
                if (result.foundCreditCard.cardCvv.isNullOrEmpty()) {
                    CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITHOUT_CVV
                } else {
                    CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITH_CVV
                }
        }
    emitCreditCardAutofillDialogFact(
        Action.DISPLAY,
        CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_SHOWN,
        metadata = mapOf(CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS to cardStatus),
    )
}
