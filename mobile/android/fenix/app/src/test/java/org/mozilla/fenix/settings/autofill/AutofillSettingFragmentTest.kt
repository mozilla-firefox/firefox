/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.autofill

import android.content.Context
import androidx.fragment.app.FragmentActivity
import androidx.navigation.NavController
import androidx.preference.Preference
import androidx.preference.SwitchPreferenceCompat
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlin.test.assertNotNull
import kotlinx.coroutines.test.runTest
import mozilla.components.concept.storage.Address
import mozilla.components.concept.storage.CreditCard
import mozilla.components.support.locale.LocaleManager
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.CreditCards
import org.mozilla.fenix.R
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.ext.getPreferenceKey
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.settings.biometric.AutomotiveSensitiveDataAuthenticator
import org.mozilla.fenix.settings.requirePreference
import org.mozilla.fenix.utils.Settings
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
// Set the locale to the US which is a supported region to ensure that the tests go through the correct code path.
@Config(qualifiers = "en-rUS")
class AutofillSettingFragmentTest {
    private lateinit var autofillSettingFragment: AutofillSettingFragment
    private val navController: NavController = mockk(relaxed = true)
    private lateinit var settings: Settings

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    @Before
    fun setUp() {
        // A locale stored by another test overrides the @Config locale and can turn off the address feature.
        LocaleManager.clear(testContext)
        settings = Settings(testContext)
        settings.enableComposeAutofillSettings = false
        settings.addressFeature = true
        settings.shouldAutofillAddressDetails = true
        settings.isAddressSyncEnabled = true
        settings.shouldAutofillCreditCardDetails = true
        every { testContext.components.settings } returns settings
        every { testContext.components.core } returns mockk(relaxed = true)

        autofillSettingFragment = AutofillSettingFragment()

        val activity = Robolectric.buildActivity(FragmentActivity::class.java).create().get()

        activity.supportFragmentManager
            .beginTransaction()
            .add(autofillSettingFragment, "CreditCardsSettingFragmentTest")
            .commitNow()
    }

    @Test
    fun `GIVEN the list of credit cards is not empty, WHEN fragment is displayed THEN the manage credit cards pref is 'Manage cards'`() =
        runTest {
            val preferenceTitle = testContext.getString(R.string.preferences_credit_cards_manage_saved_cards_2)
            val manageCardsPreference =
                autofillSettingFragment.findPreference<Preference>(
                    autofillSettingFragment.getPreferenceKey(R.string.pref_key_credit_cards_manage_cards)
                )

            val creditCards: List<CreditCard> = listOf(mockk(), mockk())

            val state = AutofillFragmentState(creditCards = creditCards)
            val store = AutofillFragmentStore(state)

            autofillSettingFragment.updateCardManagementPreference(
                store.state.creditCards.isNotEmpty(),
                navController,
            )

            assertNull(manageCardsPreference?.icon)
            assertEquals(preferenceTitle, manageCardsPreference?.title)
        }

    @Test
    fun `GIVEN the list of credit cards is empty, WHEN fragment is displayed THEN the manage credit cards pref is 'Add card'`() =
        runTest {
            val preferenceTitle = testContext.getString(R.string.preferences_credit_cards_add_credit_card_2)
            val manageCardsPreference =
                autofillSettingFragment.findPreference<Preference>(
                    autofillSettingFragment.getPreferenceKey(R.string.pref_key_credit_cards_manage_cards)
                )

            val directions = AutofillSettingFragmentDirections.actionAutofillSettingFragmentToCreditCardEditorFragment()

            val state = AutofillFragmentState()
            val store = AutofillFragmentStore(state)

            autofillSettingFragment.updateCardManagementPreference(
                store.state.creditCards.isNotEmpty(),
                navController,
            )

            assertNotNull(manageCardsPreference?.icon)
            assertEquals(preferenceTitle, manageCardsPreference.title)

            manageCardsPreference.onPreferenceClickListener?.onPreferenceClick(manageCardsPreference)

            verify { navController.navigate(directions) }
        }

