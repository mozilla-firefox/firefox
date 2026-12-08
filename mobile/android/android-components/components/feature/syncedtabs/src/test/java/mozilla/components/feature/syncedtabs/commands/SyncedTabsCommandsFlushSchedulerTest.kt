/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.syncedtabs.commands

import android.annotation.SuppressLint
import androidx.concurrent.futures.await
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.BackoffPolicy
import androidx.work.Configuration
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkRequest
import androidx.work.testing.WorkManagerTestInitHelper
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.test.runTest
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyncedTabsCommandsFlushSchedulerTest {

    private lateinit var workManager: WorkManager

    @Before
    fun setUp() {
        GlobalSyncedTabsCommandsProvider.initialize(lazy { mock() })

        WorkManagerTestInitHelper.initializeTestWorkManager(
            testContext,
            Configuration.Builder().build(),
        )
        workManager = WorkManager.getInstance(testContext)
    }

    @After
    fun tearDown() {
        workManager.cancelAllWork()
        WorkManagerTestInitHelper.closeWorkDatabase()
    }

    @Test
    fun `GIVEN a scheduler WHEN a flush is requested THEN work should be enqueued`() = runTest {
        val scheduler = SyncedTabsCommandsFlushScheduler(testContext)

        scheduler.requestFlush()

        val workInfos = workManager.getWorkInfosForUniqueWork(SyncedTabsCommandsFlushWorker.WORK_TAG).await()
        assertEquals(1, workInfos.size)
        assertEquals(WorkInfo.State.ENQUEUED, workInfos.first().state)
    }

    @Test
    fun `GIVEN a scheduler WHEN a flush is cancelled THEN work should be cancelled`() = runTest {
        val scheduler = SyncedTabsCommandsFlushScheduler(testContext)
        scheduler.requestFlush()

        scheduler.cancelFlush()

        val workInfos = workManager.getWorkInfosForUniqueWork(SyncedTabsCommandsFlushWorker.WORK_TAG).await()
        assertEquals(1, workInfos.size)
        assertEquals(WorkInfo.State.CANCELLED, workInfos.first().state)
    }

    @Test
    fun `GIVEN a scheduler without a flush delay WHEN a flush work request is created THEN the request should be configured`() =
        runTest {
            val scheduler = SyncedTabsCommandsFlushScheduler(testContext)
            val workRequest = scheduler.createFlushWorkRequest()
            val workInfo = enqueue(workRequest)

            assertNull(workInfo.periodicityInfo)
            assertTrue(workRequest.tags.contains(SyncedTabsCommandsFlushWorker.WORK_TAG))
            assertEquals(NetworkType.CONNECTED, workInfo.constraints.requiredNetworkType)
            // No public API exposes a WorkRequest's backoff policy or backoff delay.
            @SuppressLint("RestrictedApi") val backoffPolicy = workRequest.workSpec.backoffPolicy
            @SuppressLint("RestrictedApi") val backoffDelay = workRequest.workSpec.backoffDelayDuration
            assertEquals(BackoffPolicy.EXPONENTIAL, backoffPolicy)
            assertEquals(0, workInfo.initialDelayMillis)
            assertEquals(WorkRequest.MIN_BACKOFF_MILLIS, backoffDelay)
        }

    @Test
    fun `GIVEN a scheduler with a flush delay WHEN a flush work request is created THEN the request should be configured`() =
        runTest {
            val scheduler =
                SyncedTabsCommandsFlushScheduler(
                    testContext,
                    flushDelay = 5.minutes,
                )
            val workRequest = scheduler.createFlushWorkRequest()
            val workInfo = enqueue(workRequest)

            assertEquals(5.minutes.inWholeMilliseconds, workInfo.initialDelayMillis)
        }

    @Test
    fun `GIVEN a scheduler with a retry delay WHEN a flush work request is created THEN the request should be configured`() =
        runTest {
            val scheduler =
                SyncedTabsCommandsFlushScheduler(
                    testContext,
                    retryDelay = 45.seconds,
                )
            val workRequest = scheduler.createFlushWorkRequest()

            // No public API exposes a WorkRequest's backoff delay.
            @SuppressLint("RestrictedApi") val backoffDelay = workRequest.workSpec.backoffDelayDuration
            assertEquals(45.seconds.inWholeMilliseconds, backoffDelay)
        }

    private suspend fun enqueue(workRequest: OneTimeWorkRequest): WorkInfo {
        workManager.enqueue(workRequest).result.await()
        return workManager.getWorkInfoById(workRequest.id).await()!!
    }
}
