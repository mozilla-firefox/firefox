/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.logins

import android.content.Context
import androidx.lifecycle.LifecycleOwner
import androidx.navigation.NavController
import androidx.preference.Preference
import io.mockk.Awaits
import io.mockk.CapturingSlot
import io.mockk.MockKAnnotations
import io.mockk.Runs
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.impl.annotations.MockK
import io.mockk.impl.annotations.RelaxedMockK
import io.mockk.just
import io.mockk.mockk
import io.mockk.mockkConstructor
import io.mockk.slot
import io.mockk.unmockkConstructor
import io.mockk.verify
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import mozilla.components.concept.sync.AccountObserver
import mozilla.components.concept.sync.SyncEngine
import mozilla.components.service.fxa.manager.FxaAccountManager
import mozilla.components.service.fxa.manager.SyncEnginesStorage
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.mozilla.fenix.R
import org.mozilla.fenix.components.accounts.FenixFxAEntryPoint
import org.mozilla.fenix.settings.SyncPreference
import org.mozilla.fenix.settings.SyncPreferenceView
import org.mozilla.fenix.settings.logins.fragment.SavedLoginsAuthFragmentDirections

@OptIn(ExperimentalCoroutinesApi::class)
class SyncPreferenceViewTest {

    private val testScope = TestScope(UnconfinedTestDispatcher())

    @MockK private lateinit var syncPreference: SyncPreference

    @MockK private lateinit var lifecycleOwner: LifecycleOwner

    @MockK private lateinit var accountManager: FxaAccountManager

    @RelaxedMockK private lateinit var navController: NavController
    private lateinit var accountObserver: CapturingSlot<AccountObserver>
    private lateinit var preferenceChangeListener: CapturingSlot<Preference.OnPreferenceChangeListener>
    private lateinit var widgetVisibilitySlot: CapturingSlot<Boolean>

    @Before
    fun setup() {
        MockKAnnotations.init(this)
        mockkConstructor(SyncEnginesStorage::class)

        accountObserver = slot()
        preferenceChangeListener = slot()
        widgetVisibilitySlot = slot()

        val context =
            mockk<Context> {
                every { getString(R.string.pref_key_credit_cards_sync_cards_across_devices) } returns
                    "pref_key_credit_cards_sync_cards_across_devices"
                every { getString(R.string.preferences_credit_cards_sync_cards_across_devices) } returns
                    "Sync cards across devices"
                every { getString(R.string.preferences_credit_cards_sync_cards) } returns "Sync cards"

                every { getString(R.string.pref_key_sync_logins) } returns "pref_key_sync_logins"
                every { getString(R.string.preferences_passwords_sync_logins_2) } returns "Sync passwords"
                every { getString(R.string.preferences_passwords_sync_logins_across_devices_2) } returns
                    "Sync passwords across devices"
            }

        syncPreference = mockk {
            every { isSwitchWidgetVisible = any() } just Runs
            every { key } returns "pref_key_sync_logins"
            every { isChecked = any() } just Runs
            every { title = any() } just Runs
        }

        every { syncPreference.title = any() } just Runs
        every { syncPreference.onPreferenceChangeListener = capture(preferenceChangeListener) } just Runs
        every { syncPreference.context } returns context
        every { accountManager.register(capture(accountObserver), owner = lifecycleOwner) } just Runs
        every { anyConstructed<SyncEnginesStorage>().getStatus() } returns emptyMap()
        every { accountManager.isPerDeviceSyncing() } returns false
    }

    @After
    fun teardown() {
        unmockkConstructor(SyncEnginesStorage::class)
    }

    @Test
    fun `needs reauth ui on init`() {
        every { accountManager.authenticatedAccount() } returns mockk()
        every { accountManager.accountNeedsReauth() } returns true

        createView()

        verify { syncPreference.isSwitchWidgetVisible = false }
        verify { syncPreference.title = NOT_LOGGED_IN_TITLE }
        assertFalse(preferenceChangeListener.captured.onPreferenceChange(syncPreference, true))
        assertFalse(preferenceChangeListener.captured.onPreferenceChange(syncPreference, false))

        verify {
            navController.navigate(
                SavedLoginsAuthFragmentDirections.actionGlobalAccountProblemFragment(
                    entrypoint = FenixFxAEntryPoint.SavedLogins
                )
            )
        }
    }

    @Test
    fun `needs reauth ui on init even if null account`() {
        every { accountManager.authenticatedAccount() } returns null
        every { accountManager.accountNeedsReauth() } returns true

        createView()

        verify { syncPreference.isSwitchWidgetVisible = false }
        verify { syncPreference.title = NOT_LOGGED_IN_TITLE }
        assertFalse(preferenceChangeListener.captured.onPreferenceChange(syncPreference, true))
        assertFalse(preferenceChangeListener.captured.onPreferenceChange(syncPreference, false))

        verify {
            navController.navigate(
                SavedLoginsAuthFragmentDirections.actionGlobalAccountProblemFragment(
                    entrypoint = FenixFxAEntryPoint.SavedLogins
                )
            )
        }
    }