    @Test
    fun `GIVEN the list of addresses is not empty WHEN fragment is displayed THEN the manage addresses preference label is 'Manage addresses'`() =
        runTest {
            val preferenceTitle = testContext.getString(R.string.preferences_addresses_manage_addresses)
            val manageAddressesPreference =
                autofillSettingFragment.findPreference<Preference>(
                    autofillSettingFragment.getPreferenceKey(R.string.pref_key_addresses_manage_addresses)
                )

            val addresses: List<Address> = listOf(mockk(), mockk())

            val state = AutofillFragmentState(addresses = addresses)
            val store = AutofillFragmentStore(state)

            autofillSettingFragment.updateAddressPreference(
                store.state.addresses.isNotEmpty(),
                navController,
            )

            assertNull(manageAddressesPreference?.icon)
            assertEquals(preferenceTitle, manageAddressesPreference?.title)

            manageAddressesPreference?.onPreferenceClickListener?.onPreferenceClick(manageAddressesPreference)

            verify {
                navController.navigate(
                    AutofillSettingFragmentDirections.actionAutofillSettingFragmentToAddressManagementFragment()
                )
            }
        }

    @Test
    fun `GIVEN the list of addresses is empty WHEN fragment is displayed THEN the manage addresses preference label is 'Add address'`() =
        runTest {
            val preferenceTitle = testContext.getString(R.string.preferences_addresses_add_address)
            val manageAddressesPreference =
                autofillSettingFragment.findPreference<Preference>(
                    autofillSettingFragment.getPreferenceKey(R.string.pref_key_addresses_manage_addresses)
                )

            val state = AutofillFragmentState()
            val store = AutofillFragmentStore(state)

            autofillSettingFragment.updateAddressPreference(
                store.state.addresses.isNotEmpty(),
                navController,
            )

            assertNotNull(manageAddressesPreference?.icon)
            assertEquals(preferenceTitle, manageAddressesPreference.title)

            manageAddressesPreference.onPreferenceClickListener?.onPreferenceClick(manageAddressesPreference)

            verify {
                navController.navigate(
                    AutofillSettingFragmentDirections.actionAutofillSettingFragmentToAddressEditorFragment()
                )
            }
        }

    @Test
    fun `GIVEN the autofill addresses feature is enabled THEN the addresses switch preference is checked`() = runTest {
        settings.shouldAutofillAddressDetails = true

        val autofillAddressesPreference =
            autofillSettingFragment.findPreference<SwitchPreferenceCompat>(
                autofillSettingFragment.getPreferenceKey(R.string.pref_key_addresses_save_and_autofill_addresses)
            )

        autofillSettingFragment.updateSaveAndAutofillAddressesSwitch()

        assertNotNull(autofillAddressesPreference)
        assertTrue(autofillAddressesPreference.isChecked)
    }

    @Test
    fun `GIVEN the autofill addresses feature & sync are enabled THEN the sync addresses preference is visible`() =
        runTest {
            settings.isAddressSyncEnabled = true

            autofillSettingFragment.updateAddressPreference(
                hasAddresses = false,
                navController = navController,
            )
            val addressSyncPreference =
                autofillSettingFragment.requirePreference<Preference>(
                    R.string.pref_key_addresses_sync_cards_across_devices
                )

            assertTrue(
                "Address sync preference should be visible when address sync is enabled",
                addressSyncPreference.isVisible,
            )
        }

    @Test
    fun `GIVEN the autofill addresses feature AND sync is not enabled THEN the sync addresses preference is hidden`() =
        runTest {
            settings.isAddressSyncEnabled = false

            autofillSettingFragment.updateAddressPreference(
                hasAddresses = false,
                navController = navController,
            )
            val addressSyncPreference =
                autofillSettingFragment.requirePreference<Preference>(
                    R.string.pref_key_addresses_sync_cards_across_devices
                )

            assertFalse(
                "Address sync preference should not be visible when address sync is disabled",
                addressSyncPreference.isVisible,
            )
        }

    @Test
    fun `GIVEN the autofill addresses feature is disabled THEN the addresses switch preference is NOT checked`() =
        runTest {
            settings.shouldAutofillAddressDetails = false

            val autofillAddressesPreference =
                autofillSettingFragment.findPreference<SwitchPreferenceCompat>(
                    autofillSettingFragment.getPreferenceKey(R.string.pref_key_addresses_save_and_autofill_addresses)
                )

            autofillSettingFragment.updateSaveAndAutofillAddressesSwitch()

            assertNotNull(autofillAddressesPreference)
            assertFalse(autofillAddressesPreference.isChecked)
        }

