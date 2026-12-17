/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.fxa.sync

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.testing.TestListenableWorkerBuilder
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.time.Instant
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.appservices.sync15.AccountEngineChoices
import mozilla.appservices.sync15.DeviceType
import mozilla.appservices.sync15.EngineChoicesModel
import mozilla.appservices.syncmanager.DeviceSettings
import mozilla.appservices.syncmanager.ServiceStatus
import mozilla.appservices.syncmanager.SyncEngineSelection
import mozilla.appservices.syncmanager.SyncResult
import mozilla.components.concept.sync.AccessTokenInfo
import mozilla.components.concept.sync.OAuthScopedKey
import mozilla.components.concept.sync.SyncConfig
import mozilla.components.concept.sync.SyncEngine
import mozilla.components.concept.sync.SyncableStore
import mozilla.components.service.fxa.FxaDeviceSettingsCache
import mozilla.components.service.fxa.TestOAuthAccount
import mozilla.components.service.fxa.manager.FxaAccountManager
import mozilla.components.service.fxa.manager.GlobalAccountManager
import mozilla.components.service.fxa.manager.SCOPE_SYNC
import mozilla.components.service.fxa.manager.SyncEnginesStorage
import mozilla.components.support.test.fakes.android.FakeSharedPreferences
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.support.test.whenever
import org.junit.runner.RunWith

/**
 * Unit tests for [WorkManagerSyncWorker] that powers sync.
 *
 * The tests here are focused on unit behaviour The integration-style tests for the whole "syncing" behaviours are in
 * [WorkManagerSyncDispatcherTest]
 */
@RunWith(AndroidJUnit4::class)
class WorkManagerSyncWorkerTest {

    private val fxaDeviceSettingsCache = FxaDeviceSettingsCache(testContext)
    private val testRustSyncManager = TestRustSyncManager()

    /** Account manager - needed to ensure we get a valid auth info for sync */
    private val accountManager = mock<FxaAccountManager>()
    private val supportedSyncEngines = setOf(SyncEngine.Tabs, SyncEngine.Bookmarks)
    private val syncStateStorage = SharedPrefsSyncStateStorage(sharedPrefs = FakeSharedPreferences())
    private val testDispatcher = StandardTestDispatcher()

    @BeforeTest
    fun setUp() {
        setUpSyncManagerDependencies()
    }

    @AfterTest
    fun tearDown() {
        fxaDeviceSettingsCache.clear()
        SyncEnginesStorage(testContext).clear()
    }

    @Test
    fun `WHEN sync returns a success result, THEN the sync state in the result is persisted`() =
        runTest(testDispatcher) {
            // given sync state was previously null
            syncStateStorage.persistedSyncState = null

            // when we sync successfully
            val successfulSyncResult =
                createSyncResult(
                    status = ServiceStatus.OK,
                    persistedState = "{\"foo\":\"bar\"}",
                )
            val worker = createSyncWorker(expectedResult = successfulSyncResult)
            worker.doWork()

            // then the sync state is persisted
            assertEquals(
                expected = successfulSyncResult.persistedState,
                actual = syncStateStorage.persistedSyncState,
            )
        }

    @Test
    fun `WHEN sync returns an error, THEN the sync state in the result is persisted`() =
        runTest(testDispatcher) {
            // given sync state was previously null
            syncStateStorage.persistedSyncState = null

            // when sync returns an error
            val errorSyncResult =
                createSyncResult(
                    status = ServiceStatus.NETWORK_ERROR,
                    persistedState = "{\"foo\":\"bar\"}",
                )
            val worker = createSyncWorker(expectedResult = errorSyncResult)
            worker.doWork()

            // then the sync state is persisted
            assertEquals(errorSyncResult.persistedState, syncStateStorage.persistedSyncState)
        }

