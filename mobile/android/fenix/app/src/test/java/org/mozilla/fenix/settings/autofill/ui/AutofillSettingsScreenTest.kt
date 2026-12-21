/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill.ui

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import mozilla.components.concept.storage.Address
import mozilla.components.concept.storage.CreditCard
import mozilla.components.service.fxa.manager.FxaAccountManager
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.utils.Settings

@RunWith(AndroidJUnit4::class)
class AutofillSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val dispatchedActions = mutableListOf<AutofillSettingsAction>()

    @Test
    fun `GIVEN no saved addresses WHEN add address is clicked THEN the add address action is dispatched`() {
        setContent()

        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_addresses_add_address)).performClick()

        assertEquals(listOf(AddAddressClicked), dispatchedActions)
    }

    @Test
    fun `GIVEN saved addresses WHEN manage addresses is clicked THEN the manage addresses action is dispatched`() {
        setContent(
            AutofillSettingsState.default.copy(
                addresses =
                    listOf(
                        Address(
                            guid = "1",
                            name = "Banana Apple",
                            organization = "",
                            streetAddress = "123 Main Street",
                            addressLevel3 = "",
                            addressLevel2 = "Toronto",
                            addressLevel1 = "ON",
                            postalCode = "M5V 1A1",
                            country = "CA",
                            tel = "",
                            email = "",
                        )
                    )
            )
        )

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_manage_addresses))
            .performScrollTo()
            .performClick()

        assertEquals(listOf(ManageAddressesClicked), dispatchedActions)
    }

    @Test
    fun `GIVEN the address feature is enabled WHEN the screen is displayed THEN the autofill title, addresses and payment methods sections are shown`() {
        setContent(isAddressFeatureEnabled = true)

        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_autofill)).assertIsDisplayed()
        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_addresses)).assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_save_and_autofill_addresses_2))
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_2))
            .performScrollTo()
            .assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_save_and_autofill_cards_2))
            .performScrollTo()
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN the address feature is disabled WHEN the screen is displayed THEN only the payment methods settings are shown`() {
        setContent(isAddressFeatureEnabled = false)

        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_autofill)).assertDoesNotExist()
        composeTestRule.onNodeWithText(testContext.getString(R.string.preferences_addresses)).assertDoesNotExist()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_save_and_autofill_addresses_2))
            .assertDoesNotExist()
        composeTestRule
            .onAllNodesWithText(testContext.getString(R.string.preferences_credit_cards_2))
            .assertCountEquals(1)
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_save_and_autofill_cards_2))
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN saving security codes is not enabled WHEN the screen is displayed THEN the save security codes switch is hidden`() {
        setContent(isCreditCardSecurityCodeEnabled = false)

        composeTestRule.onNodeWithText(saveSecurityCodesLabel).assertDoesNotExist()
    }

    @Test
    fun `GIVEN save security codes and fill cards are on WHEN save security codes is clicked THEN the switch is turned off`() {
        setContent(
            AutofillSettingsState.default.copy(
                shouldAutofillCreditCardDetails = true,
                shouldSaveCreditCardSecurityCode = true,
            ),
            isCreditCardSecurityCodeEnabled = true,
        )

        composeTestRule.onNodeWithText(saveSecurityCodesLabel).performScrollTo().assertIsSelected().performClick()

        assertTrue(dispatchedActions.contains(ChangeSaveSecurityCodesPreference(false)))
        composeTestRule.onNodeWithText(saveSecurityCodesLabel).assertIsNotSelected()
    }

    @Test
    fun `GIVEN save fill cards is off WHEN the screen is displayed THEN the save security codes switch is off and cannot be clicked`() {
        setContent(
            AutofillSettingsState.default.copy(
                shouldAutofillCreditCardDetails = false,
                shouldSaveCreditCardSecurityCode = true,
            ),
            isCreditCardSecurityCodeEnabled = true,
        )

        composeTestRule
            .onNodeWithText(saveSecurityCodesLabel)
            .performScrollTo()
            .assertIsNotSelected()
            .assertHasNoClickAction()
    }

    @Test
    fun `GIVEN no saved cards WHEN add card is clicked THEN the add card action is dispatched`() {
        setContent()

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.credit_cards_add_card))
            .performScrollTo()
            .performClick()

        assertEquals(listOf(AddCardClicked), dispatchedActions)
    }

    @Test
    fun `GIVEN saved cards WHEN manage cards is clicked THEN the manage cards action is dispatched`() {
        setContent(
            AutofillSettingsState.default.copy(
                creditCards =
                    listOf(
                        CreditCard(
                            guid = "1",
                            billingName = "Banana Apple",
                            cardNumber = "4111111111111111",
                            cardNumberLast4 = "1111",
                            expiryMonth = 1,
                            expiryYear = 2030,
                            cardType = "visa",
                            cardCvv = null,
                        )
                    )
            )
        )

        composeTestRule.onNodeWithText(testContext.getString(R.string.credit_cards_add_card)).assertDoesNotExist()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_manage_saved_cards_2))
            .performScrollTo()
            .performClick()

        assertEquals(listOf(ManageCreditCardsClicked), dispatchedActions)
    }

    @Test
    fun `GIVEN the user is signed out WHEN sync cards across devices is clicked THEN the sync cards action is dispatched`() {
        setContent()

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_sync_cards))
            .assertDoesNotExist()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_sync_cards_across_devices))
            .performScrollTo()
            .performClick()

        assertEquals(listOf(SyncCardsAcrossDevicesClicked), dispatchedActions)
    }

    @Test
    fun `GIVEN the user is signed out WHEN sync addresses across devices is clicked THEN the sync addresses action is dispatched`() {
        setContent()

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_sync_addresses_across_devices))
            .performScrollTo()
            .performClick()

        assertEquals(listOf(SyncAddressesAcrossDevicesClicked), dispatchedActions)
    }

    @Test
    fun `GIVEN the user is signed in WHEN the sync cards switch is clicked THEN the cards sync status is turned on`() {
        setContent(accountManager = signedInAccountManager())

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_sync_cards_across_devices))
            .assertDoesNotExist()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_sync_cards))
            .performScrollTo()
            .assertIsNotSelected()
            .performClick()

        assertEquals(listOf(UpdateCreditCardsSyncStatus(true)), dispatchedActions)
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_sync_cards))
            .assertIsSelected()
    }

    @Test
    fun `GIVEN the user is signed in WHEN the sync addresses switch is clicked THEN the addresses sync status is turned on`() {
        setContent(accountManager = signedInAccountManager())

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_sync_addresses))
            .performScrollTo()
            .performClick()

        assertEquals(listOf(UpdateAddressesSyncStatus(true)), dispatchedActions)
    }

    @Test
    fun `GIVEN address sync is not enabled WHEN the screen is displayed THEN the address sync options are hidden`() {
        setContent(isAddressSyncEnabled = false)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_sync_addresses_across_devices))
            .assertDoesNotExist()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_addresses_sync_addresses))
            .assertDoesNotExist()
    }

    @Test
    fun `GIVEN the settings middleware WHEN save and fill payment methods is clicked THEN the choice is stored in settings`() {
        val settings = Settings(testContext)
        settings.shouldAutofillCreditCardDetails = true
        setContentWithSettingsMiddleware(settings)

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preferences_credit_cards_save_and_autofill_cards_2))
            .performScrollTo()
            .performClick()

        assertFalse(settings.shouldAutofillCreditCardDetails)
    }

    @Test
    fun `GIVEN the settings middleware WHEN save security codes is clicked THEN the choice is stored in settings`() {
        val settings = Settings(testContext)
        settings.shouldAutofillCreditCardDetails = true
        settings.shouldSaveCreditCardSecurityCode = true
        settings.isCreditCardSecurityCodeEnabled = true
        setContentWithSettingsMiddleware(settings)

        composeTestRule.onNodeWithText(saveSecurityCodesLabel).performScrollTo().performClick()

        assertFalse(settings.shouldSaveCreditCardSecurityCode)
    }

    private val saveSecurityCodesLabel: String
        get() = testContext.getString(R.string.preferences_credit_cards_save_security_codes)

    private fun signedInAccountManager(): FxaAccountManager = mockk {
        every { authenticatedAccount() } returns mockk()
        every { accountNeedsReauth() } returns false
    }

    private fun setContentWithSettingsMiddleware(settings: Settings) {
        val accountManager: FxaAccountManager = mockk(relaxed = true)
        every { accountManager.authenticatedAccount() } returns null
        every { accountManager.accountNeedsReauth() } returns false
        val middleware =
            AutofillSettingsMiddleware(
                autofillSettingsStorage =
                    mockk {
                        coEvery { getAllAddresses() } returns emptyList()
                        coEvery { getAllCreditCards() } returns emptyList()
                    },
                accountManager = accountManager,
                settings = settings,
                updateSyncStatusAcrossDevices = { _, _ -> },
                goToScreen = {},
                exitAutofillSettings = {},
                ioDispatcher = Dispatchers.Unconfined,
            )
        val store =
            AutofillSettingsStore(
                initialState =
                    AutofillSettingsState.default.copy(
                        shouldAutofillCreditCardDetails = settings.shouldAutofillCreditCardDetails,
                        shouldSaveCreditCardSecurityCode = settings.shouldSaveCreditCardSecurityCode,
                        isCreditCardSecurityCodeEnabled = settings.isCreditCardSecurityCodeEnabled,
                    ),
                middleware = listOf(middleware),
            )

        composeTestRule.setContent {
            AutofillSettingsScreen(
                buildStore = { store },
                accountManager = accountManager,
            )
        }
        composeTestRule.waitForIdle()
    }

    private fun setContent(
        initialState: AutofillSettingsState = AutofillSettingsState.default,
        isAddressFeatureEnabled: Boolean = true,
        isAddressSyncEnabled: Boolean = true,
        isCreditCardSecurityCodeEnabled: Boolean = false,
        accountManager: FxaAccountManager? = null,
    ) {
        val store =
            AutofillSettingsStore(
                initialState =
                    initialState.copy(
                        isAddressFeatureEnabled = isAddressFeatureEnabled,
                        isAddressSyncEnabled = isAddressSyncEnabled,
                        isCreditCardSecurityCodeEnabled = isCreditCardSecurityCodeEnabled,
                    ),
                middleware =
                    listOf { _, next, action ->
                        dispatchedActions.add(action)
                        next(action)
                    },
            )

        composeTestRule.setContent {
            AutofillSettingsScreen(
                buildStore = { store },
                accountManager = accountManager,
            )
        }
        composeTestRule.waitForIdle()
        dispatchedActions.clear()
    }
}
