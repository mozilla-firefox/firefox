/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.pocket.update

import android.annotation.SuppressLint
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.BackoffPolicy
import androidx.work.Configuration
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.WorkManagerTestInitHelper
import java.util.concurrent.TimeUnit
import mozilla.components.lib.fetch.httpurlconnection.HttpUrlConnectionClient
import mozilla.components.service.pocket.PocketStoriesConfig
import mozilla.components.service.pocket.update.DeleteUserWorker.Companion.DELETE_USER_WORK_TAG
import mozilla.components.service.pocket.update.SponsoredContentsRefreshWorker.Companion.REFRESH_WORK_TAG
import mozilla.components.support.base.worker.Frequency
import mozilla.components.support.test.any
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.never
import org.mockito.Mockito.spy
import org.mockito.Mockito.verify

@RunWith(AndroidJUnit4::class)
class SponsoredContentsRefreshSchedulerTest {

    @After
    fun tearDown() {
        WorkManagerTestInitHelper.closeWorkDatabase()
    }

    @Test
    fun `WHEN periodic refresh work is started THEN work is queued`() {
        val client: HttpUrlConnectionClient = mock()
        val scheduler =
            spy(
                SponsoredContentsRefreshScheduler(
                    config =
                        PocketStoriesConfig(
                            client = client,
                            sponsoredStoriesRefreshFrequency = Frequency(1, TimeUnit.HOURS),
                        )
                )
            )
        val workManager = mock<WorkManager>()
        val worker = mock<PeriodicWorkRequest>()
        doReturn(workManager).`when`(scheduler).getWorkManager(any())
        doReturn(worker).`when`(scheduler).createPeriodicRefreshWorkRequest(any())

        scheduler.startPeriodicRefreshes(testContext)

        verify(workManager)
            .enqueueUniquePeriodicWork(
                REFRESH_WORK_TAG,
                ExistingPeriodicWorkPolicy.KEEP,
                worker,
            )
    }

    @Test
    fun `WHEN periodic refresh work is stopped THEN cancel all work`() {
        val scheduler = spy(SponsoredContentsRefreshScheduler(mock()))
        val workManager = mock<WorkManager>()
        doReturn(workManager).`when`(scheduler).getWorkManager(any())

        scheduler.stopPeriodicRefreshes(testContext)

        verify(workManager).cancelAllWorkByTag(REFRESH_WORK_TAG)
        verify(workManager, never()).cancelAllWork()
    }

    @Test
    fun `WHEN periodic refresh work request is created THEN ensure the work request has the correct constraints configured`() {
        val scheduler = spy(SponsoredContentsRefreshScheduler(mock()))

        val result = scheduler.createPeriodicRefreshWorkRequest(frequency = Frequency(1, TimeUnit.HOURS))
        val workInfo = enqueue(result)

        verify(scheduler).getWorkerConstraints()
        assertTrue(workInfo.periodicityInfo?.repeatIntervalMillis == TimeUnit.HOURS.toMillis(1))
        assertFalse(workInfo.constraints.requiresBatteryNotLow())
        assertFalse(workInfo.constraints.requiresCharging())
        assertTrue(workInfo.constraints.contentUriTriggers.isEmpty())
        assertFalse(workInfo.constraints.requiresStorageNotLow())
        assertFalse(workInfo.constraints.requiresDeviceIdle())
        assertTrue(workInfo.constraints.requiredNetworkType == NetworkType.CONNECTED)
        assertTrue(workInfo.tags.contains(REFRESH_WORK_TAG))
    }

    @Test
    fun `WHEN delete user work is scheduled THEN work is queued`() {
        val client: HttpUrlConnectionClient = mock()
        val scheduler =
            spy(
                SponsoredContentsRefreshScheduler(
                    config =
                        PocketStoriesConfig(
                            client = client,
                            sponsoredStoriesRefreshFrequency = Frequency(1, TimeUnit.HOURS),
                        )
                )
            )
        val workManager = mock<WorkManager>()
        val worker = mock<OneTimeWorkRequest>()
        doReturn(workManager).`when`(scheduler).getWorkManager(any())
        doReturn(worker).`when`(scheduler).createOneTimeDeleteUserWorkerRequest()

        scheduler.scheduleUserDeletion(testContext)

        verify(workManager)
            .enqueueUniqueWork(
                DELETE_USER_WORK_TAG,
                ExistingWorkPolicy.KEEP,
                worker,
            )
    }

    @Test
    fun `WHEN delete user work is cancelled THEN any existing work request should be cancelled`() {
        val scheduler = spy(SponsoredContentsRefreshScheduler(mock()))
        val workManager = mock<WorkManager>()
        doReturn(workManager).`when`(scheduler).getWorkManager(any())

        scheduler.stopUserDeletion(testContext)

        verify(workManager).cancelAllWorkByTag(DELETE_USER_WORK_TAG)
        verify(workManager, never()).cancelAllWork()
    }

    @Test
    fun `WHEN delete user work request is created THEN ensure the work request has the correct constraints configured`() {
        val scheduler = spy(SponsoredContentsRefreshScheduler(mock()))

        val result = scheduler.createOneTimeDeleteUserWorkerRequest()
        val workInfo = enqueue(result)

        verify(scheduler).getWorkerConstraints()

        assertNull(workInfo.periodicityInfo)
        assertEquals(0, workInfo.initialDelayMillis)
        // No public API exposes a WorkRequest's backoff policy.
        @SuppressLint("RestrictedApi") val backoffPolicy = result.workSpec.backoffPolicy
        assertEquals(BackoffPolicy.EXPONENTIAL, backoffPolicy)
        assertFalse(workInfo.constraints.requiresBatteryNotLow())
        assertFalse(workInfo.constraints.requiresCharging())
        assertTrue(workInfo.constraints.contentUriTriggers.isEmpty())
        assertFalse(workInfo.constraints.requiresStorageNotLow())
        assertFalse(workInfo.constraints.requiresDeviceIdle())
        assertTrue(workInfo.constraints.requiredNetworkType == NetworkType.CONNECTED)
        assertTrue(workInfo.tags.contains(DELETE_USER_WORK_TAG))
    }

    @Test
    fun `WHEN worker constraints is created THEN worker constraints should have connected network`() {
        val scheduler = SponsoredContentsRefreshScheduler(mock())

        val result = scheduler.getWorkerConstraints()

        assertFalse(result.requiresBatteryNotLow())
        assertFalse(result.requiresCharging())
        assertTrue(result.contentUriTriggers.isEmpty())
        assertFalse(result.requiresStorageNotLow())
        assertFalse(result.requiresDeviceIdle())
        assertTrue(result.requiredNetworkType == NetworkType.CONNECTED)
    }

    private fun enqueue(workRequest: PeriodicWorkRequest): WorkInfo {
        val workManager = initWorkManager()
        workManager
            .enqueueUniquePeriodicWork(REFRESH_WORK_TAG, ExistingPeriodicWorkPolicy.KEEP, workRequest)
            .result
            .get()
        return workManager.getWorkInfoById(workRequest.id).get()!!
    }

    private fun enqueue(workRequest: OneTimeWorkRequest): WorkInfo {
        val workManager = initWorkManager()
        workManager.enqueue(workRequest).result.get()
        return workManager.getWorkInfoById(workRequest.id).get()!!
    }

    private fun initWorkManager(): WorkManager {
        WorkManagerTestInitHelper.initializeTestWorkManager(testContext, Configuration.Builder().build())
        return WorkManager.getInstance(testContext)
    }
}
