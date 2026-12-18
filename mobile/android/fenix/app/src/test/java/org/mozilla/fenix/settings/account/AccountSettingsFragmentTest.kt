/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.account

import android.annotation.SuppressLint
import android.os.Bundle
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.navigation.Navigation
import androidx.preference.EditTextPreference
import androidx.preference.Preference
import androidx.preference.PreferenceCategory
import androidx.preference.SwitchPreferenceCompat
import io.mockk.Runs
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.spyk
import io.mockk.verify
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import mozilla.components.concept.sync.AccountObserver
import mozilla.components.concept.sync.OAuthAccount
import mozilla.components.service.fxa.manager.SCOPE_SYNC
import mozilla.components.service.fxa.store.SyncState
import mozilla.components.service.fxa.sync.ConnectResult
import mozilla.components.service.fxa.sync.SyncConnectionState
import mozilla.components.service.fxa.sync.SyncStatusObserver
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.SyncSettingsNotice
import org.mozilla.fenix.R
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.helpers.FenixGleanTestRule
import org.mozilla.fenix.utils.Settings
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.util.ReflectionHelpers

@OptIn(ExperimentalCoroutinesApi::class)
@SuppressLint("NoDispatchersSetMainInTests") // Lifecycle scopes use Dispatchers.Main.
@RunWith(RobolectricTestRunner::class)
class AccountSettingsFragmentTest {

    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private val dispatcher = StandardTestDispatcher()
    private lateinit var fragment: AccountSettingsFragment
    private lateinit var lifecycle: LifecycleRegistry
    private lateinit var preferences: Map<String, Preference>
    private lateinit var settings: Settings

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
        val owner = mockk<LifecycleOwner>()
        lifecycle = LifecycleRegistry.createUnsafe(owner)
        every { owner.lifecycle } returns lifecycle
        lifecycle.currentState = Lifecycle.State.RESUMED
        every { testContext.components.settings.accountSettingsNewUi } returns true
        every { testContext.components.backgroundServices.accountManager.accountNeedsReauth() } returns true

        settings = testContext.components.settings

