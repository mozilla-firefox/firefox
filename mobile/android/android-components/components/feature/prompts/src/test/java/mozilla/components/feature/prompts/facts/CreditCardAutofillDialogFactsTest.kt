/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.facts

import mozilla.components.concept.storage.CreditCard
import mozilla.components.concept.storage.CreditCardValidationDelegate.Result
import mozilla.components.support.base.Component
import mozilla.components.support.base.facts.Action
import mozilla.components.support.base.facts.processor.CollectionProcessor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CreditCardAutofillDialogFactsTest {

    @Test
    fun `Emits facts for autofill form detected events`() {
        CollectionProcessor.withFactCollection { facts ->
            emitSuccessfulCreditCardAutofillFormDetectedFact()

            assertEquals(1, facts.size)

            facts[0].apply {
                assertEquals(Component.FEATURE_PROMPTS, component)
                assertEquals(Action.INTERACTION, action)
                assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_FORM_DETECTED, item)
            }
        }
    }

    @Test
    fun `Emits facts for autofill success events`() {
        CollectionProcessor.withFactCollection { facts ->
            emitSuccessfulCreditCardAutofillSuccessFact(cardHasCvv = true)
            emitSuccessfulCreditCardAutofillSuccessFact(cardHasCvv = false)

            assertEquals(2, facts.size)

            facts[0].apply {
                assertEquals(Component.FEATURE_PROMPTS, component)
                assertEquals(Action.INTERACTION, action)
                assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SUCCESS, item)
                assertEquals(mapOf(CreditCardAutofillDialogFacts.MetadataKeys.CARD_HAS_CVV to true), metadata)
            }
            facts[1].apply {
                assertEquals(Component.FEATURE_PROMPTS, component)
                assertEquals(Action.INTERACTION, action)
                assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SUCCESS, item)
                assertEquals(mapOf(CreditCardAutofillDialogFacts.MetadataKeys.CARD_HAS_CVV to false), metadata)
            }
        }
    }

    @Test
    fun `Emits facts for autofill shown events`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardAutofillShownFact()

            assertEquals(1, facts.size)

            facts[0].apply {
                assertEquals(Component.FEATURE_PROMPTS, component)
                assertEquals(Action.INTERACTION, action)
                assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_PROMPT_SHOWN, item)
            }
        }
    }

    @Test
    fun `Emits facts for autofill expanded events`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardAutofillExpandedFact()

            assertEquals(1, facts.size)

            facts[0].apply {
                assertEquals(Component.FEATURE_PROMPTS, component)
                assertEquals(Action.INTERACTION, action)
                assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_PROMPT_EXPANDED, item)
            }
        }
    }

    @Test
    fun `Emits facts for autofill dismissed events`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardAutofillDismissedFact()

            assertEquals(1, facts.size)

            facts[0].apply {
                assertEquals(Component.FEATURE_PROMPTS, component)
                assertEquals(Action.INTERACTION, action)
                assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_PROMPT_DISMISSED, item)
            }
        }
    }

    @Test
    fun `Emits facts for autofill confirm and create events`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardAutofillCreatedFact(saveSecurityCode = true)
            emitCreditCardAutofillCreatedFact(saveSecurityCode = null)

            assertEquals(2, facts.size)

            val fact = facts.first()
            assertEquals(Component.FEATURE_PROMPTS, fact.component)
            assertEquals(Action.CONFIRM, fact.action)
            assertEquals(
                CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_CREATED,
                fact.item,
            )
            assertEquals(mapOf(CreditCardAutofillDialogFacts.MetadataKeys.SAVE_SECURITY_CODE to true), fact.metadata)
            assertNull(facts.last().metadata)
        }
    }

    @Test
    fun `Emits facts for autofill confirm and update events`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardAutofillUpdatedFact(saveSecurityCode = true)
            emitCreditCardAutofillUpdatedFact(saveSecurityCode = null)

            assertEquals(2, facts.size)

            val fact = facts.first()
            assertEquals(Component.FEATURE_PROMPTS, fact.component)
            assertEquals(Action.CONFIRM, fact.action)
            assertEquals(
                CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_UPDATED,
                fact.item,
            )
            assertEquals(mapOf(CreditCardAutofillDialogFacts.MetadataKeys.SAVE_SECURITY_CODE to true), fact.metadata)
            assertNull(facts.last().metadata)
        }
    }

    @Test
    fun `WHEN the card status is computed THEN a saved card is reported with whether it has a CVV`() {
        val savedCard =
            CreditCard(
                guid = "1",
                billingName = "Banana Apple",
                cardNumber = "4111111111111110",
                cardNumberLast4 = "1110",
                expiryMonth = 5,
                expiryYear = 2030,
                cardType = "visa",
                cardCvv = null,
            )

        assertEquals(CreditCardAutofillDialogFacts.CardStatus.NEW_CARD, creditCardStatus(Result.CanBeCreated))
        assertEquals(
            CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITHOUT_CVV,
            creditCardStatus(Result.CanBeUpdated(savedCard)),
        )
        assertEquals(
            CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITH_CVV,
            creditCardStatus(Result.CanBeUpdated(savedCard.copy(cardCvv = "123"))),
        )
    }

    @Test
    fun `Emits facts for save prompt shown events with the card status`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardSaveShownFact(CreditCardAutofillDialogFacts.CardStatus.NEW_CARD)

            val fact = facts.single()
            assertEquals(Component.FEATURE_PROMPTS, fact.component)
            assertEquals(Action.DISPLAY, fact.action)
            assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_SHOWN, fact.item)
            assertEquals(
                mapOf(
                    CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS to
                        CreditCardAutofillDialogFacts.CardStatus.NEW_CARD.value
                ),
                fact.metadata,
            )
        }
    }

    @Test
    fun `Emits facts for save prompt dismissed events with the dismiss method and card status`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardSaveDismissedFact(
                CreditCardAutofillDialogFacts.DismissMethod.OUTSIDE_SHEET,
                CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITH_CVV,
            )

            val fact = facts.single()
            assertEquals(Component.FEATURE_PROMPTS, fact.component)
            assertEquals(Action.CANCEL, fact.action)
            assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_DISMISSED, fact.item)
            assertEquals(
                mapOf(
                    CreditCardAutofillDialogFacts.MetadataKeys.DISMISS_METHOD to
                        CreditCardAutofillDialogFacts.DismissMethod.OUTSIDE_SHEET.value,
                    CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS to
                        CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITH_CVV.value,
                ),
                fact.metadata,
            )
        }
    }

    @Test
    fun `Emits facts for save prompt edited events with a boolean for each field and the card status`() {
        CollectionProcessor.withFactCollection { facts ->
            emitCreditCardSaveEditedFact(
                listOf(
                    CreditCardAutofillDialogFacts.EditedField.EXPIRY_YEAR,
                    CreditCardAutofillDialogFacts.EditedField.SECURITY_CODE,
                ),
                CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITHOUT_CVV,
            )

            val fact = facts.single()
            assertEquals(Component.FEATURE_PROMPTS, fact.component)
            assertEquals(Action.CONFIRM, fact.action)
            assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_EDITED, fact.item)
            assertEquals(
                mapOf(
                    CreditCardAutofillDialogFacts.EditedField.CARD_NUMBER.value to false,
                    CreditCardAutofillDialogFacts.EditedField.NAME_ON_CARD.value to false,
                    CreditCardAutofillDialogFacts.EditedField.EXPIRY_MONTH.value to false,
                    CreditCardAutofillDialogFacts.EditedField.EXPIRY_YEAR.value to true,
                    CreditCardAutofillDialogFacts.EditedField.SECURITY_CODE.value to true,
                    CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS to
                        CreditCardAutofillDialogFacts.CardStatus.EXISTING_CARD_WITHOUT_CVV.value,
                ),
                fact.metadata,
            )
        }
    }
}