    @Test
    fun `GIVEN the autofill cards feature is enabled THEN cards the switch preference is checked`() = runTest {
        settings.shouldAutofillCreditCardDetails = true

        val autofillCardsPreference =
            autofillSettingFragment.findPreference<SwitchPreferenceCompat>(
                autofillSettingFragment.getPreferenceKey(R.string.pref_key_credit_cards_save_and_autofill_cards)
            )

        autofillSettingFragment.updateSaveAndAutofillCardsSwitch()

        assertNotNull(autofillCardsPreference)
        assertTrue(autofillCardsPreference.isChecked)
    }

    @Test
    fun `GIVEN the autofill cards feature is disabled THEN the cards switch preference is NOT checked`() = runTest {
        settings.shouldAutofillCreditCardDetails = false

        val autofillCardsPreference =
            autofillSettingFragment.findPreference<SwitchPreferenceCompat>(
                autofillSettingFragment.getPreferenceKey(R.string.pref_key_credit_cards_save_and_autofill_cards)
            )

        autofillSettingFragment.updateSaveAndAutofillCardsSwitch()

        assertNotNull(autofillCardsPreference)
        assertFalse(autofillCardsPreference.isChecked)
    }

    @Test
    fun `GIVEN saving security codes is disabled THEN the save security codes switch is hidden`() {
        settings.isCreditCardSecurityCodeEnabled = false

        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        assertFalse(saveSecurityCodesPreference().isVisible)
    }

    @Test
    fun `GIVEN saving security codes is enabled THEN the save security codes switch is visible and shows the saved choice`() {
        settings.isCreditCardSecurityCodeEnabled = true
        settings.shouldSaveCreditCardSecurityCode = true

        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        val preference = saveSecurityCodesPreference()
        assertTrue(preference.isVisible)
        assertTrue(preference.isChecked)
        assertEquals(
            testContext.getString(
                R.string.preferences_credit_cards_save_security_codes_summary,
                testContext.getString(R.string.app_name),
            ),
            preference.summary,
        )
    }

    @Test
    fun `GIVEN the user turned off saving security codes THEN the save security codes switch is NOT checked`() {
        settings.isCreditCardSecurityCodeEnabled = true
        settings.shouldSaveCreditCardSecurityCode = false

        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        assertFalse(saveSecurityCodesPreference().isChecked)
    }

    @Test
    fun `WHEN the save security codes switch is toggled THEN the user's choice is stored`() {
        settings.isCreditCardSecurityCodeEnabled = true
        autofillSettingFragment.updateSaveSecurityCodesSwitch()
        val preference = saveSecurityCodesPreference()

        assertTrue(preference.callChangeListener(false))
        assertFalse(settings.shouldSaveCreditCardSecurityCode)

        assertTrue(preference.callChangeListener(true))
        assertTrue(settings.shouldSaveCreditCardSecurityCode)
    }

    @Test
    fun `WHEN the save security codes switch is toggled THEN the settings save cvv toggle changed event is recorded with the new state`() {
        settings.isCreditCardSecurityCodeEnabled = true
        autofillSettingFragment.updateSaveSecurityCodesSwitch()
        val preference = saveSecurityCodesPreference()

        preference.callChangeListener(false)
        preference.callChangeListener(true)

        assertEquals(
            listOf("false", "true"),
            CreditCards.settingsSaveCvvToggleChanged.testGetValue()!!.map { it.extra?.get("enabled") },
        )
    }

    @Test
    fun `WHEN save and fill payment methods is turned off THEN no settings save cvv toggle changed event is recorded`() {
        settings.isCreditCardSecurityCodeEnabled = true
        settings.shouldSaveCreditCardSecurityCode = true
        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        turnSaveAndFillPaymentMethods(enabled = false)

        assertNull(CreditCards.settingsSaveCvvToggleChanged.testGetValue())
    }

    @Test
    fun `The the save security codes switch depends on the save and fill payment methods switch`() {
        assertEquals(
            autofillSettingFragment.getPreferenceKey(R.string.pref_key_credit_cards_save_and_autofill_cards),
            saveSecurityCodesPreference().dependency,
        )
    }

