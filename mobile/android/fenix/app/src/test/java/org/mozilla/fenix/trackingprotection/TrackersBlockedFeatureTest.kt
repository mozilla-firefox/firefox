/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.trackingprotection

import android.os.Looper
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import mozilla.components.browser.state.action.TrackingProtectionAction
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.createTab
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.engine.content.blocking.BlockedTrackerHost
import mozilla.components.concept.engine.content.blocking.Tracker
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.BOUNCETRACKERS
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.CRYPTOMINERS
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.FINGERPRINTERS
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.OTHER_COOKIES_BLOCKED
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.SOCIAL
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.SUSPICIOUS_FINGERPRINTERS
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.TRACKERS
import mozilla.components.concept.engine.content.blocking.TrackingProtectionEvent.Companion.TRACKING_COOKIES
import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.session.TrackingProtectionUseCases
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import mozilla.components.ui.icons.R as iconsR
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.ClearTrackerCategoryHosts
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.UpdateTrackerCategoryHosts
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.UpdateTrackersBlockedLast30Days
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.components.appstate.blockedtrackers.TrackerCategoryHosts
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class TrackersBlockedFeatureTest {
    private val testDispatcher = StandardTestDispatcher()

    private val trackingProtectionUseCases: TrackingProtectionUseCases = mockk()

    private lateinit var browserStore: BrowserStore
    private lateinit var appStore: AppStore
    private lateinit var appActionsCaptorMiddleware: CaptureActionsMiddleware<AppState, AppAction>

    private val fetchEventsOnSuccess = slot<(List<TrackingProtectionEvent>) -> Unit>()
    private val fetchEventsOnError = slot<(Throwable) -> Unit>()
    private val fetchEventsDateFrom = slot<Long>()
    private val fetchEventsDateTo = slot<Long>()
    private val fetchTotalOnSuccess = slot<(Int) -> Unit>()
    private val fetchTotalOnError = slot<(Throwable) -> Unit>()
    private val fetchHostsDateFrom = slot<Long>()
    private val fetchHostsDateTo = slot<Long>()
    private val fetchHostsOnSuccessCalls = mutableListOf<(List<BlockedTrackerHost>) -> Unit>()
    private val fetchHostsOnErrorCalls = mutableListOf<(Throwable) -> Unit>()

    @Before
    fun setup() {
        every {
            trackingProtectionUseCases.fetchTrackingEvents.invoke(
                dateFrom = capture(fetchEventsDateFrom),
                dateTo = capture(fetchEventsDateTo),
                onSuccess = capture(fetchEventsOnSuccess),
                onError = capture(fetchEventsOnError),
            )
        } answers {}

        every {
            trackingProtectionUseCases.fetchTotalTrackersBlocked.invoke(
                onSuccess = capture(fetchTotalOnSuccess),
                onError = capture(fetchTotalOnError),
            )
        } answers {}

        every {
            trackingProtectionUseCases.fetchBlockedTrackerHosts.invoke(
                dateFrom = capture(fetchHostsDateFrom),
                dateTo = capture(fetchHostsDateTo),
                onSuccess = capture(fetchHostsOnSuccessCalls),
                onError = capture(fetchHostsOnErrorCalls),
            )
        } answers {}

        browserStore =
            BrowserStore(
                BrowserState(
                    tabs = listOf(createTab(url = "https://mozilla.org", id = "tab1")),
                    selectedTabId = "tab1",
                )
            )
        appActionsCaptorMiddleware = CaptureActionsMiddleware()
        appStore = AppStore(middlewares = listOf(appActionsCaptorMiddleware))
    }

    @After
    fun teardown() {
        appActionsCaptorMiddleware.reset()
        fetchHostsOnSuccessCalls.clear()
        fetchHostsOnErrorCalls.clear()
    }

    @Test
    fun `GIVEN feature started WHEN there is no tracker blocked event for the current tab THEN fetch trackers blocked information`() =
        runTest(testDispatcher) {
            startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            verify {
                trackingProtectionUseCases.fetchTotalTrackersBlocked(any(), any())
                trackingProtectionUseCases.fetchTrackingEvents.invoke(any(), any(), any(), any())
            }
            val windowMs = fetchEventsDateTo.captured - fetchEventsDateFrom.captured
            assertEquals(TimeUnit.DAYS.toMillis(30), windowMs)
        }

    @Test
    fun `GIVEN feature started WHEN a tracker is blocked THEN fetch the total trackers blocked and trackers blocked in the last 30 days`() =
        runTest(testDispatcher) {
            startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            // Verify the initial sync
            verify(exactly = 1) {
                trackingProtectionUseCases.fetchTotalTrackersBlocked(any(), any())
                trackingProtectionUseCases.fetchTrackingEvents.invoke(any(), any(), any(), any())
            }
            val windowMs = fetchEventsDateTo.captured - fetchEventsDateFrom.captured
            assertEquals(TimeUnit.DAYS.toMillis(30), windowMs)

            // Verify a new sync following trackers blocked events
            blockNewTracker()
            testDispatcher.scheduler.advanceUntilIdle()
            shadowOf(Looper.getMainLooper()).idle()
            verify(exactly = 2) {
                trackingProtectionUseCases.fetchTotalTrackersBlocked(any(), any())
                trackingProtectionUseCases.fetchTrackingEvents.invoke(
                    dateFrom = any(),
                    dateTo = any(),
                    onSuccess = any(),
                    onError = any(),
                )
            }
            assertEquals(TimeUnit.DAYS.toMillis(30), fetchEventsDateTo.captured - fetchEventsDateFrom.captured)
        }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun `GIVEN multiple trackers are blocked in quick succession THEN sync is debounced`() =
        runTest(testDispatcher) {
            startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            verify(exactly = 1) {
                trackingProtectionUseCases.fetchTotalTrackersBlocked(any(), any())
            }

            // Block multiple trackers within the debounce window (500ms intervals)
            blockNewTracker(url = "https://tracker1.test")
            testDispatcher.scheduler.advanceTimeBy(500)
            blockNewTracker(url = "https://tracker2.test")
            testDispatcher.scheduler.advanceTimeBy(500)
            blockNewTracker(url = "https://tracker3.test")

            // At this point, no additional sync should have happened because of debounce(1s)
            shadowOf(Looper.getMainLooper()).idle()
            verify(exactly = 1) {
                trackingProtectionUseCases.fetchTotalTrackersBlocked(any(), any())
            }

            // Advance time past the debounce period (1s)
            testDispatcher.scheduler.advanceTimeBy(1001)
            shadowOf(Looper.getMainLooper()).idle()

            verify(exactly = 2) {
                trackingProtectionUseCases.fetchTotalTrackersBlocked(any(), any())
            }
        }

    @Test
    fun `GIVEN a successful response for fetching blocked tracker events THEN dispatch a category for each tracker category with summed counts`() =
        runTest(testDispatcher) {
            startFeature()

            blockNewTracker()
            fetchEventsOnSuccess.captured.invoke(
                listOf(
                    blockedTrackerEvent(type = TRACKING_COOKIES, count = 3),
                    blockedTrackerEvent(type = SOCIAL, count = 7),
                    blockedTrackerEvent(type = FINGERPRINTERS, count = 4),
                    blockedTrackerEvent(type = TRACKERS, count = 11),
                )
            )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackersBlockedLast30Days::class) { action ->
                assertEquals(
                    listOf(
                        R.plurals.trackers_blocked_panel_num_trackers_2 to 11,
                        R.plurals.trackers_blocked_panel_num_social_media_trackers to 7,
                        R.plurals.trackers_blocked_panel_num_fingerprinters to 4,
                        R.plurals.trackers_blocked_panel_num_cross_site_cookies to 3,
                    ),
                    action.blockedTrackerCategories.map { it.name to it.count },
                )
            }
        }

    @Test
    fun `GIVEN categories with tied counts WHEN updating blocked trackers THEN preserve config order`() =
        runTest(testDispatcher) {
            startFeature()

            blockNewTracker()
            fetchEventsOnSuccess.captured.invoke(
                listOf(
                    blockedTrackerEvent(type = TRACKERS, count = 5),
                    blockedTrackerEvent(type = TRACKING_COOKIES, count = 5),
                    blockedTrackerEvent(type = FINGERPRINTERS, count = 5),
                )
            )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackersBlockedLast30Days::class) { action ->
                assertEquals(
                    listOf(
                        R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                        R.plurals.trackers_blocked_panel_num_fingerprinters,
                        R.plurals.trackers_blocked_panel_num_trackers_2,
                    ),
                    action.blockedTrackerCategories.map { it.name },
                )
            }
        }

    @Test
    fun `GIVEN a successful response for fetching blocked tracker events THEN sum fingerprint events into the Fingerprinters bucket`() =
        runTest(testDispatcher) {
            startFeature()

            blockNewTracker()
            fetchEventsOnSuccess.captured.invoke(
                listOf(
                    blockedTrackerEvent(type = FINGERPRINTERS, count = 2),
                    blockedTrackerEvent(type = SUSPICIOUS_FINGERPRINTERS, count = 5),
                )
            )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackersBlockedLast30Days::class) { action ->
                val fingerprinters =
                    action.blockedTrackerCategories.single {
                        it.name == R.plurals.trackers_blocked_panel_num_fingerprinters
                    }
                assertEquals(7, fingerprinters.count)
                assertEquals(iconsR.drawable.mozac_ic_fingerprinter_24, fingerprinters.icon)
            }
        }

    @Test
    fun `GIVEN blocked cryptominer events WHEN updating blocked trackers THEN a cryptominers category has their summed count`() =
        runTest(testDispatcher) {
            startFeature()

            blockNewTracker()
            fetchEventsOnSuccess.captured.invoke(
                listOf(
                    blockedTrackerEvent(type = CRYPTOMINERS, count = 2),
                    blockedTrackerEvent(type = CRYPTOMINERS, count = 3),
                    blockedTrackerEvent(type = TRACKERS, count = 1),
                )
            )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackersBlockedLast30Days::class) { action ->
                val cryptominers =
                    action.blockedTrackerCategories.single {
                        it.name == R.plurals.trackers_blocked_panel_num_cryptominers
                    }
                assertEquals(5, cryptominers.count)
                assertEquals(iconsR.drawable.mozac_ic_cryptominer_24, cryptominers.icon)
                assertEquals(TrackerCategory.CRYPTOMINERS, cryptominers.category)
            }
        }

    @Test
    fun `GIVEN cryptominers and tracking content with the same count WHEN updating blocked trackers THEN cryptominers comes last`() =
        runTest(testDispatcher) {
            startFeature()

            blockNewTracker()
            fetchEventsOnSuccess.captured.invoke(
                listOf(
                    blockedTrackerEvent(type = TRACKERS, count = 4),
                    blockedTrackerEvent(type = CRYPTOMINERS, count = 4),
                )
            )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackersBlockedLast30Days::class) { action ->
                assertEquals(
                    listOf(
                        R.plurals.trackers_blocked_panel_num_trackers_2,
                        R.plurals.trackers_blocked_panel_num_cryptominers,
                    ),
                    action.blockedTrackerCategories.map { it.name },
                )
            }
        }

    @Test
    fun `GIVEN a successful response for fetching blocked tracker events WHEN some events are unrecognized THEN those are excluded`() =
        runTest(testDispatcher) {
            startFeature()

            blockNewTracker()
            fetchEventsOnSuccess.captured.invoke(
                listOf(
                    blockedTrackerEvent(type = OTHER_COOKIES_BLOCKED, count = 9),
                    blockedTrackerEvent(type = BOUNCETRACKERS, count = 4),
                    blockedTrackerEvent(type = TRACKING_COOKIES, count = 1),
                )
            )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackersBlockedLast30Days::class) { action ->
                val total = action.blockedTrackerCategories.sumOf { it.count }
                assertEquals(1, total)
            }
        }

    @Test
    fun `GIVEN a successful response for fetching blocked tracker events WHEN the response is empty THEN update the state with no blocked tracker`() =
        runTest(testDispatcher) {
            startFeature()

            blockNewTracker()
            fetchEventsOnSuccess.captured.invoke(emptyList())

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackersBlockedLast30Days::class) { action ->
                assertTrue(action.blockedTrackerCategories.isEmpty())
            }
        }

    @Test
    fun `GIVEN no category details shown WHEN feature syncs THEN blocked tracker hosts are not fetched`() =
        runTest(testDispatcher) {
            startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            verify(exactly = 0) {
                trackingProtectionUseCases.fetchBlockedTrackerHosts.invoke(any(), any(), any(), any())
            }
        }

    @Test
    fun `GIVEN category details shown WHEN hosts load THEN filter by host types and sort by count and name`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.FINGERPRINTERS)
            appActionsCaptorMiddleware.assertLastAction(ClearTrackerCategoryHosts::class) {}

            assertEquals(TimeUnit.DAYS.toMillis(30), fetchHostsDateTo.captured - fetchHostsDateFrom.captured)

            fetchHostsOnSuccessCalls
                .last()
                .invoke(
                    listOf(
                        BlockedTrackerHost("zeta.example", FINGERPRINTERS, 3),
                        BlockedTrackerHost("frequent.example", FINGERPRINTERS, 6),
                        BlockedTrackerHost("suspicious.example", SUSPICIOUS_FINGERPRINTERS, 4),
                        BlockedTrackerHost("alpha.example", FINGERPRINTERS, 3),
                        BlockedTrackerHost("cookie.example", TRACKING_COOKIES, 10),
                    )
                )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackerCategoryHosts::class) { action ->
                assertEquals(
                    TrackerCategoryHosts(
                        category = TrackerCategory.FINGERPRINTERS,
                        hosts = listOf("frequent.example", "alpha.example", "zeta.example"),
                    ),
                    action.trackerCategoryHosts,
                )
            }
        }

    @Test
    fun `GIVEN cryptominers category details shown WHEN hosts load THEN only cryptominer hosts are dispatched`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.CRYPTOMINERS)
            fetchHostsOnSuccessCalls
                .last()
                .invoke(
                    listOf(
                        BlockedTrackerHost("miner.example", CRYPTOMINERS, 2),
                        BlockedTrackerHost("other-miner.example", CRYPTOMINERS, 5),
                        BlockedTrackerHost("tracker.example", TRACKERS, 9),
                    )
                )

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackerCategoryHosts::class) { action ->
                assertEquals(
                    TrackerCategoryHosts(
                        category = TrackerCategory.CRYPTOMINERS,
                        hosts = listOf("other-miner.example", "miner.example"),
                    ),
                    action.trackerCategoryHosts,
                )
            }
        }

    @Test
    fun `GIVEN category details shown WHEN a new tracker is blocked THEN hosts are re-fetched`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.TRACKING_CONTENT)
            verify(exactly = 1) {
                trackingProtectionUseCases.fetchBlockedTrackerHosts.invoke(any(), any(), any(), any())
            }

            blockNewTracker()
            testDispatcher.scheduler.advanceUntilIdle()
            shadowOf(Looper.getMainLooper()).idle()

            verify(exactly = 2) {
                trackingProtectionUseCases.fetchBlockedTrackerHosts.invoke(any(), any(), any(), any())
            }
        }

    @Test
    fun `GIVEN category details hidden WHEN a prior hosts response arrives THEN it is ignored`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.CROSS_SITE_COOKIES)
            val staleCallback = fetchHostsOnSuccessCalls.last()

            feature.hideTrackerCategoryDetails()
            appActionsCaptorMiddleware.assertLastAction(ClearTrackerCategoryHosts::class) {}

            staleCallback.invoke(listOf(BlockedTrackerHost("doubleclick.net", TRACKING_COOKIES, 2)))

            appActionsCaptorMiddleware.assertNotDispatched(UpdateTrackerCategoryHosts::class)
        }

    @Test
    fun `GIVEN category details re-shown WHEN a prior hosts response arrives THEN it is ignored`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.CROSS_SITE_COOKIES)
            val firstCallback = fetchHostsOnSuccessCalls.last()

            feature.showTrackerCategoryDetails(TrackerCategory.SOCIAL_MEDIA_TRACKERS)
            val secondCallback = fetchHostsOnSuccessCalls.last()

            firstCallback.invoke(listOf(BlockedTrackerHost("doubleclick.net", TRACKING_COOKIES, 2)))
            appActionsCaptorMiddleware.assertNotDispatched(UpdateTrackerCategoryHosts::class)

            secondCallback.invoke(listOf(BlockedTrackerHost("facebook.net", SOCIAL, 5)))
            appActionsCaptorMiddleware.assertLastAction(UpdateTrackerCategoryHosts::class) { action ->
                assertEquals(
                    TrackerCategoryHosts(TrackerCategory.SOCIAL_MEDIA_TRACKERS, listOf("facebook.net")),
                    action.trackerCategoryHosts,
                )
            }
        }

    @Test
    fun `GIVEN feature stopped WHEN a pending hosts response arrives THEN it is ignored`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.TRACKING_CONTENT)
            val pendingCallback = fetchHostsOnSuccessCalls.last()

            feature.stop()

            pendingCallback.invoke(listOf(BlockedTrackerHost("tracker.example", TRACKERS, 1)))
            appActionsCaptorMiddleware.assertNotDispatched(UpdateTrackerCategoryHosts::class)
        }

    @Test
    fun `GIVEN category details shown WHEN feature stops and restarts THEN hosts are re-fetched for the same category`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.TRACKING_CONTENT)
            verify(exactly = 1) {
                trackingProtectionUseCases.fetchBlockedTrackerHosts.invoke(any(), any(), any(), any())
            }

            feature.stop()
            feature.start()
            testDispatcher.scheduler.advanceUntilIdle()
            shadowOf(Looper.getMainLooper()).idle()

            verify(exactly = 2) {
                trackingProtectionUseCases.fetchBlockedTrackerHosts.invoke(any(), any(), any(), any())
            }

            fetchHostsOnSuccessCalls.last().invoke(listOf(BlockedTrackerHost("tracker.example", TRACKERS, 1)))
            appActionsCaptorMiddleware.assertLastAction(UpdateTrackerCategoryHosts::class) { action ->
                assertEquals(
                    TrackerCategoryHosts(TrackerCategory.TRACKING_CONTENT, listOf("tracker.example")),
                    action.trackerCategoryHosts,
                )
            }
        }

    @Test
    fun `GIVEN category details refreshed WHEN an earlier hosts response arrives after the newer one THEN it is ignored`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.TRACKING_CONTENT)
            val firstCallback = fetchHostsOnSuccessCalls.last()

            blockNewTracker()
            testDispatcher.scheduler.advanceUntilIdle()
            shadowOf(Looper.getMainLooper()).idle()
            val secondCallback = fetchHostsOnSuccessCalls.last()

            secondCallback.invoke(listOf(BlockedTrackerHost("newer.example", TRACKERS, 2)))
            firstCallback.invoke(listOf(BlockedTrackerHost("older.example", TRACKERS, 1)))

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackerCategoryHosts::class) { action ->
                assertEquals(
                    TrackerCategoryHosts(TrackerCategory.TRACKING_CONTENT, listOf("newer.example")),
                    action.trackerCategoryHosts,
                )
            }
        }

    @Test
    fun `GIVEN category details shown WHEN fetching hosts fails THEN dispatch empty list`() =
        runTest(testDispatcher) {
            val feature = startFeature()
            shadowOf(Looper.getMainLooper()).idle()

            feature.showTrackerCategoryDetails(TrackerCategory.CROSS_SITE_COOKIES)
            fetchHostsOnErrorCalls.last().invoke(IllegalStateException("db error"))

            appActionsCaptorMiddleware.assertLastAction(UpdateTrackerCategoryHosts::class) { action ->
                assertEquals(
                    TrackerCategoryHosts(TrackerCategory.CROSS_SITE_COOKIES, emptyList()),
                    action.trackerCategoryHosts,
                )
            }
        }

    private fun startFeature(): TrackersBlockedFeature {
        val feature =
            TrackersBlockedFeature(
                browserStore = browserStore,
                appStore = appStore,
                currentSessionId = browserStore.state.selectedTabId,
                trackingProtectionUseCases = trackingProtectionUseCases,
                ioDispatcher = testDispatcher,
            )
        feature.start()
        testDispatcher.scheduler.advanceUntilIdle()
        return feature
    }

    private fun blockNewTracker(tabId: String = "tab1", url: String = "https://tracker.test/") {
        browserStore.dispatch(
            TrackingProtectionAction.TrackerBlockedAction(
                tabId = tabId,
                tracker = Tracker(url = url),
            )
        )
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun blockedTrackerEvent(type: Int, count: Int) =
        TrackingProtectionEvent(type = type, count = count, date = null)
}
