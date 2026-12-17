/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.creditcard

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.concept.storage.CreditCardEntry
import mozilla.components.feature.prompts.R
import mozilla.components.feature.prompts.facts.CreditCardAutofillDialogFacts
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CreditCardEditContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val creditCard =
        CreditCardEntry(
            guid = "1",
            name = "Banana Apple",
            number = "5555555555554444",
            expiryMonth = "5",
            expiryYear = "2030",
            cardType = "mastercard",
            cardCvv = "123",
        )

    private val amexCard = creditCard.copy(number = "378282246310005", cardType = "amex", cardCvv = null)

    private val saveButtonText
        get() = testContext.getString(R.string.mozac_feature_prompt_save_confirmation)

    private fun securityCodeField() =
        composeTestRule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.IsPasswordObfuscated))

    @Test
    fun `WHEN non-digits or more than 4 digits are typed as the security code THEN the first 4 digits are saved`() {
        var saved: CreditCardEntry? = null
        composeTestRule.setContent {
            CreditCardEditContent(creditCard = amexCard, onSave = { card, _ -> saved = card }, onCancel = {})
        }

        securityCodeField().performTextInput("1a2345")
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.mozac_feature_prompt_save_confirmation))
            .performClick()

        assertEquals("1234", saved?.cardCvv)
    }

    @Test
    fun `WHEN edits with a different card number are applied THEN the entry has the edited values and no guid`() {
        val edited =
            creditCard.withEdits(
                number = "4111 1111 1111 1111",
                name = "  Firstname Lastname ",
                expiryMonth = 8,
                expiryYear = 2031,
                securityCode = "4567",
            )

        assertEquals(
            CreditCardEntry(
                guid = null,
                name = "Firstname Lastname",
                number = "4111111111111111",
                expiryMonth = "8",
                expiryYear = "2031",
                cardType = "visa",
                cardCvv = "4567",
            ),
            edited,
        )
    }

    @Test
    fun `WHEN edits with the same card number are applied THEN the entry keeps its guid`() {
        val edited =
            creditCard.withEdits(
                number = "5555 5555 5555 4444",
                name = "Firstname Lastname",
                expiryMonth = 8,
                expiryYear = 2031,
                securityCode = "123",
            )

        assertEquals("1", edited.guid)
        assertEquals("5555555555554444", edited.number)
    }

    @Test
    fun `WHEN edits are applied with an empty security code THEN the entry has no security code`() {
        val edited =
            creditCard.withEdits(
                number = creditCard.number,
                name = creditCard.name,
                expiryMonth = 5,
                expiryYear = 2030,
                securityCode = "",
            )

        assertEquals(null, edited.cardCvv)
    }

    @Test
    fun `GIVEN valid edits WHEN checking whether they can be saved THEN they can`() {
        assertTrue(
            canSaveEdits(
                isNumberChanged = true,
                isNumberValid = true,
                isSecurityCodeValid = true,
                month = 8,
                year = 2031,
            )
        )
    }

    @Test
    fun `GIVEN an unchanged card number that is not valid WHEN checking whether the edits can be saved THEN they can`() {
        assertTrue(
            canSaveEdits(
                isNumberChanged = false,
                isNumberValid = false,
                isSecurityCodeValid = true,
                month = 8,
                year = 2031,
            )
        )
    }

    @Test
    fun `GIVEN a changed card number that is not valid WHEN checking whether the edits can be saved THEN they cannot`() {
        assertFalse(
            canSaveEdits(
                isNumberChanged = true,
                isNumberValid = false,
                isSecurityCodeValid = true,
                month = 8,
                year = 2031,
            )
        )
    }

    @Test
    fun `GIVEN a security code that is not valid WHEN checking whether the edits can be saved THEN they cannot`() {
        assertFalse(
            canSaveEdits(
                isNumberChanged = false,
                isNumberValid = true,
                isSecurityCodeValid = false,
                month = 8,
                year = 2031,
            )
        )
    }

    @Test
    fun `GIVEN no expiry month or year WHEN checking whether the edits can be saved THEN they cannot`() {
        assertFalse(
            canSaveEdits(
                isNumberChanged = false,
                isNumberValid = true,
                isSecurityCodeValid = true,
                month = null,
                year = 2031,
            )
        )
        assertFalse(
            canSaveEdits(
                isNumberChanged = false,
                isNumberValid = true,
                isSecurityCodeValid = true,
                month = 8,
                year = null,
            )
        )
    }

    @Test
    fun `GIVEN a card that is not American Express WHEN 4 digits are typed as the security code THEN the 3 digit error is shown and the edits cannot be saved`() {
        composeTestRule.setContent {
            CreditCardEditContent(creditCard = creditCard.copy(cardCvv = null), onSave = { _, _ -> }, onCancel = {})
        }

        securityCodeField().performTextInput("1234")
        composeTestRule.onNodeWithText(creditCard.name).performClick()

        composeTestRule
            .onNodeWithText(
                testContext.getString(R.string.mozac_feature_prompts_edit_credit_card_security_code_length_error)
            )
            .assertIsDisplayed()
        composeTestRule.onNodeWithText(saveButtonText).assertIsNotEnabled()
    }

    @Test
    fun `GIVEN an American Express card WHEN 3 digits are typed as the security code THEN the American Express error is shown and the edits cannot be saved`() {
        composeTestRule.setContent {
            CreditCardEditContent(creditCard = amexCard, onSave = { _, _ -> }, onCancel = {})
        }

        securityCodeField().performTextInput("123")
        composeTestRule.onNodeWithText(amexCard.name).performClick()

        composeTestRule
            .onNodeWithText(
                testContext.getString(R.string.mozac_feature_prompts_edit_credit_card_security_code_amex_error)
            )
            .assertIsDisplayed()
        composeTestRule.onNodeWithText(saveButtonText).assertIsNotEnabled()
    }

    @Test
    fun `GIVEN a stored security code with the wrong length WHEN it is not changed THEN no error is shown and the edits can be saved`() {
        var saved: CreditCardEntry? = null
        composeTestRule.setContent {
            CreditCardEditContent(
                creditCard = creditCard.copy(cardCvv = "1234"),
                onSave = { card, _ -> saved = card },
                onCancel = {},
            )
        }

        composeTestRule
            .onNodeWithText(
                testContext.getString(R.string.mozac_feature_prompts_edit_credit_card_security_code_length_error)
            )
            .assertDoesNotExist()
        composeTestRule.onNodeWithText(saveButtonText).assertIsEnabled().performClick()

        assertEquals("1234", saved?.cardCvv)
    }

    @Test
    fun `WHEN checking a security code THEN American Express cards need 4 digits and other cards need 3`() {
        assertTrue(isSecurityCodeValid(securityCode = "1234", storedSecurityCode = "", cardNumber = amexCard.number))
        assertFalse(isSecurityCodeValid(securityCode = "123", storedSecurityCode = "", cardNumber = amexCard.number))
        assertTrue(isSecurityCodeValid(securityCode = "123", storedSecurityCode = "", cardNumber = creditCard.number))
        assertFalse(isSecurityCodeValid(securityCode = "1234", storedSecurityCode = "", cardNumber = creditCard.number))
        assertFalse(isSecurityCodeValid(securityCode = "12", storedSecurityCode = "", cardNumber = creditCard.number))
    }

    @Test
    fun `WHEN checking an empty security code THEN it is valid for every card`() {
        assertTrue(isSecurityCodeValid(securityCode = "", storedSecurityCode = "", cardNumber = amexCard.number))
        assertTrue(isSecurityCodeValid(securityCode = "", storedSecurityCode = "", cardNumber = creditCard.number))
    }

    @Test
    fun `WHEN checking a security code that is unchanged from the stored code THEN it is valid for every length`() {
        assertTrue(
            isSecurityCodeValid(securityCode = "1234", storedSecurityCode = "1234", cardNumber = creditCard.number)
        )
        assertTrue(isSecurityCodeValid(securityCode = "12", storedSecurityCode = "12", cardNumber = amexCard.number))
        assertFalse(
            isSecurityCodeValid(securityCode = "1234", storedSecurityCode = "123", cardNumber = creditCard.number)
        )
    }

    @Test
    fun `WHEN the values are unchanged THEN no field is edited`() {
        val edited =
            creditCard.editedFields(
                number = "5555 5555 5555 4444",
                name = " Banana Apple ",
                expiryMonth = 5,
                expiryYear = 2030,
                securityCode = "123",
            )

        assertEquals(emptyList<String>(), edited)
    }

    @Test
    fun `WHEN every value is changed THEN every field is edited`() {
        val edited =
            creditCard.editedFields(
                number = "4111 1111 1111 1111",
                name = "Firstname Lastname",
                expiryMonth = 8,
                expiryYear = 2031,
                securityCode = "",
            )

        assertEquals(
            listOf(
                CreditCardAutofillDialogFacts.EditedField.CARD_NUMBER,
                CreditCardAutofillDialogFacts.EditedField.NAME_ON_CARD,
                CreditCardAutofillDialogFacts.EditedField.EXPIRY_MONTH,
                CreditCardAutofillDialogFacts.EditedField.EXPIRY_YEAR,
                CreditCardAutofillDialogFacts.EditedField.SECURITY_CODE,
            ),
            edited,
        )
    }

    @Test
    fun `WHEN only the security code is edited and saved THEN only the security code is returned as edited`() {
        var savedFields: List<CreditCardAutofillDialogFacts.EditedField>? = null
        composeTestRule.setContent {
            CreditCardEditContent(creditCard = amexCard, onSave = { _, fields -> savedFields = fields }, onCancel = {})
        }

        securityCodeField().performTextInput("1234")
        composeTestRule.onNodeWithText(saveButtonText).performClick()

        assertEquals(listOf(CreditCardAutofillDialogFacts.EditedField.SECURITY_CODE), savedFields)
    }
}