    @Test
    fun `GIVEN persistedSyncState exists, WHEN we do a new sync, THEN the stored persistedSyncState is passed to rust sync manager`() =
        runTest(testDispatcher) {
            // given persisted sync state exists
            val storedPersistedSyncState = "{\"foo\":\"bar\"}"
            syncStateStorage.persistedSyncState = storedPersistedSyncState

            // WHEN we sync and we receive an error result
            val actualSyncResult =
                createSyncResult(
                    status = ServiceStatus.NETWORK_ERROR,
                    persistedState = "{\"bar\":\"foo\"}",
                )
            val worker = createSyncWorker(expectedResult = actualSyncResult)
            worker.doWork()

            // THEN the actual state sent to rust manager is what was persisted in the storage
            assertEquals(
                expected = storedPersistedSyncState,
                actual = testRustSyncManager.requestedSyncParams.persistedState,
            )
        }

    @Test
    fun `GIVEN persistedSyncState does not exist, WHEN the work executes, an empty string is passed to rust sync manager`() =
        runTest(testDispatcher) {
            // given persisted sync state does not exist
            syncStateStorage.persistedSyncState = null

            // WHEN we sync and we receive an error result
            val actualSyncResult =
                createSyncResult(
                    status = ServiceStatus.NETWORK_ERROR,
                    persistedState = "{\"bar\":\"foo\"}",
                )
            val worker = createSyncWorker(expectedResult = actualSyncResult)
            worker.doWork()

            // THEN the actual state sent to rust manager is what was persisted in the storage
            assertEquals(
                expected = "",
                actual = testRustSyncManager.requestedSyncParams.persistedState,
            )
        }

    @Test
    fun `GIVEN successful full sync at a specific time, WHEN worker returns, THEN the timestamp of the last sync is updated`() =
        runTest(testDispatcher) {
            // given successful sync at specific time
            val lastSyncTime = Instant.fromEpochMilliseconds(1000)
            FakeClock.expectedInstantNow = lastSyncTime
            val successfulSyncResult = createSyncResult(status = ServiceStatus.OK)
            val worker =
                createSyncWorker(
                    customEngines = emptyList(),
                    expectedResult = successfulSyncResult,
                )
            worker.doWork()

            // then the last sync timestamp is updated
            assertEquals(lastSyncTime, syncStateStorage.lastSynced)
        }

    @Test
    fun `GIVEN successful sync of custom subset engines, WHEN worker returns, THEN the lastSynced time is not updated`() =
        runTest(testDispatcher) {
            // given successful sync at specific time
            val lastSyncTime = Instant.fromEpochMilliseconds(1000)
            FakeClock.expectedInstantNow = lastSyncTime

            val successfulSyncResult = createSyncResult(status = ServiceStatus.OK)
            val worker =
                createSyncWorker(
                    customEngines = listOf(SyncEngine.Tabs),
                    expectedResult = successfulSyncResult,
                )
            worker.doWork()

            // then the last sync timestamp is not updated
            assertNull(syncStateStorage.lastSynced)
        }

    @Test
    fun `GIVEN non-success sync at a specific time, THEN the last sync time is not updated`() =
        runTest(testDispatcher) {
            // given non-success sync at specific time
            val lastSyncTime = Instant.fromEpochMilliseconds(1000)
            FakeClock.expectedInstantNow = lastSyncTime
            val errorSyncResult = createSyncResult(status = ServiceStatus.NETWORK_ERROR)
            val worker = createSyncWorker(expectedResult = errorSyncResult)
            worker.doWork()

            // then the last sync timestamp is not updated
            assertNull(syncStateStorage.lastSynced, "Last sync time should not be updated")
        }

    @Test
    fun `GIVEN per-device syncing and no choices made, WHEN syncing, THEN every engine is requested and none declared`() =
        runTest(testDispatcher) {
            val worker = createSyncWorker(perDeviceSyncing = true)
            worker.doWork()

            val params = testRustSyncManager.requestedSyncParams
            assertIs<EngineChoicesModel.Device>(params.engineChoicesModel)
            assertEquals(SyncEngineSelection.Some(listOf("tabs", "bookmarks")), params.engines)
            assertNull(params.enabledEngines)
            assertEquals(emptyMap(), SyncEnginesStorage(testContext).getStatus())
        }

