/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill.ui

import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.components.concept.storage.Address
import mozilla.components.concept.storage.CreditCard
import mozilla.components.service.fxa.manager.FxaAccountManager
import mozilla.components.service.sync.autofill.AutofillCreditCardsAddressesStorage
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.settings.autofill.AutofillScreenDestination
import org.mozilla.fenix.utils.Settings

@RunWith(AndroidJUnit4::class)
class AutofillSettingsMiddlewareTest {

    private lateinit var autofillSettingsStorage: AutofillCreditCardsAddressesStorage
    private lateinit var accountManager: FxaAccountManager
    private lateinit var settings: Settings
    private lateinit var updateSyncStatusAcrossDevices: (String, Boolean) -> Unit
    private lateinit var goToScreen: (String) -> Unit
    private lateinit var exitAutofillSettings: () -> Unit

    private val testDispatcher = StandardTestDispatcher()
    private val address: Address = mockk()
    private val creditCard: CreditCard = mockk()

    @Before
    fun setup() {
        autofillSettingsStorage = mockk {
            coEvery { getAllAddresses() } returns listOf(address)
            coEvery { getAllCreditCards() } returns listOf(creditCard)
        }
        accountManager = mockk(relaxUnitFun = true)
        settings = Settings(testContext)
        updateSyncStatusAcrossDevices = { _, _ -> }
        goToScreen = {}
        exitAutofillSettings = {}
    }

    @Test
    fun `GIVEN an address in storage WHEN store is initialized THEN the address is loaded`() =
        runTest(testDispatcher) {
            val middleware = buildMiddleware()
            val store = middleware.makeStore()
            testDispatcher.scheduler.advanceUntilIdle()

            assertEquals(listOf(address), store.state.addresses)
        }

    @Test
    fun `GIVEN a credit card in storage WHEN store is initialized THEN the credit card is loaded`() =
        runTest(testDispatcher) {
            val middleware = buildMiddleware()
            val store = middleware.makeStore()
            testDispatcher.scheduler.advanceUntilIdle()

            assertEquals(listOf(creditCard), store.state.creditCards)
        }

    @Test
    fun `WHEN back is clicked THEN exit autofill settings`() =
        runTest(testDispatcher) {
            var exited = false
            exitAutofillSettings = { exited = true }
            val middleware = buildMiddleware()
            val store = middleware.makeStore()

            store.dispatch(AutofillSettingsBackClicked)
            testDispatcher.scheduler.advanceUntilIdle()

            assertTrue(exited)
        }

    @Test
    fun `GIVEN an autofill settings store WHEN save fill addresses option is changed THEN save the new value`() =
        runTest(testDispatcher) {
            settings.shouldAutofillAddressDetails = false
            val middleware = buildMiddleware()
            val store = middleware.makeStore()
            store.dispatch(ChangeAddressSaveFillPreference(true))
            testDispatcher.scheduler.advanceUntilIdle()
            assertTrue(settings.shouldAutofillAddressDetails)
        }

    @Test
    fun `GIVEN an autofill settings store WHEN save fill credit cards option is changed THEN save the new value`() =
        runTest(testDispatcher) {
            settings.shouldAutofillCreditCardDetails = true
            val middleware = buildMiddleware()
            val store = middleware.makeStore()
            store.dispatch(ChangeCardSaveFillPreference(false))
            testDispatcher.scheduler.advanceUntilIdle()
            assertFalse(settings.shouldAutofillCreditCardDetails)
        }

    @Test
    fun `WHEN save security codes option is changed THEN save the new value`() =
        runTest(testDispatcher) {
            settings.shouldSaveCreditCardSecurityCode = true
            val store = buildMiddleware().makeStore()

            store.dispatch(ChangeSaveSecurityCodesPreference(false))
            testDispatcher.scheduler.advanceUntilIdle()

            assertFalse(settings.shouldSaveCreditCardSecurityCode)
        }

    @Test
    fun `GIVEN an autofill settings store WHEN sync addresses option is changed THEN save the new value`() =
        runTest(testDispatcher) {
            var newSyncAddressesOption = false
            updateSyncStatusAcrossDevices = { _, newOption ->
                newSyncAddressesOption = newOption
            }
            val middleware = buildMiddleware()
            val store = middleware.makeStore()
            store.dispatch(UpdateAddressesSyncStatus(true))
            testDispatcher.scheduler.advanceUntilIdle()
            assertTrue(newSyncAddressesOption)
        }

    @Test
    fun `GIVEN an autofill settings store WHEN sync credit cards option is changed THEN save the new value`() =
        runTest(testDispatcher) {
            var newSyncCreditCardsOption = true
            updateSyncStatusAcrossDevices = { _, newOption ->
                newSyncCreditCardsOption = newOption
            }
            val middleware = buildMiddleware()
            val store = middleware.makeStore()
            store.dispatch(UpdateCreditCardsSyncStatus(false))
            testDispatcher.scheduler.advanceUntilIdle()
            assertFalse(newSyncCreditCardsOption)
        }

    @Test
    fun `WHEN manage addresses is clicked THEN go to the manage addresses screen`() =
        runTest(testDispatcher) {
            val destinations = mutableListOf<String>()
            goToScreen = { destinations.add(it) }
            val store = buildMiddleware().makeStore()

            store.dispatch(ManageAddressesClicked)
            testDispatcher.scheduler.advanceUntilIdle()

            assertEquals(listOf(AutofillScreenDestination.MANAGE_ADDRESSES), destinations)
        }

    private fun buildMiddleware() =
        AutofillSettingsMiddleware(
            autofillSettingsStorage = autofillSettingsStorage,
            accountManager = accountManager,
            settings = settings,
            updateSyncStatusAcrossDevices = updateSyncStatusAcrossDevices,
            goToScreen = goToScreen,
            exitAutofillSettings = exitAutofillSettings,
            ioDispatcher = testDispatcher,
        )

    private fun AutofillSettingsMiddleware.makeStore(
        initialState: AutofillSettingsState = AutofillSettingsState.default
    ) =
        AutofillSettingsStore(
            initialState = initialState,
            middleware = listOf(this),
        )
}
