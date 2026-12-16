/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.creditcard

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.concept.storage.CreditCardEntry
import mozilla.components.feature.prompts.R
import mozilla.components.support.test.robolectric.testContext
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CreditCardSaveDialogContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val creditCard =
        CreditCardEntry(
            guid = null,
            name = "Banana Apple",
            number = "4111111111111111",
            expiryMonth = "5",
            expiryYear = "2030",
            cardType = "visa",
            cardCvv = "123",
        )

    private val toggleText
        get() = testContext.getString(R.string.mozac_feature_prompts_always_save_security_codes)

    @Test
    fun `GIVEN a card with a security code WHEN the prompt is shown THEN the save security codes toggle is shown`() {
        setContent(creditCard)

        composeTestRule.onNodeWithText(toggleText).assertIsDisplayed()
    }

    @Test
    fun `GIVEN a card without a security code WHEN the save prompt is shown THEN the save security codes toggle is not shown`() {
        setContent(creditCard.copy(cardCvv = null))

        composeTestRule.onNodeWithText(toggleText).assertDoesNotExist()
    }

    @Test
    fun `GIVEN a card with an empty security code WHEN the update prompt is shown THEN the save security codes toggle is not shown`() {
        setContent(creditCard.copy(cardCvv = ""), isUpdate = true)

        composeTestRule.onNodeWithText(toggleText).assertDoesNotExist()
    }

    @Test
    fun `GIVEN a card without a security code and the toggle on WHEN the prompt is shown THEN the body does not mention security codes`() {
        setContent(creditCard.copy(cardCvv = null), saveSecurityCode = true)

        composeTestRule
            .onNodeWithText(
                testContext.getString(
                    R.string.mozac_feature_prompts_save_payment_method_prompt_body_without_security_code,
                    "Firefox",
                )
            )
            .assertIsDisplayed()
    }

    private fun setContent(card: CreditCardEntry, isUpdate: Boolean = false, saveSecurityCode: Boolean = true) {
        composeTestRule.setContent {
            CreditCardSaveDialogContent(
                creditCard = card,
                appName = "Firefox",
                isUpdate = isUpdate,
                saveSecurityCode = saveSecurityCode,
                onSaveSecurityCodeChange = {},
                onEditClick = {},
                onSave = {},
                onDismiss = {},
            )
        }
    }
}
