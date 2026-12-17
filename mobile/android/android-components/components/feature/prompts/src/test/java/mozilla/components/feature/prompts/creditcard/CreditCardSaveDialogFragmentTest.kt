/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.creditcard

import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.appcompat.widget.AppCompatTextView
import androidx.core.view.isVisible
import androidx.fragment.app.testing.FragmentScenario
import androidx.fragment.app.testing.launchFragment
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.google.android.material.R as materialR
import com.google.android.material.bottomsheet.BottomSheetBehavior
import kotlin.test.assertNotNull
import kotlinx.coroutines.awaitCancellation
import mozilla.components.concept.storage.CreditCard
import mozilla.components.concept.storage.CreditCardEntry
import mozilla.components.concept.storage.CreditCardValidationDelegate
import mozilla.components.feature.prompts.PromptFeature
import mozilla.components.feature.prompts.R
import mozilla.components.feature.prompts.dialog.TestPrompt
import mozilla.components.feature.prompts.dialog.TestPromptFeature
import mozilla.components.feature.prompts.facts.CreditCardAutofillDialogFacts
import mozilla.components.support.base.Component
import mozilla.components.support.base.facts.Action
import mozilla.components.support.base.facts.processor.CollectionProcessor
import mozilla.components.support.test.any
import mozilla.components.support.test.ext.appCompatContext
import mozilla.components.support.test.mock
import mozilla.components.support.utils.ext.pixelSizeFor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.doNothing
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.spy
import org.mockito.Mockito.verify

@RunWith(AndroidJUnit4::class)
class CreditCardSaveDialogFragmentTest {

    private val creditCard =
        CreditCardEntry(
            guid = "1",
            name = "Banana Apple",
            number = "4111111111111110",
            expiryMonth = "5",
            expiryYear = "2030",
            cardType = "amex",
            cardCvv = null,
        )
    private val sessionId = "sessionId"
    private val pendingValidationDelegate =
        object : CreditCardValidationDelegate {
            override suspend fun shouldCreateOrUpdate(creditCard: CreditCardEntry) = awaitCancellation()
        }
    private val promptRequestUID = "uid"

