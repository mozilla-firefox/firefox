/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.pocket.update

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.Configuration
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.WorkManagerTestInitHelper
import java.util.concurrent.TimeUnit
import mozilla.components.lib.fetch.httpurlconnection.HttpUrlConnectionClient
import mozilla.components.service.pocket.PocketStoriesConfig
import mozilla.components.service.pocket.update.ContentRecommendationsRefreshWorker.Companion.REFRESH_WORK_TAG
import mozilla.components.support.base.worker.Frequency
import mozilla.components.support.test.any
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.spy
import org.mockito.Mockito.verify

@RunWith(AndroidJUnit4::class)
class ContentRecommendationsRefreshSchedulerTest {

    @After
    fun tearDown() {
        WorkManagerTestInitHelper.closeWorkDatabase()
    }

    @Test
    fun `WHEN periodic work is started THEN work is queued`() {
        val client: HttpUrlConnectionClient = mock()
        val scheduler =
            spy(
                ContentRecommendationsRefreshScheduler(
                    config =
                        PocketStoriesConfig(
                            client = client,
                            contentRecommendationsRefreshFrequency = Frequency(1, TimeUnit.HOURS),
                        )
                )
            )
        val workManager = mock<WorkManager>()
        val worker = mock<PeriodicWorkRequest>()
        doReturn(workManager).`when`(scheduler).getWorkManager(any())
        doReturn(worker).`when`(scheduler).createPeriodicWorkRequest(any())

        scheduler.startPeriodicWork(testContext)

        verify(workManager)
            .enqueueUniquePeriodicWork(
                REFRESH_WORK_TAG,
                ExistingPeriodicWorkPolicy.KEEP,
                worker,
            )
    }

    @Test
    fun `WHEN periodic work is stopped THEN cancel all work`() {
        val scheduler = spy(ContentRecommendationsRefreshScheduler(mock()))
        val workManager = mock<WorkManager>()
        doReturn(workManager).`when`(scheduler).getWorkManager(any())

        scheduler.stopPeriodicWork(testContext)

        verify(workManager).cancelAllWorkByTag(REFRESH_WORK_TAG)
        verify(workManager, Mockito.never()).cancelAllWork()
    }

    @Test
    fun `WHEN periodic work request is created THEN ensure the work request has the correct constraints configured`() {
        val scheduler = spy(ContentRecommendationsRefreshScheduler(mock()))

        val result = scheduler.createPeriodicWorkRequest(Frequency(1, TimeUnit.HOURS))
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
    fun `WHEN worker constraints is created THEN worker constraints should have connected network`() {
        val scheduler = ContentRecommendationsRefreshScheduler(mock())

        val result = scheduler.getWorkerConstraints()

        assertFalse(result.requiresBatteryNotLow())
        assertFalse(result.requiresCharging())
        assertTrue(result.contentUriTriggers.isEmpty())
        assertFalse(result.requiresStorageNotLow())
        assertFalse(result.requiresDeviceIdle())
        assertTrue(result.requiredNetworkType == NetworkType.CONNECTED)
    }

    private fun enqueue(workRequest: PeriodicWorkRequest): WorkInfo {
        WorkManagerTestInitHelper.initializeTestWorkManager(testContext, Configuration.Builder().build())
        val workManager = WorkManager.getInstance(testContext)
        workManager
            .enqueueUniquePeriodicWork(REFRESH_WORK_TAG, ExistingPeriodicWorkPolicy.KEEP, workRequest)
            .result
            .get()
        return workManager.getWorkInfoById(workRequest.id).get()!!
    }
}