    @Test
    fun `needs login if account does not exist`() {
        every { accountManager.authenticatedAccount() } returns null
        every { accountManager.accountNeedsReauth() } returns false

        createView()

        verify { syncPreference.isSwitchWidgetVisible = false }
        verify { syncPreference.title = NOT_LOGGED_IN_TITLE }
        assertFalse(preferenceChangeListener.captured.onPreferenceChange(syncPreference, true))
        assertFalse(preferenceChangeListener.captured.onPreferenceChange(syncPreference, false))

        verify {
            navController.navigate(
                SavedLoginsAuthFragmentDirections.actionSavedLoginsAuthFragmentToTurnOnSyncFragment(
                    entrypoint = FenixFxAEntryPoint.SavedLogins
                )
            )
        }
    }

    @Test
    fun `GIVEN LoginScreen and syncLogins true WHEN updateSyncPreferenceStatus THEN setEngineEnabled false`() {
        every { accountManager.authenticatedAccount() } returns mockk()
        every { accountManager.accountNeedsReauth() } returns false
        every { anyConstructed<SyncEnginesStorage>().getStatus() } returns mapOf(SyncEngine.Passwords to true)
        coEvery { accountManager.setEngineEnabled(any(), any()) } just Awaits
        every { syncPreference.setSwitchCheckedState(any()) } just Runs

        createView()

        verify { syncPreference.isSwitchWidgetVisible = true }
        verify { syncPreference.isChecked = true }
        verify { syncPreference.title = LOGGED_IN_TITLE }
        assertTrue(preferenceChangeListener.captured.onPreferenceChange(syncPreference, false))
        coVerify { accountManager.setEngineEnabled(SyncEngine.Passwords, false) }
    }

    @Test
    fun `GIVEN LoginScreen and syncLogins false WHEN updateSyncPreferenceStatus THEN setEngineEnabled true`() {
        every { accountManager.authenticatedAccount() } returns mockk()
        every { accountManager.accountNeedsReauth() } returns false
        every { anyConstructed<SyncEnginesStorage>().getStatus() } returns mapOf(SyncEngine.Passwords to false)
        coEvery { accountManager.setEngineEnabled(any(), any()) } just Awaits
        every { syncPreference.setSwitchCheckedState(any()) } just Runs

        createView()

        verify { syncPreference.isSwitchWidgetVisible = true }
        verify { syncPreference.isChecked = false }
        verify { syncPreference.title = LOGGED_IN_TITLE }
        assertTrue(preferenceChangeListener.captured.onPreferenceChange(syncPreference, true))
        coVerify { accountManager.setEngineEnabled(SyncEngine.Passwords, true) }
    }

    @Test
    fun `GIVEN per-device syncing and no choice made WHEN updateSyncPreferenceStatus THEN the engine shows as enabled`() {
        every { accountManager.authenticatedAccount() } returns mockk()
        every { accountManager.accountNeedsReauth() } returns false
        every { accountManager.isPerDeviceSyncing() } returns true
        every { anyConstructed<SyncEnginesStorage>().isEnabled(SyncEngine.Passwords) } returns true
        every { syncPreference.setSwitchCheckedState(any()) } just Runs

        createView()

        verify { syncPreference.isChecked = true }
    }

    private fun createView() =
        SyncPreferenceView(
            syncPreference = syncPreference,
            lifecycleOwner = lifecycleOwner,
            coroutineScope = testScope,
            accountManager = accountManager,
            syncEngine = SyncEngine.Passwords,
            loggedOffTitle = NOT_LOGGED_IN_TITLE,
            loggedInTitle = LOGGED_IN_TITLE,
            onSyncSignInClicked = {
                val directions =
                    SavedLoginsAuthFragmentDirections.actionSavedLoginsAuthFragmentToTurnOnSyncFragment(
                        entrypoint = FenixFxAEntryPoint.SavedLogins
                    )
                navController.navigate(directions)
            },
            onReconnectClicked = {
                val directions =
                    SavedLoginsAuthFragmentDirections.actionGlobalAccountProblemFragment(
                        entrypoint = FenixFxAEntryPoint.SavedLogins
                    )
                navController.navigate(directions)
            },
        )

    companion object {
        const val NOT_LOGGED_IN_TITLE: String = "Sync passwords across devices"
        const val LOGGED_IN_TITLE: String = "Sync passwords"
    }
}