    @Test
    fun `WHEN the credit card save dialog fragment view is created THEN the credit card entry is displayed`() {
        val fragment =
            spy(
                CreditCardSaveDialogFragment.newInstance(
                    sessionId = sessionId,
                    promptRequestUID = promptRequestUID,
                    shouldDismissOnLoad = true,
                    creditCard = creditCard,
                    isSecurityCodeSaveEnabled = false,
                    saveSecurityCode = true,
                )
            )

        doReturn(appCompatContext).`when`(fragment).requireContext()
        doAnswer {
                FrameLayout(appCompatContext).apply {
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_header
                        }
                    )
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_message
                        }
                    )
                    addView(Button(appCompatContext).apply { id = R.id.save_confirm })
                    addView(Button(appCompatContext).apply { id = R.id.save_cancel })
                    addView(ImageView(appCompatContext).apply { id = R.id.credit_card_logo })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_number })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_expiration_date })
                }
            }
            .`when`(fragment)
            .onCreateView(any(), any(), any())

        val view = fragment.onCreateView(mock(), mock(), mock())
        fragment.onViewCreated(view, mock())

        val cardNumberTextView = view.findViewById<TextView>(R.id.credit_card_number)
        val iconImageView = view.findViewById<ImageView>(R.id.credit_card_logo)
        val expiryDateView = view.findViewById<TextView>(R.id.credit_card_expiration_date)

        assertEquals(creditCard.obfuscatedCardNumber, cardNumberTextView.text)
        assertEquals(creditCard.expiryDate, expiryDateView.text)
        assertNotNull(iconImageView.drawable)
    }

    @Test
    fun `WHEN setViewText is called with new header and button text THEN the header and button text are updated in the view`() {
        val fragment =
            spy(
                CreditCardSaveDialogFragment.newInstance(
                    sessionId = sessionId,
                    promptRequestUID = promptRequestUID,
                    shouldDismissOnLoad = true,
                    creditCard = creditCard,
                    isSecurityCodeSaveEnabled = false,
                    saveSecurityCode = true,
                )
            )

        doReturn(appCompatContext).`when`(fragment).requireContext()
        doAnswer {
                FrameLayout(appCompatContext).apply {
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_header
                        }
                    )
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_message
                        }
                    )
                    addView(Button(appCompatContext).apply { id = R.id.save_confirm })
                    addView(Button(appCompatContext).apply { id = R.id.save_cancel })
                    addView(ImageView(appCompatContext).apply { id = R.id.credit_card_logo })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_number })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_expiration_date })
                }
            }
            .`when`(fragment)
            .onCreateView(any(), any(), any())

        val view = fragment.onCreateView(mock(), mock(), mock())
        fragment.onViewCreated(view, mock())

        val headerTextView = view.findViewById<AppCompatTextView>(R.id.save_credit_card_header)
        val messageTextView = view.findViewById<AppCompatTextView>(R.id.save_credit_card_message)
        val cancelButtonView = view.findViewById<Button>(R.id.save_cancel)
        val confirmButtonView = view.findViewById<Button>(R.id.save_confirm)

        val header = "header"
        val cancelButtonText = "cancelButtonText"
        val confirmButtonText = "confirmButtonText"

        fragment.setViewText(
            view = view,
            header = header,
            cancelButtonText = cancelButtonText,
            confirmButtonText = confirmButtonText,
            showMessageBody = false,
        )

        assertEquals(header, headerTextView.text)
        assertEquals(cancelButtonText, cancelButtonView.text)
        assertEquals(confirmButtonText, confirmButtonView.text)
        assertFalse(messageTextView.isVisible)

        fragment.setViewText(
            view = view,
            header = header,
            cancelButtonText = cancelButtonText,
            confirmButtonText = confirmButtonText,
            showMessageBody = true,
        )

        assertTrue(messageTextView.isVisible)
    }

    @Test
    fun `WHEN the confirm button is clicked THEN the prompt feature is notified`() {
        val mockFeature: PromptFeature = mock()
        val fragment =
            spy(
                CreditCardSaveDialogFragment.newInstance(
                    sessionId = sessionId,
                    promptRequestUID = promptRequestUID,
                    shouldDismissOnLoad = true,
                    creditCard = creditCard,
                    isSecurityCodeSaveEnabled = false,
                    saveSecurityCode = true,
                )
            )

        fragment.feature = mockFeature

        doReturn(appCompatContext).`when`(fragment).requireContext()
        doAnswer {
                FrameLayout(appCompatContext).apply {
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_header
                        }
                    )
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_message
                        }
                    )
                    addView(Button(appCompatContext).apply { id = R.id.save_confirm })
                    addView(Button(appCompatContext).apply { id = R.id.save_cancel })
                    addView(ImageView(appCompatContext).apply { id = R.id.credit_card_logo })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_number })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_expiration_date })
                }
            }
            .`when`(fragment)
            .onCreateView(any(), any(), any())
        doNothing().`when`(fragment).dismiss()

        val view = fragment.onCreateView(mock(), mock(), mock())
        fragment.onViewCreated(view, mock())

        val buttonView = view.findViewById<Button>(R.id.save_confirm)

        buttonView.performClick()

        verify(mockFeature)
            .onConfirm(
                sessionId = sessionId,
                promptRequestUID = promptRequestUID,
                value = creditCard,
            )
    }

    @Test
    fun `WHEN the cancel button is clicked THEN the prompt feature is notified`() {
        val mockFeature: PromptFeature = mock()
        val fragment =
            spy(
                CreditCardSaveDialogFragment.newInstance(
                    sessionId = sessionId,
                    promptRequestUID = promptRequestUID,
                    shouldDismissOnLoad = true,
                    creditCard = creditCard,
                    isSecurityCodeSaveEnabled = false,
                    saveSecurityCode = true,
                )
            )

        fragment.feature = mockFeature

        doReturn(appCompatContext).`when`(fragment).requireContext()
        doAnswer {
                FrameLayout(appCompatContext).apply {
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_header
                        }
                    )
                    addView(
                        AppCompatTextView(appCompatContext).apply {
                            id = R.id.save_credit_card_message
                        }
                    )
                    addView(Button(appCompatContext).apply { id = R.id.save_confirm })
                    addView(Button(appCompatContext).apply { id = R.id.save_cancel })
                    addView(ImageView(appCompatContext).apply { id = R.id.credit_card_logo })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_number })
                    addView(TextView(appCompatContext).apply { id = R.id.credit_card_expiration_date })
                }
            }
            .`when`(fragment)
            .onCreateView(any(), any(), any())
        doNothing().`when`(fragment).dismiss()

        val view = fragment.onCreateView(mock(), mock(), mock())
        fragment.onViewCreated(view, mock())

        val buttonView = view.findViewById<Button>(R.id.save_cancel)

        buttonView.performClick()

        verify(mockFeature)
            .onCancel(
                sessionId = sessionId,
                promptRequestUID = promptRequestUID,
            )
    }

    @Test
    fun `WHEN the confirm save button is clicked THEN the appropriate fact is emitted`() {
        val fragment =
            spy(
                CreditCardSaveDialogFragment.newInstance(
                    sessionId = sessionId,
                    promptRequestUID = promptRequestUID,
                    shouldDismissOnLoad = true,
                    creditCard = creditCard,
                    isSecurityCodeSaveEnabled = false,
                    saveSecurityCode = true,
                )
            )

        fragment.confirmResult = CreditCardValidationDelegate.Result.CanBeCreated

        CollectionProcessor.withFactCollection { facts ->
            fragment.emitSaveUpdateFact(saveSecurityCode = null)

            assertEquals(1, facts.size)
            val fact = facts.single()
            assertEquals(Component.FEATURE_PROMPTS, fact.component)
            assertEquals(Action.CONFIRM, fact.action)
            assertEquals(
                CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_CREATED,
                fact.item,
            )
        }
    }

    @Test
    fun `WHEN the confirm update button is clicked THEN the appropriate fact is emitted`() {
        val fragment =
            spy(
                CreditCardSaveDialogFragment.newInstance(
                    sessionId = sessionId,
                    promptRequestUID = promptRequestUID,
                    shouldDismissOnLoad = true,
                    creditCard = creditCard,
                    isSecurityCodeSaveEnabled = false,
                    saveSecurityCode = true,
                )
            )

        fragment.confirmResult = CreditCardValidationDelegate.Result.CanBeUpdated(mock())

        CollectionProcessor.withFactCollection { facts ->
            fragment.emitSaveUpdateFact(saveSecurityCode = null)

            assertEquals(1, facts.size)
            val fact = facts.single()
            assertEquals(Component.FEATURE_PROMPTS, fact.component)
            assertEquals(Action.CONFIRM, fact.action)
            assertEquals(
                CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_UPDATED,
                fact.item,
            )
        }
    }

    @Test
    fun `WHEN the card is checked more than once THEN the save prompt shown fact is emitted once`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment {
                it.onCardChecked(CreditCardValidationDelegate.Result.CanBeCreated)
                it.onCardChecked(CreditCardValidationDelegate.Result.CanBeUpdated(mock()))
            }

            val fact = facts.single()
            assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_SHOWN, fact.item)
            assertEquals(
                CreditCardAutofillDialogFacts.CardStatus.NEW_CARD.value,
                fact.metadata?.get(CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS),
            )
        }
    }

    @Test
    fun `GIVEN the save prompt shown fact was emitted WHEN the fragment is recreated THEN it is not emitted again`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)
        scenario.onFragment { it.onCardChecked(CreditCardValidationDelegate.Result.CanBeCreated) }

        CollectionProcessor.withFactCollection { facts ->
            scenario.recreate()
            scenario.onFragment {}

            assertTrue(facts.isEmpty())
        }
    }

    @Test
    fun `GIVEN the fragment is recreated before the card is checked WHEN the check cannot run THEN the save prompt shown fact is emitted with an unknown status`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)

        CollectionProcessor.withFactCollection { facts ->
            scenario.recreate()
            scenario.onFragment { it.onCardChecked(null) }

            assertEquals(
                CreditCardAutofillDialogFacts.CardStatus.UNKNOWN.value,
                facts.single().metadata?.get(CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS),
            )
        }
    }

    @Test
    fun `WHEN the dismiss button is clicked THEN the save prompt dismissed fact is emitted with the card status`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)
        scenario.onFragment { it.onCardChecked(CreditCardValidationDelegate.Result.CanBeCreated) }

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment { it.onDismissClicked() }

            val fact = facts.single()
            assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_DISMISSED, fact.item)
            assertEquals(
                mapOf(
                    CreditCardAutofillDialogFacts.MetadataKeys.DISMISS_METHOD to
                        CreditCardAutofillDialogFacts.DismissMethod.DISMISS_BUTTON.value,
                    CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS to
                        CreditCardAutofillDialogFacts.CardStatus.NEW_CARD.value,
                ),
                fact.metadata,
            )
        }
    }

    @Test
    fun `GIVEN the fragment was recreated WHEN the sheet is cancelled THEN the save prompt dismissed fact keeps the card status`() {
        val savedCard =
            CreditCard(
                guid = "1",
                billingName = "Banana Apple",
                cardNumber = "4111111111111110",
                cardNumberLast4 = "1110",
                expiryMonth = 5,
                expiryYear = 2030,
                cardType = "amex",
                cardCvv = "123",
            )
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)
        scenario.onFragment { it.onCardChecked(CreditCardValidationDelegate.Result.CanBeUpdated(savedCard)) }
        scenario.recreate()

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment { it.onCancel(it.requireDialog()) }

            val fact = facts.single()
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
    fun `WHEN the user saves edits with a changed field THEN the save prompt edited fact is emitted with the card status`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)
        scenario.onFragment { it.onCardChecked(CreditCardValidationDelegate.Result.CanBeCreated) }

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment { it.onCardEdited(listOf(CreditCardAutofillDialogFacts.EditedField.EXPIRY_YEAR)) }

            val fact = facts.single()
            assertEquals(CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_EDITED, fact.item)
            assertEquals(true, fact.metadata?.get(CreditCardAutofillDialogFacts.EditedField.EXPIRY_YEAR.value))
            assertEquals(
                CreditCardAutofillDialogFacts.CardStatus.NEW_CARD.value,
                fact.metadata?.get(CreditCardAutofillDialogFacts.MetadataKeys.CARD_STATUS),
            )
        }
    }

    @Test
    fun `WHEN the user saves edits without a changed field THEN no save prompt edited fact is emitted`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)
        scenario.onFragment { it.onCardChecked(CreditCardValidationDelegate.Result.CanBeCreated) }

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment { it.onCardEdited(emptyList()) }

            assertTrue(facts.isEmpty())
        }
    }

    @Test
    fun `GIVEN the card was not checked yet WHEN the prompt is dismissed THEN no save prompt dismissed fact is emitted`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment {
                it.onCancel(it.requireDialog())
                it.onDismissClicked()
            }

            assertTrue(
                facts.none { it.item == CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_SAVE_PROMPT_DISMISSED }
            )
        }
    }

    @Test
    fun `GIVEN security code saving is enabled WHEN save is clicked THEN the save fact reports the toggle state`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(pendingValidationDelegate), true)

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment { it.onSaveClicked(saveSecurityCode = false) }

            val fact = facts.single { it.item == CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_CREATED }
            assertEquals(mapOf(CreditCardAutofillDialogFacts.MetadataKeys.SAVE_SECURITY_CODE to false), fact.metadata)
        }
    }

    @Test
    fun `GIVEN security code saving is disabled WHEN save is clicked THEN the save fact has no toggle state`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(), false)

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment { it.onSaveClicked(saveSecurityCode = true) }

            val fact = facts.single { it.item == CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_CREATED }
            assertNull(fact.metadata)
        }
    }

    @Test
    fun `WHEN the prompt is shown THEN the bottom sheet width is limited by MozDialogStyle`() {
        val scenario = launchSecurityCodeFragment(TestPromptFeature(), isSecurityCodeSaveEnabled = true)

        scenario.onFragment { fragment ->
            val bottomSheet = fragment.requireDialog().findViewById<FrameLayout>(materialR.id.design_bottom_sheet)
            val expectedMaxWidth = fragment.pixelSizeFor(R.dimen.mozac_feature_prompts_bottom_sheet_max_width)

            assertEquals(expectedMaxWidth, BottomSheetBehavior.from(bottomSheet).maxWidth)
        }
    }

    private fun launchSecurityCodeFragment(
        feature: TestPromptFeature,
        isSecurityCodeSaveEnabled: Boolean,
    ): FragmentScenario<CreditCardSaveDialogFragment> {
        val arguments =
            CreditCardSaveDialogFragment.newInstance(
                    sessionId = sessionId,
                    promptRequestUID = promptRequestUID,
                    shouldDismissOnLoad = true,
                    creditCard = creditCard.copy(cardCvv = "123"),
                    isSecurityCodeSaveEnabled = isSecurityCodeSaveEnabled,
                    saveSecurityCode = true,
                )
                .requireArguments()
        val scenario =
            launchFragment<CreditCardSaveDialogFragment>(
                initialState = Lifecycle.State.CREATED,
                fragmentArgs = arguments,
                themeResId = materialR.style.Theme_MaterialComponents,
            )
        scenario.onFragment { it.feature = feature }
        scenario.moveToState(Lifecycle.State.RESUMED)
        return scenario
    }

    @Test
    fun `GIVEN security code saving is enabled and the toggle is on WHEN save is clicked THEN the security code is confirmed and the toggle is reported`() {
        val feature = TestPromptFeature()
        val scenario = launchSecurityCodeFragment(feature, isSecurityCodeSaveEnabled = true)

        scenario.onFragment { it.onSaveClicked(saveSecurityCode = true) }

        assertEquals(true, feature.saveSecurityCode)
        assertEquals(
            TestPrompt(sessionId, promptRequestUID, creditCard.copy(cardCvv = "123")),
            feature.confirmedPrompt,
        )
    }

    @Test
    fun `GIVEN security code saving is enabled and the toggle is off WHEN save is clicked THEN the security code is not confirmed and the toggle is reported`() {
        val feature = TestPromptFeature()
        val scenario = launchSecurityCodeFragment(feature, isSecurityCodeSaveEnabled = true)

        scenario.onFragment { it.onSaveClicked(saveSecurityCode = false) }

        assertEquals(false, feature.saveSecurityCode)
        assertEquals(
            TestPrompt(sessionId, promptRequestUID, creditCard.copy(cardCvv = null)),
            feature.confirmedPrompt,
        )
    }

    @Test
    fun `GIVEN security code saving is disabled WHEN save is clicked THEN the security code is not confirmed and no toggle is reported`() {
        val feature = TestPromptFeature()
        val scenario = launchSecurityCodeFragment(feature, isSecurityCodeSaveEnabled = false)

        scenario.onFragment { it.onSaveClicked(saveSecurityCode = true) }

        assertNull(feature.saveSecurityCode)
        assertEquals(
            TestPrompt(sessionId, promptRequestUID, creditCard.copy(cardCvv = null)),
            feature.confirmedPrompt,
        )
    }

    @Test
    fun `GIVEN security code saving is enabled and the card has no security code WHEN save is clicked THEN the card is confirmed and no toggle is reported`() {
        val feature = TestPromptFeature()
        val scenario = launchSecurityCodeFragment(feature, isSecurityCodeSaveEnabled = true)

        CollectionProcessor.withFactCollection { facts ->
            scenario.onFragment { it.onSaveClicked(saveSecurityCode = true, card = creditCard) }

            assertNull(feature.saveSecurityCode)
            assertEquals(TestPrompt(sessionId, promptRequestUID, creditCard), feature.confirmedPrompt)
            val fact = facts.single { it.item == CreditCardAutofillDialogFacts.Items.AUTOFILL_CREDIT_CARD_CREATED }
            assertNull(fact.metadata)
        }
    }

    @Test
    fun `GIVEN security code saving is enabled WHEN the prompt is dismissed THEN nothing is confirmed and no toggle is reported`() {
        val feature = TestPromptFeature()
        val scenario = launchSecurityCodeFragment(feature, isSecurityCodeSaveEnabled = true)

        scenario.onFragment { it.onDismissClicked() }

        assertNull(feature.saveSecurityCode)
        assertNull(feature.confirmedPrompt)
        assertEquals(TestPrompt(sessionId, promptRequestUID, null), feature.canceledPrompt)
    }

    @Test
    fun `GIVEN the user edited the credit card WHEN save is clicked THEN the edited credit card is confirmed`() {
        val feature = TestPromptFeature()
        val scenario = launchSecurityCodeFragment(feature, isSecurityCodeSaveEnabled = true)
        val editedCard = creditCard.copy(name = "Firstname Lastname", expiryMonth = "8", cardCvv = "4567")

        scenario.onFragment { it.onSaveClicked(saveSecurityCode = true, card = editedCard) }

        assertEquals(TestPrompt(sessionId, promptRequestUID, editedCard), feature.confirmedPrompt)
    }
}