    @Test
    fun `GIVEN per-device syncing and a disabled engine, WHEN syncing, THEN only enabled engines are synced and declared`() =
        runTest(testDispatcher) {
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Tabs, true)
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Bookmarks, false)
            val worker = createSyncWorker(perDeviceSyncing = true)
            worker.doWork()

            val params = testRustSyncManager.requestedSyncParams
            assertEquals(SyncEngineSelection.Some(listOf("tabs")), params.engines)
            assertEquals(listOf("tabs"), params.enabledEngines)
        }

    @Test
    fun `GIVEN per-device syncing and every engine disabled, WHEN doing a full sync, THEN the clients engine is still synced`() =
        runTest(testDispatcher) {
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Tabs, false)
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Bookmarks, false)
            val worker = createSyncWorker(perDeviceSyncing = true)
            worker.doWork()

            val params = testRustSyncManager.requestedSyncParams
            assertEquals(SyncEngineSelection.Some(emptyList()), params.engines)
            assertEquals(emptyList<String>(), params.enabledEngines)
        }

    @Test
    fun `GIVEN per-device syncing and an engine without a choice, WHEN syncing, THEN it isn't synced`() =
        runTest(testDispatcher) {
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Tabs, true)
            createSyncWorker(perDeviceSyncing = true).doWork()

            val params = testRustSyncManager.requestedSyncParams
            assertEquals(SyncEngineSelection.Some(listOf("tabs")), params.engines)
            assertEquals(listOf("tabs"), params.enabledEngines)
        }

    @Test
    fun `GIVEN per-device syncing and a chosen engine which isn't supported, WHEN syncing, THEN it isn't synced or declared`() =
        runTest(testDispatcher) {
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Tabs, true)
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Passwords, true)
            createSyncWorker(perDeviceSyncing = true).doWork()

            val params = testRustSyncManager.requestedSyncParams
            assertEquals(SyncEngineSelection.Some(listOf("tabs")), params.engines)
            assertEquals(listOf("tabs"), params.enabledEngines)
        }

    @Test
    fun `GIVEN per-device syncing and an unknown chosen engine, WHEN syncing, THEN it isn't declared`() =
        runTest(testDispatcher) {
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Tabs, true)
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Other("unknown"), true)
            createSyncWorker(perDeviceSyncing = true).doWork()

            val params = testRustSyncManager.requestedSyncParams
            assertEquals(SyncEngineSelection.Some(listOf("tabs")), params.engines)
            assertEquals(listOf("tabs"), params.enabledEngines)
        }

    @Test
    fun `GIVEN per-device syncing and a disabled engine, WHEN syncing only that engine, THEN nothing is synced`() =
        runTest(testDispatcher) {
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Tabs, false)
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Bookmarks, true)
            val worker = createSyncWorker(customEngines = listOf(SyncEngine.Tabs), perDeviceSyncing = true)
            worker.doWork()

            assertFalse(testRustSyncManager.hasSynced())
        }

    @Test
    fun `GIVEN per-device syncing and no choices made, WHEN a sync reports the account's choices, THEN they are adopted`() =
        runTest(testDispatcher) {
            val result =
                createSyncResult(
                    status = ServiceStatus.OK,
                    declined = null,
                    accountEngineChoices =
                        AccountEngineChoices(enabled = listOf("tabs"), declined = listOf("bookmarks")),
                )
            createSyncWorker(perDeviceSyncing = true, expectedResult = result).doWork()

            assertEquals(
                mapOf(SyncEngine.Tabs to true, SyncEngine.Bookmarks to false),
                SyncEnginesStorage(testContext).getStatus(),
            )
            assertNull(testRustSyncManager.requestedSyncParams.enabledEngines)
        }

    @Test
    fun `GIVEN per-device syncing and choices made, WHEN a sync reports the account's choices, THEN they are ignored`() =
        runTest(testDispatcher) {
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Tabs, false)
            SyncEnginesStorage(testContext).setStatus(SyncEngine.Bookmarks, true)
            val result =
                createSyncResult(
                    status = ServiceStatus.OK,
                    declined = null,
                    accountEngineChoices =
                        AccountEngineChoices(enabled = listOf("tabs"), declined = listOf("bookmarks")),
                )
            createSyncWorker(perDeviceSyncing = true, expectedResult = result).doWork()

            assertEquals(
                mapOf(SyncEngine.Tabs to false, SyncEngine.Bookmarks to true),
                SyncEnginesStorage(testContext).getStatus(),
            )
        }

    @Test
    fun `GIVEN per-account syncing, WHEN syncing, THEN the account model is used and declined engines are stored`() =
        runTest(testDispatcher) {
            val result = createSyncResult(status = ServiceStatus.OK, declined = listOf("bookmarks"))
            createSyncWorker(expectedResult = result).doWork()

            assertIs<EngineChoicesModel.Account>(testRustSyncManager.requestedSyncParams.engineChoicesModel)
            assertNull(testRustSyncManager.requestedSyncParams.enabledEngines)
            assertEquals(
                mapOf(SyncEngine.Tabs to true, SyncEngine.Bookmarks to false),
                SyncEnginesStorage(testContext).getStatus(),
            )
        }

    // region Test Helpers

    private fun setUpSyncManagerDependencies() {
        // set up sync engine stores
        supportedSyncEngines.forEach { engine ->
            GlobalSyncableStoreProvider.configureStore(
                storePair =
                    engine to
                        lazy {
                            object : SyncableStore {
                                override fun registerWithSyncManager() {}
                            }
                        }
            )
        }

        // set up authenticated account manager
        whenever(accountManager.connectedAccount()).thenReturn(AuthenticatedAccount)
        whenever(accountManager.supportedSyncEngines()).thenReturn(supportedSyncEngines)
        GlobalAccountManager.setInstance(accountManager)
        GlobalAccountManager.setRustSyncManager(testRustSyncManager)
        GlobalAccountManager.setSyncStateStorageProvider { syncStateStorage }
        GlobalAccountManager.syncIoDispatcher = testDispatcher
        GlobalAccountManager.setTestClock(FakeClock)

        // set up FxaDeviceSettingsCache
        fxaDeviceSettingsCache.setToCache(
            DeviceSettings(
                fxaDeviceId = "device",
                name = "Test Device",
                kind = DeviceType.MOBILE,
            )
        )
    }

    private fun createSyncWorker(
        customEngines: List<SyncEngine> = emptyList(),
        expectedResult: SyncResult = createSyncResult(ServiceStatus.NETWORK_ERROR, ""),
        perDeviceSyncing: Boolean = false,
    ): WorkManagerSyncWorker {
        testRustSyncManager.expectedResult = expectedResult
        whenever(accountManager.isPerDeviceSyncing()).thenReturn(perDeviceSyncing)
        return TestListenableWorkerBuilder<WorkManagerSyncWorker>(
                context = testContext,
                inputData =
                    WorkManagerSyncDispatcher.getWorkerData(
                        reason = SyncReason.User,
                        syncConfig = SyncConfig(supportedEngines = supportedSyncEngines, periodicSyncConfig = null),
                        customEngineSubset = customEngines,
                    ),
            )
            .build()
    }

    /** Create a [SyncResult] for testing. */
    private fun createSyncResult(
        status: ServiceStatus,
        persistedState: String = "",
        successful: List<String> = emptyList(),
        declined: List<String>? = emptyList(),
        accountEngineChoices: AccountEngineChoices? = null,
    ): SyncResult {
        return SyncResult(
            status = status,
            successful = successful,
            failures = emptyMap(),
            persistedState = persistedState,
            declined = declined,
            accountEngineChoices = accountEngineChoices,
            nextSyncAllowedAt = null,
            telemetryJson = null,
        )
    }

    companion object {

        private object FakeClock : GlobalAccountManager.Clock {
            var expectedInstantNow: Instant = Instant.fromEpochMilliseconds(1000)

            override fun getTimeCheckPoint(): Long = 0

            override fun now(): Instant = expectedInstantNow
        }

        private val AuthenticatedAccount =
            object : TestOAuthAccount() {
                override suspend fun getAccessToken(singleScope: String): AccessTokenInfo {
                    return AccessTokenInfo(
                        scope = SCOPE_SYNC,
                        token = "token",
                        key =
                            OAuthScopedKey(
                                kty = "kty",
                                scope = SCOPE_SYNC,
                                kid = "kid",
                                k = "k",
                            ),
                        expiresAt = 15L,
                    )
                }

                override suspend fun getTokenServerEndpointURL(): String {
                    return "token server url"
                }
            }
    }

    // endregion
}