    @Test
    fun `GIVEN save and fill payment methods is off THEN the save security codes switch is NOT checked`() {
        settings.isCreditCardSecurityCodeEnabled = true
        settings.shouldAutofillCreditCardDetails = false
        settings.shouldSaveCreditCardSecurityCode = true

        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        assertFalse(saveSecurityCodesPreference().isChecked)
    }

    @Test
    fun `WHEN save and fill payment methods is turned off THEN save security codes is shown as off and the stored choice is kept`() {
        settings.isCreditCardSecurityCodeEnabled = true
        settings.shouldSaveCreditCardSecurityCode = true
        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        turnSaveAndFillPaymentMethods(enabled = false)

        assertFalse(saveSecurityCodesPreference().isChecked)
        assertTrue(settings.shouldSaveCreditCardSecurityCode)
    }

    @Test
    fun `GIVEN the user saves security codes WHEN save and fill payment methods is turned off and on THEN the saved security preference is persisted`() {
        settings.isCreditCardSecurityCodeEnabled = true
        settings.shouldSaveCreditCardSecurityCode = true
        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        turnSaveAndFillPaymentMethods(enabled = false)
        turnSaveAndFillPaymentMethods(enabled = true)

        assertTrue(saveSecurityCodesPreference().isChecked)
        assertTrue(settings.shouldSaveCreditCardSecurityCode)
    }

    @Test
    fun `GIVEN the user turned off saving security codes WHEN save and fill payment methods is turned off and on THEN save security codes stays off`() {
        settings.isCreditCardSecurityCodeEnabled = true
        settings.shouldSaveCreditCardSecurityCode = false
        autofillSettingFragment.updateSaveSecurityCodesSwitch()

        turnSaveAndFillPaymentMethods(enabled = false)
        turnSaveAndFillPaymentMethods(enabled = true)

        assertFalse(saveSecurityCodesPreference().isChecked)
        assertFalse(settings.shouldSaveCreditCardSecurityCode)
    }

    @Test
    fun `The the save security codes switch does not persist its checked state by itself`() {
        assertFalse(saveSecurityCodesPreference().isPersistent)
    }

    @Test
    fun `GIVEN saving security codes is disabled WHEN save and fill payment methods is toggled THEN the saved security codes choice does not change`() {
        settings.isCreditCardSecurityCodeEnabled = false

        turnSaveAndFillPaymentMethods(enabled = false)
        turnSaveAndFillPaymentMethods(enabled = true)

        assertFalse(
            settings.preferences.contains(
                testContext.getPreferenceKey(R.string.pref_key_credit_cards_save_security_code)
            )
        )
    }

    @Test
    fun `GIVEN the compose autofill settings WHEN managing credit cards THEN authentication is requested before navigating`() {
        settings.enableComposeAutofillSettings = true
        val composeFragment = AutofillSettingFragment()
        val activity = Robolectric.buildActivity(FragmentActivity::class.java).create().get()
        activity.supportFragmentManager
            .beginTransaction()
            .add(composeFragment, "ComposeAutofillSettingFragmentTest")
            .commitNow()
        val titles = mutableListOf<String>()
        composeFragment.automotiveAuthenticator =
            object : AutomotiveSensitiveDataAuthenticator {
                override fun isRequired(context: Context) = true

                override fun authenticate(
                    activity: FragmentActivity,
                    title: String,
                    onAuthenticated: () -> Unit,
                    onBlocked: () -> Unit,
                ) {
                    titles.add(title)
                }
            }

        composeFragment.goToFragment(AutofillScreenDestination.MANAGE_CREDIT_CARDS)

        assertEquals(listOf(testContext.getString(R.string.credit_cards_biometric_prompt_message)), titles)
    }

    private fun saveSecurityCodesPreference() =
        autofillSettingFragment.requirePreference<SwitchPreferenceCompat>(
            R.string.pref_key_credit_cards_save_security_code
        )

    private fun turnSaveAndFillPaymentMethods(enabled: Boolean) {
        val preference =
            autofillSettingFragment.requirePreference<SwitchPreferenceCompat>(
                R.string.pref_key_credit_cards_save_and_autofill_cards
            )
        assertTrue(preference.callChangeListener(enabled))
        preference.isChecked = enabled
    }
}