        preferences = buildMap {
            put(testContext.getString(R.string.pref_key_sync_now), Preference(testContext))
            put(testContext.getString(R.string.pref_key_sync_enable_sync), SwitchPreferenceCompat(testContext))
            put(testContext.getString(R.string.preferences_sync_category), PreferenceCategory(testContext))
            put(testContext.getString(R.string.pref_key_sync_device_name), EditTextPreference(testContext))
            put(
                testContext.getString(R.string.pref_key_account_error_card_auth),
                AccountErrorPreference(testContext).apply { isVisible = false },
            )
            AccountSettingsFragment.SyncEngineUiData.entries.forEach {
                put(testContext.getString(it.prefId), SwitchPreferenceCompat(testContext))
            }
            put(
                testContext.getString(R.string.pref_key_per_device_sync_notice),
                PerDeviceSyncNoticePreference(testContext),
            )
        }
        fragment = spyk()
        every { fragment.context } returns testContext
        every { fragment.viewLifecycleOwner } returns owner
        every { fragment.preferenceScreen } returns mockk(relaxed = true)
        every { fragment.findPreference<Preference>(any()) } answers { preferences[firstArg<String>()] }
        ReflectionHelpers.setField(fragment, "accountManager", testContext.components.backgroundServices.accountManager)
        ReflectionHelpers.setField(
            fragment,
            "accountSettingsStore",
            AccountSettingsFragmentStore(AccountSettingsFragmentState()),
        )
    }

    @After
    fun tearDown() {
        lifecycle.currentState = Lifecycle.State.DESTROYED
        Dispatchers.resetMain()
        // Run pending Compose dispatches before Robolectric resets the Looper; a dropped one leaves
        // AndroidUiDispatcher stuck for later tests in the same JVM.
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1))
    }

    @Test
    fun `the device sync switch reflects the connection when preferences are created`() {
        val components = testContext.components
        every { components.settings.syncDecouplingEnabled } returns true
        every { components.backgroundServices.accountManager.accountNeedsReauth() } returns false
        val account = mockk<OAuthAccount>()
        every { account.hasScope(SCOPE_SYNC) } returns true
        every { components.backgroundServices.accountManager.authenticatedAccount() } returns account
        every { components.backgroundServices.accountManager.syncConnectionState } returns
            MutableStateFlow(SyncConnectionState.Connected)
        every { components.backgroundServices.syncStore.state } returns SyncState()

        val settingsFragment = AccountSettingsFragment()
        val controller = Robolectric.buildActivity(FragmentActivity::class.java)
        controller.get().setTheme(R.style.NormalTheme)
        val activity = controller.create().get()
        activity.supportFragmentManager.beginTransaction().add(settingsFragment, null).commitNow()

        val syncKey = activity.getString(R.string.pref_key_sync_enable_sync)
        val sync = settingsFragment.findPreference<SwitchPreferenceCompat>(syncKey)
        assertTrue(requireNotNull(sync).isChecked)
    }

    @Test
    fun `the device sync switch is off when the account lacks the sync scope`() {
        val components = testContext.components
        every { components.settings.syncDecouplingEnabled } returns true
        every { components.backgroundServices.accountManager.accountNeedsReauth() } returns false
        val account = mockk<OAuthAccount>()
        every { account.hasScope(SCOPE_SYNC) } returns false
        every { components.backgroundServices.accountManager.authenticatedAccount() } returns account
        every { components.backgroundServices.accountManager.syncConnectionState } returns
            MutableStateFlow(SyncConnectionState.Connected)
        every { components.backgroundServices.syncStore.state } returns SyncState()

        val settingsFragment = AccountSettingsFragment()
        val controller = Robolectric.buildActivity(FragmentActivity::class.java)
        controller.get().setTheme(R.style.NormalTheme)
        val activity = controller.create().get()
        activity.supportFragmentManager.beginTransaction().add(settingsFragment, null).commitNow()

        val syncKey = activity.getString(R.string.pref_key_sync_enable_sync)
        val sync = requireNotNull(settingsFragment.findPreference<SwitchPreferenceCompat>(syncKey))
        assertFalse(sync.isChecked)
        assertTrue(sync.isEnabled)
    }

    @Test
    fun `turning on device sync connects without showing a dialog`() =
        runTest(dispatcher) {
            val components = testContext.components
            val accountManager = components.backgroundServices.accountManager
            every { components.settings.syncDecouplingEnabled } returns true
            every { accountManager.accountNeedsReauth() } returns false
            every { accountManager.syncConnectionState } returns MutableStateFlow(SyncConnectionState.Disconnected)
            every { components.backgroundServices.syncStore.state } returns SyncState()
            every { components.appStore.state } returns AppState()
            val result = CompletableDeferred<ConnectResult>()
            coEvery { accountManager.connectSync() } coAnswers { result.await() }

            val controller = Robolectric.buildActivity(AppCompatActivity::class.java)
            controller.get().setTheme(R.style.NormalTheme)
            val activity = controller.create().get()
            val container = FrameLayout(activity).apply { id = View.generateViewId() }
            activity.setContentView(container)
            Navigation.setViewNavController(container, mockk(relaxed = true))
            val settingsFragment = AccountSettingsFragment().apply { arguments = Bundle() }
            activity.supportFragmentManager.beginTransaction().add(container.id, settingsFragment).commitNow()
            controller.start().resume()

            val sync =
                requireNotNull(
                    settingsFragment.findPreference<SwitchPreferenceCompat>(
                        activity.getString(R.string.pref_key_sync_enable_sync)
                    )
                )
            assertFalse(sync.callChangeListener(true))
            runCurrent()

            coVerify(exactly = 1) { accountManager.connectSync() }
            assertFalse(settingsFragment.showTurnOffSyncDialog)
            controller.pause().stop().destroy()
        }

    @Test
    fun `turning off device sync disconnects only after confirmation`() =
        runTest(dispatcher) {
            val components = testContext.components
            val accountManager = components.backgroundServices.accountManager
            every { components.settings.syncDecouplingEnabled } returns true
            every { accountManager.accountNeedsReauth() } returns false
            val account = mockk<OAuthAccount>()
            every { account.hasScope(SCOPE_SYNC) } returns true
            every { account.deviceConstellation() } returns mockk(relaxed = true)
            every { accountManager.authenticatedAccount() } returns account
            every { accountManager.syncConnectionState } returns MutableStateFlow(SyncConnectionState.Connected)
            every { components.backgroundServices.syncStore.state } returns SyncState()
            every { components.appStore.state } returns AppState()

            val controller = Robolectric.buildActivity(AppCompatActivity::class.java)
            controller.get().setTheme(R.style.NormalTheme)
            val activity = controller.create().get()
            val container = FrameLayout(activity).apply { id = View.generateViewId() }
            activity.setContentView(container)
            Navigation.setViewNavController(container, mockk(relaxed = true))
            val settingsFragment = AccountSettingsFragment().apply { arguments = Bundle() }
            activity.supportFragmentManager.beginTransaction().add(container.id, settingsFragment).commitNow()
            controller.start().resume()

            val sync =
                requireNotNull(
                    settingsFragment.findPreference<SwitchPreferenceCompat>(
                        activity.getString(R.string.pref_key_sync_enable_sync)
                    )
                )
            assertTrue(sync.isChecked)
            assertFalse(sync.callChangeListener(false))
            runCurrent()

            assertTrue(settingsFragment.showTurnOffSyncDialog)
            assertTrue(sync.isChecked)
            coVerify(exactly = 0) { accountManager.disconnectSync() }

            settingsFragment.onTurnOffSyncDismissed()
            runCurrent()
            assertFalse(settingsFragment.showTurnOffSyncDialog)
            assertTrue(sync.isChecked)
            coVerify(exactly = 0) { accountManager.disconnectSync() }

            assertFalse(sync.callChangeListener(false))
            assertTrue(settingsFragment.showTurnOffSyncDialog)
            coEvery { accountManager.disconnectSync() } returns Unit
            settingsFragment.onTurnOffSyncConfirmed()
            runCurrent()
            assertFalse(settingsFragment.showTurnOffSyncDialog)
            coVerify(exactly = 1) { accountManager.disconnectSync() }
            controller.pause().stop().destroy()
        }

    @Test
    fun `repeated taps do not restart sync connection or authentication`() =
        runTest(dispatcher) {
            val components = testContext.components
            val accountManager = components.backgroundServices.accountManager
            val auth = components.services.accountsAuthFeature
            val result = CompletableDeferred<ConnectResult>()
            every { components.settings.syncDecouplingEnabled } returns true
            every { accountManager.accountNeedsReauth() } returns false
            every { accountManager.syncConnectionState } returns MutableStateFlow(SyncConnectionState.Disconnected)
            every { components.backgroundServices.syncStore.state } returns SyncState()
            every { components.appStore.state } returns AppState()
            coEvery { accountManager.connectSync() } coAnswers { result.await() }

            val controller = Robolectric.buildActivity(AppCompatActivity::class.java)
            controller.get().setTheme(R.style.NormalTheme)
            val activity = controller.create().get()
            val container = FrameLayout(activity).apply { id = View.generateViewId() }
            activity.setContentView(container)
            Navigation.setViewNavController(container, mockk(relaxed = true))
            val settingsFragment = AccountSettingsFragment().apply { arguments = Bundle() }
            activity.supportFragmentManager.beginTransaction().add(container.id, settingsFragment).commitNow()
            controller.start().resume()

            val syncKey = activity.getString(R.string.pref_key_sync_enable_sync)
            val sync = requireNotNull(settingsFragment.findPreference<SwitchPreferenceCompat>(syncKey))
            sync.callChangeListener(true)
            runCurrent()
            sync.callChangeListener(true)
            runCurrent()
            coVerify(exactly = 1) { accountManager.connectSync() }

            result.complete(ConnectResult.Failure.NeedsSyncAuthorization)
            runCurrent()
            sync.callChangeListener(true)
            runCurrent()
            coVerify(exactly = 1) { accountManager.connectSync() }
            verify(exactly = 1) { auth.beginAuthentication(any(), any(), any(), any()) }

            controller.pause().resume()
            sync.callChangeListener(true)
            runCurrent()
            coVerify(exactly = 2) { accountManager.connectSync() }
            controller.pause().stop().destroy()
        }

    @Test
    fun `authentication failure ends syncing without a terminal sync callback`() =
        runTest(dispatcher) {
            val syncObserver = ReflectionHelpers.getField<SyncStatusObserver>(fragment, "syncStatusObserver")
            val accountObserver = ReflectionHelpers.getField<AccountObserver>(fragment, "accountStateObserver")
            val syncNow = preferences.getValue(testContext.getString(R.string.pref_key_sync_now))
            val engines = preferences.getValue(testContext.getString(R.string.preferences_sync_category))
            val deviceName = preferences.getValue(testContext.getString(R.string.pref_key_sync_device_name))

            syncObserver.onStarted()
            runCurrent()
            assertFalse(syncNow.isEnabled)
            assertTrue(engines.shouldDisableDependents())
            assertFalse(deviceName.isEnabled)

            accountObserver.onAuthenticationProblems()
            runCurrent()

            assertEquals(testContext.getString(R.string.preferences_sync_now), syncNow.title)
            assertTrue(syncNow.isEnabled)
            assertFalse(engines.shouldDisableDependents())
            assertTrue(deviceName.isEnabled)
            assertTrue(preferences.getValue(testContext.getString(R.string.pref_key_account_error_card_auth)).isVisible)
            assertFalse(engines.isVisible)
            val deviceSync = preferences.getValue(testContext.getString(R.string.pref_key_sync_enable_sync))
            assertFalse(deviceSync.isEnabled)
            assertFalse((deviceSync as SwitchPreferenceCompat).isChecked)
        }

    @Test
    fun `GIVEN per-device Sync is enabled WHEN preferences are created THEN the sync category has the per-device title`() {
        every { testContext.components.settings.syncPerDeviceEnabled } returns true

        val fragment = createFragmentWithPreferences()
        val category = fragment.syncCategory()

        assertNotNull(category)
        assertEquals(testContext.getString(R.string.preferences_category_sync_2), category.title)
    }

    @Test
    fun `GIVEN per-device Sync is disabled WHEN preferences are created THEN the sync category has the old title`() {
        every { testContext.components.settings.syncPerDeviceEnabled } returns false

        val fragment = createFragmentWithPreferences()
        val category = fragment.syncCategory()

        assertNotNull(category)
        assertEquals(testContext.getString(R.string.preferences_category_sync), category.title)
    }

    @Test
    fun `GIVEN per-device-notice-enabled is true and the notice has not been dismissed WHEN setting up the notice THEN it is visible`() {
        every { settings.syncPerDeviceEnabled } returns true
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        val notice = perDeviceSyncNotice()
        notice.isVisible = false

        fragment.setUpPerDeviceSyncNotice()

        assertTrue(notice.isVisible)
    }

    @Test
    fun `GIVEN per-device-notice-enabled is false and the notice has not been dismissed WHEN setting up the notice THEN it is hidden`() {
        every { settings.syncPerDeviceEnabled } returns true
        every { settings.perDeviceSyncNoticeEnabled } returns false
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        val notice = perDeviceSyncNotice()

        fragment.setUpPerDeviceSyncNotice()

        assertFalse(notice.isVisible)
    }

    @Test
    fun `GIVEN per-device-notice-enabled is true and the notice has been dismissed WHEN setting up the notice THEN it is hidden`() {
        every { settings.syncPerDeviceEnabled } returns true
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns false
        val notice = perDeviceSyncNotice()

        fragment.setUpPerDeviceSyncNotice()

        assertFalse(notice.isVisible)
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN it is dismissed THEN it is hidden and shouldShowPerDeviceSyncNotice is updated`() {
        every { settings.syncPerDeviceEnabled } returns true
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        val notice = perDeviceSyncNotice()
        fragment.setUpPerDeviceSyncNotice()

        notice.onDismiss?.invoke()

        verify { settings.shouldShowPerDeviceSyncNotice = false }
        assertFalse(notice.isVisible)
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN learn more is clicked THEN the notice is not hidden`() {
        every { settings.syncPerDeviceEnabled } returns true
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        every { fragment.openPerDeviceSyncSumoTopic() } just Runs
        val notice = perDeviceSyncNotice()
        fragment.setUpPerDeviceSyncNotice()

        notice.onLearnMoreClick?.invoke()

        verify(exactly = 0) { settings.shouldShowPerDeviceSyncNotice = false }
        assertTrue(notice.isVisible)
    }

    @Test
    fun `GIVEN per-device sync is disabled and the notice flag is true WHEN setting up the notice THEN it is hidden`() {
        every { settings.syncPerDeviceEnabled } returns false
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        val notice = perDeviceSyncNotice()
        notice.isVisible = true

        fragment.setUpPerDeviceSyncNotice()

        assertFalse(notice.isVisible)
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN setting it up THEN shown is not recorded until it is actually displayed`() {
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true

        fragment.setUpPerDeviceSyncNotice()

        assertNull(SyncSettingsNotice.shown.testGetValue())
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN it is displayed THEN shown is recorded`() {
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        val notice = perDeviceSyncNotice()
        fragment.setUpPerDeviceSyncNotice()

        notice.onShown?.invoke()

        assertEquals(1, SyncSettingsNotice.shown.testGetValue()?.size)
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN it is dismissed THEN dismissed is recorded`() {
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        val notice = perDeviceSyncNotice()
        fragment.setUpPerDeviceSyncNotice()

        notice.onDismiss?.invoke()

        assertEquals(1, SyncSettingsNotice.dismissed.testGetValue()?.size)
        assertNull(SyncSettingsNotice.learnMoreClicked.testGetValue())
    }

    @Test
    fun `GIVEN a per-device sync notice WHEN learn more is clicked THEN learnMoreClicked is recorded`() {
        every { settings.perDeviceSyncNoticeEnabled } returns true
        every { settings.shouldShowPerDeviceSyncNotice } returns true
        every { fragment.openPerDeviceSyncSumoTopic() } just Runs
        val notice = perDeviceSyncNotice()
        fragment.setUpPerDeviceSyncNotice()

        notice.onLearnMoreClick?.invoke()

        assertEquals(1, SyncSettingsNotice.learnMoreClicked.testGetValue()?.size)
        assertNull(SyncSettingsNotice.dismissed.testGetValue())
    }

    private fun perDeviceSyncNotice() =
        preferences.getValue(testContext.getString(R.string.pref_key_per_device_sync_notice))
            as PerDeviceSyncNoticePreference

    private fun createFragmentWithPreferences(): AccountSettingsFragment {
        val components = testContext.components
        every { components.settings.syncDecouplingEnabled } returns true
        every { components.backgroundServices.accountManager.accountNeedsReauth() } returns false
        val account = mockk<OAuthAccount>()
        every { account.hasScope(SCOPE_SYNC) } returns true
        every { components.backgroundServices.accountManager.authenticatedAccount() } returns account
        every { components.backgroundServices.accountManager.syncConnectionState } returns
            MutableStateFlow(SyncConnectionState.Connected)
        every { components.backgroundServices.syncStore.state } returns SyncState()

        val settingsFragment = AccountSettingsFragment()
        val controller = Robolectric.buildActivity(FragmentActivity::class.java)
        controller.get().setTheme(R.style.NormalTheme)
        val activity = controller.create().get()
        activity.supportFragmentManager.beginTransaction().add(settingsFragment, null).commitNow()

        return settingsFragment
    }

    private fun AccountSettingsFragment.syncCategory() =
        findPreference<PreferenceCategory>(testContext.getString(R.string.preferences_sync_category))
}
