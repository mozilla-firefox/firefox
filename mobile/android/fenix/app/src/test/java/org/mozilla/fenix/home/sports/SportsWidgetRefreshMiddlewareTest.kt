/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import io.mockk.verifyOrder
import java.io.IOException
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import mozilla.components.service.merino.sports.MerinoCompetition
import mozilla.components.service.merino.sports.MerinoMatch
import mozilla.components.service.merino.sports.MerinoMatchStatus
import mozilla.components.service.merino.sports.MerinoMatches
import mozilla.components.service.merino.sports.MerinoMatchesStorage
import mozilla.components.service.merino.sports.MerinoSportsUpdater
import mozilla.components.service.merino.sports.MerinoSportsUseCases
import mozilla.components.service.merino.sports.MerinoTeam
import mozilla.components.support.utils.RunWhenReadyQueue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.browser.browsingmode.BrowsingMode
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.SportsWidgetAction
import org.mozilla.fenix.components.appstate.AppState
import org.mozilla.fenix.components.appstate.sports.SportsWidgetState

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(AndroidJUnit4::class)
class SportsWidgetRefreshMiddlewareTest {

    private val updater: MerinoSportsUpdater = mockk(relaxed = true)
    private val storage = MerinoMatchesStorage.inMemory()
    private val refreshMatchesUseCase: MerinoSportsUseCases.RefreshMatchesUseCase = mockk(relaxed = true)
    private val useCases: MerinoSportsUseCases = mockk { every { refreshMatches } returns refreshMatchesUseCase }
    private val dispatchedActions = mutableListOf<AppAction>()

    @Test
    fun `WHEN FetchMatches is dispatched THEN the matches are refreshed`() = runTest {
        val store = createStore(isFeatureEnabled = true, isVisible = true)

        store.dispatch(SportsWidgetAction.FetchMatches)
        testScheduler.runCurrent()

        coVerify(exactly = 1) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN errorState is set WHEN FetchMatches succeeds THEN errorState is cleared`() = runTest {
        coEvery { refreshMatchesUseCase() } returns true
        val store =
            createStore(isFeatureEnabled = true, isVisible = true, initialErrorState = SportCardErrorState.LoadFailed)

        store.dispatch(SportsWidgetAction.FetchMatches)
        testScheduler.runCurrent()

        assertNull(store.state.sportsWidgetState.errorState)
    }

    @Test
    fun `WHEN FetchMatches fails THEN errorState is LoadFailed`() = runTest {
        coEvery { refreshMatchesUseCase() } returns false
        val store = createStore(isFeatureEnabled = true, isVisible = true)

        store.dispatch(SportsWidgetAction.FetchMatches)
        testScheduler.runCurrent()

        assertEquals(SportCardErrorState.LoadFailed, store.state.sportsWidgetState.errorState)
    }

    @Test
    fun `WHEN FetchMatches throws THEN errorState is LoadFailed`() = runTest {
        coEvery { refreshMatchesUseCase() } throws IOException("fetch failed")
        val store = createStore(isFeatureEnabled = true, isVisible = true)

        store.dispatch(SportsWidgetAction.FetchMatches)
        testScheduler.runCurrent()

        assertEquals(SportCardErrorState.LoadFailed, store.state.sportsWidgetState.errorState)
    }

    @Test
    fun `GIVEN the feature is disabled WHEN FetchMatches is dispatched THEN the matches are not refreshed`() = runTest {
        val store = createStore(isFeatureEnabled = false, isVisible = true)

        store.dispatch(SportsWidgetAction.FetchMatches)
        testScheduler.runCurrent()

        coVerify(exactly = 0) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN the widget is hidden WHEN FetchMatches is dispatched THEN the matches are not refreshed`() = runTest {
        val store = createStore(isFeatureEnabled = true, isVisible = false)

        store.dispatch(SportsWidgetAction.FetchMatches)
        testScheduler.runCurrent()

        coVerify(exactly = 0) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN the device is offline WHEN FetchMatches is dispatched THEN the matches are not refreshed`() = runTest {
        val store = createStore(isFeatureEnabled = true, isVisible = true, isOnline = { false })

        store.dispatch(SportsWidgetAction.FetchMatches)
        testScheduler.runCurrent()

        coVerify(exactly = 0) { refreshMatchesUseCase() }
        assertEquals(SportCardErrorState.ConnectionInterrupted, store.state.sportsWidgetState.errorState)
    }

    @Test
    fun `GIVEN the device was offline WHEN FetchMatches is dispatched again once online THEN the matches are refreshed`() =
        runTest {
            coEvery { refreshMatchesUseCase() } returns true
            var isOnline = false
            val store =
                createStore(
                    isFeatureEnabled = true,
                    isVisible = true,
                    isOnline = { isOnline },
                    fetchMinIntervalSeconds = { 60 },
                )

            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            assertEquals(SportCardErrorState.ConnectionInterrupted, store.state.sportsWidgetState.errorState)

            isOnline = true
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }
            assertNull(store.state.sportsWidgetState.errorState)
        }

    @Test
    fun `GIVEN a fetch happened WHEN FetchMatches is dispatched within the min interval THEN the matches are not refreshed`() =
        runTest {
            coEvery { refreshMatchesUseCase() } returns true
            var clock = NOW
            val store =
                createStore(
                    isFeatureEnabled = true,
                    isVisible = true,
                    fetchMinIntervalSeconds = { 60 },
                    now = { clock },
                )

            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            clock += 59_000
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a fetch happened WHEN FetchMatches is dispatched after the min interval THEN the matches are refreshed again`() =
        runTest {
            coEvery { refreshMatchesUseCase() } returns true
            var clock = NOW
            val store =
                createStore(
                    isFeatureEnabled = true,
                    isVisible = true,
                    fetchMinIntervalSeconds = { 60 },
                    now = { clock },
                )

            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            clock += 60_000
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            coVerify(exactly = 2) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a failed fetch WHEN FetchMatches is dispatched within the min interval THEN the matches are not refreshed again`() =
        runTest {
            coEvery { refreshMatchesUseCase() } returns false
            var clock = NOW
            val store =
                createStore(
                    isFeatureEnabled = true,
                    isVisible = true,
                    fetchMinIntervalSeconds = { 60 },
                    now = { clock },
                )

            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            clock += 59_000
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a fetch is in progress WHEN FetchMatches is dispatched THEN the matches are not refreshed again`() =
        runTest {
            val result = CompletableDeferred<Boolean>()
            coEvery { refreshMatchesUseCase() } coAnswers { result.await() }
            val store = createStore(isFeatureEnabled = true, isVisible = true, fetchMinIntervalSeconds = { 0 })

            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }

            result.complete(true)
            testScheduler.runCurrent()
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()

            coVerify(exactly = 2) { refreshMatchesUseCase() }
        }

    @Test
    fun `WHEN RefreshRequested is dispatched THEN the matches are refreshed`() = runTest {
        val store = createStore(isFeatureEnabled = true, isVisible = true)

        store.dispatch(SportsWidgetAction.RefreshRequested(LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON))
        testScheduler.runCurrent()

        coVerify(exactly = 1) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN errorState is LoadFailed WHEN RefreshRequested succeeds THEN errorState is cleared`() = runTest {
        coEvery { refreshMatchesUseCase() } returns true
        val store =
            createStore(isFeatureEnabled = true, isVisible = true, initialErrorState = SportCardErrorState.LoadFailed)

        store.dispatch(SportsWidgetAction.RefreshRequested(LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON))
        testScheduler.runCurrent()

        assertNull(store.state.sportsWidgetState.errorState)
    }

    @Test
    fun `GIVEN the feature is disabled WHEN RefreshRequested is dispatched THEN the matches are not refreshed`() =
        runTest {
            val store = createStore(isFeatureEnabled = false, isVisible = true)

            store.dispatch(SportsWidgetAction.RefreshRequested(LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON))
            testScheduler.runCurrent()

            coVerify(exactly = 0) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN the device is offline WHEN RefreshRequested is dispatched THEN errorState is ConnectionInterrupted`() =
        runTest {
            val store = createStore(isFeatureEnabled = true, isVisible = true, isOnline = { false })

            store.dispatch(SportsWidgetAction.RefreshRequested(LiveMatchRefreshSource.LIVE_MATCH_CARD_ERROR_BUTTON))
            testScheduler.runCurrent()

            coVerify(exactly = 0) { refreshMatchesUseCase() }
            assertEquals(SportCardErrorState.ConnectionInterrupted, store.state.sportsWidgetState.errorState)
        }

    @Test
    fun `GIVEN stored matches and the widget is enabled and visible WHEN StartAction is dispatched THEN matchCards is set from the stored matches`() =
        runTest {
            storage.setMatches(MERINO_MATCHES)
            val store = createStore(isFeatureEnabled = true, isVisible = true)

            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            assertEquals(MATCH_CARDS, store.state.sportsWidgetState.matchCards)
        }

    @Test
    fun `GIVEN the widget is enabled and visible WHEN new matches are stored THEN matchCards is updated`() = runTest {
        val store = createStore(isFeatureEnabled = true, isVisible = true)
        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        testScheduler.runCurrent()

        assertTrue(store.state.sportsWidgetState.matchCards.isEmpty())

        storage.setMatches(MERINO_MATCHES)
        testScheduler.runCurrent()

        assertEquals(MATCH_CARDS, store.state.sportsWidgetState.matchCards)
    }

    @Test
    fun `GIVEN errorState is set WHEN new matches are stored THEN errorState is cleared`() = runTest {
        val store = createStore(isFeatureEnabled = true, isVisible = true)
        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        store.dispatch(SportsWidgetAction.ErrorStateChanged(SportCardErrorState.LoadFailed))
        testScheduler.runCurrent()

        assertEquals(SportCardErrorState.LoadFailed, store.state.sportsWidgetState.errorState)

        storage.setMatches(MERINO_MATCHES)
        testScheduler.runCurrent()

        assertNull(store.state.sportsWidgetState.errorState)
    }

    @Test
    fun `GIVEN stored matches and the feature is disabled WHEN StartAction is dispatched THEN matchCards is not set`() =
        runTest {
            storage.setMatches(MERINO_MATCHES)
            val store = createStore(isFeatureEnabled = false, isVisible = true)

            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            assertTrue(store.state.sportsWidgetState.matchCards.isEmpty())
        }

    @Test
    fun `GIVEN the widget is hidden WHEN new matches are stored THEN matchCards is not updated`() = runTest {
        storage.setMatches(MERINO_MATCHES)
        val store = createStore(isFeatureEnabled = true, isVisible = true)
        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        testScheduler.runCurrent()

        assertEquals(MATCH_CARDS, store.state.sportsWidgetState.matchCards)

        store.dispatch(SportsWidgetAction.VisibilityChanged(isVisible = false))
        testScheduler.runCurrent()

        storage.setMatches(OTHER_MERINO_MATCHES)
        testScheduler.runCurrent()

        assertEquals(MATCH_CARDS, store.state.sportsWidgetState.matchCards)
    }

    @Test
    fun `GIVEN new matches were stored while the widget was hidden WHEN the widget is shown THEN matchCards is updated`() =
        runTest {
            storage.setMatches(MERINO_MATCHES)
            val store = createStore(isFeatureEnabled = true, isVisible = true)
            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            store.dispatch(SportsWidgetAction.VisibilityChanged(isVisible = false))
            testScheduler.runCurrent()

            storage.setMatches(OTHER_MERINO_MATCHES)
            testScheduler.runCurrent()

            assertEquals(MATCH_CARDS, store.state.sportsWidgetState.matchCards)

            store.dispatch(SportsWidgetAction.VisibilityChanged(isVisible = true))
            testScheduler.runCurrent()

            assertEquals(OTHER_MATCH_CARDS, store.state.sportsWidgetState.matchCards)
        }

    @Test
    fun `GIVEN the stored matches are shown WHEN the time zone changes and StartAction is dispatched THEN matchCards uses the new time zone`() =
        runTest {
            storage.setMatches(MERINO_MATCHES)
            var zoneId = ZoneId.of("America/New_York")
            val store = createStore(isFeatureEnabled = true, isVisible = true, zoneId = { zoneId })
            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            assertEquals(MATCH_CARDS, store.state.sportsWidgetState.matchCards)

            zoneId = ZoneId.of("Europe/London")
            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            assertEquals(
                listOf(MATCH_CARD.copy(matches = listOf(MATCH.copy(time = "15:00")))),
                store.state.sportsWidgetState.matchCards,
            )
        }

    @Test
    fun `GIVEN reading the stored matches fails WHEN StartAction is dispatched THEN matchCards is not set and the periodic work is started`() =
        runTest {
            val failingStorage =
                object : MerinoMatchesStorage {
                    override val matches = flow<MerinoMatches?> { throw IOException("read failed") }

                    override suspend fun setMatches(matches: MerinoMatches?) = Unit
                }
            val store = createStore(isFeatureEnabled = true, isVisible = true, matchesStorage = failingStorage)

            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            assertTrue(store.state.sportsWidgetState.matchCards.isEmpty())
            verify { updater.startPeriodicWork() }
        }

    @Test
    fun `GIVEN the widget is enabled and visible WHEN StartAction is dispatched THEN start the periodic work`() =
        runTest {
            val store = createStore(isFeatureEnabled = true, isVisible = true)

            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            verify { updater.startPeriodicWork() }
            verify(exactly = 0) { updater.stopPeriodicWork() }
        }

    @Test
    fun `GIVEN the feature is disabled WHEN StartAction is dispatched THEN stop the periodic work`() = runTest {
        val store = createStore(isFeatureEnabled = false, isVisible = true)

        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        testScheduler.runCurrent()

        verify { updater.stopPeriodicWork() }
        verify(exactly = 0) { updater.startPeriodicWork() }
    }

    @Test
    fun `GIVEN the widget is hidden WHEN StartAction is dispatched THEN stop the periodic work`() = runTest {
        val store = createStore(isFeatureEnabled = true, isVisible = false)

        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        testScheduler.runCurrent()

        verify { updater.stopPeriodicWork() }
        verify(exactly = 0) { updater.startPeriodicWork() }
    }

    @Test
    fun `GIVEN the app is not visually complete WHEN StartAction is dispatched THEN wait before starting the periodic work`() =
        runTest {
            val queue = RunWhenReadyQueue(this)
            val store = createStore(isFeatureEnabled = true, isVisible = true, queue = queue)

            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            verify(exactly = 0) { updater.startPeriodicWork() }

            queue.ready()
            testScheduler.runCurrent()

            verify { updater.startPeriodicWork() }
        }

    @Test
    fun `GIVEN the feature is enabled and not visible WHEN VisibilityChanged is dispatched with true THEN start the periodic work`() =
        runTest {
            val store = createStore(isFeatureEnabled = true, isVisible = false)

            store.dispatch(SportsWidgetAction.VisibilityChanged(isVisible = true))
            testScheduler.runCurrent()

            verify { updater.startPeriodicWork() }
        }

    @Test
    fun `GIVEN the widget is enabled and visible WHEN VisibilityChanged is dispatched with false THEN stop the periodic work`() =
        runTest {
            val store = createStore(isFeatureEnabled = true, isVisible = true)

            store.dispatch(SportsWidgetAction.VisibilityChanged(isVisible = false))
            testScheduler.runCurrent()

            verify { updater.stopPeriodicWork() }
            verify(exactly = 0) { updater.startPeriodicWork() }
        }

    @Test
    fun `GIVEN the widget is visible WHEN FeatureEnabledChanged is dispatched with true THEN start the periodic work`() =
        runTest {
            val store = createStore(isFeatureEnabled = false, isVisible = true)

            store.dispatch(SportsWidgetAction.FeatureEnabledChanged(isEnabled = true))
            testScheduler.runCurrent()

            verify { updater.startPeriodicWork() }
        }

    @Test
    fun `GIVEN the widget is enabled and visible WHEN FeatureEnabledChanged is dispatched with false THEN stop the periodic work`() =
        runTest {
            val store = createStore(isFeatureEnabled = true, isVisible = true)

            store.dispatch(SportsWidgetAction.FeatureEnabledChanged(isEnabled = false))
            testScheduler.runCurrent()

            verify { updater.stopPeriodicWork() }
            verify(exactly = 0) { updater.startPeriodicWork() }
        }

    @Test
    fun `GIVEN the widget is enabled and visible WHEN the feature is disabled and enabled again THEN stop and start the periodic work in order`() =
        runTest {
            val store = createStore(isFeatureEnabled = true, isVisible = true)

            store.dispatch(SportsWidgetAction.FeatureEnabledChanged(isEnabled = false))
            store.dispatch(SportsWidgetAction.FeatureEnabledChanged(isEnabled = true))
            testScheduler.runCurrent()

            verifyOrder {
                updater.stopPeriodicWork()
                updater.startPeriodicWork()
            }
        }

    @Test
    fun `GIVEN the stored matches are shown WHEN the locale and clock change and StartAction is dispatched THEN matchCards uses the new format`() =
        runTest {
            storage.setMatches(MERINO_MATCHES)
            var locale = Locale.US
            var is24HourFormat = false
            val store =
                createStore(
                    isFeatureEnabled = true,
                    isVisible = true,
                    zoneId = { ZoneId.of("Europe/Paris") },
                    locale = { locale },
                    is24HourFormat = { is24HourFormat },
                )
            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            assertEquals("Oct 17", store.state.sportsWidgetState.matchCards.single().matches.single().date)

            locale = Locale.FRANCE
            is24HourFormat = true
            store.dispatch(AppAction.AppLifecycleAction.StartAction)
            testScheduler.runCurrent()

            val match = store.state.sportsWidgetState.matchCards.single().matches.single()
            assertEquals("17 oct.", match.date)
            assertEquals("16:00", match.time)
        }

    @Test
    fun `GIVEN a live match and the homepage is in the foreground WHEN the poll interval passes THEN the matches are refreshed every interval`() =
        runTest {
            val store = createLivePollingStore()

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS - 1)
            testScheduler.runCurrent()
            coVerify(exactly = 0) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(1)
            testScheduler.runCurrent()
            coVerify(exactly = 1) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS)
            testScheduler.runCurrent()
            coVerify(exactly = 2) { refreshMatchesUseCase() }

            assertNull(store.state.sportsWidgetState.errorState)
        }

    @Test
    fun `GIVEN a live match WHEN the poll interval is changed THEN the matches are refreshed at the new interval`() =
        runTest {
            var livePollIntervalSeconds = 30
            createLivePollingStore(livePollIntervalSeconds = { livePollIntervalSeconds })

            testScheduler.advanceTimeBy(30_000)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }

            livePollIntervalSeconds = 15

            testScheduler.advanceTimeBy(30_000)
            testScheduler.runCurrent()

            coVerify(exactly = 2) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(30_000)
            testScheduler.runCurrent()

            coVerify(exactly = 4) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a match scheduled later and the homepage is in the foreground WHEN the poll interval passes THEN the matches are not refreshed`() =
        runTest {
            createLivePollingStore(matches = MERINO_MATCHES)

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
            testScheduler.runCurrent()

            coVerify(exactly = 0) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a live match and the homepage is not in the foreground WHEN the poll interval passes THEN the matches are not refreshed`() =
        runTest {
            createLivePollingStore(isHomepageInForeground = false)

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
            testScheduler.runCurrent()

            coVerify(exactly = 0) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN live matches are polled WHEN the homepage leaves the foreground THEN the polling stops`() = runTest {
        val store = createLivePollingStore()
        testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS)
        testScheduler.runCurrent()

        coVerify(exactly = 1) { refreshMatchesUseCase() }

        store.dispatch(SportsWidgetAction.HomepageForegroundChanged(isInForeground = false))
        testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
        testScheduler.runCurrent()

        coVerify(exactly = 1) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN live matches are polled WHEN the widget is hidden THEN the polling stops`() = runTest {
        val store = createLivePollingStore()

        store.dispatch(SportsWidgetAction.VisibilityChanged(isVisible = false))
        testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
        testScheduler.runCurrent()

        assertTrue(dispatchedActions.none { it is SportsWidgetAction.FetchMatches })
        coVerify(exactly = 0) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN live matches are polled WHEN the feature is disabled THEN the polling stops`() = runTest {
        val store = createLivePollingStore()

        store.dispatch(SportsWidgetAction.FeatureEnabledChanged(isEnabled = false))
        testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
        testScheduler.runCurrent()

        assertTrue(dispatchedActions.none { it is SportsWidgetAction.FetchMatches })
        coVerify(exactly = 0) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN live matches are polled WHEN the match ends THEN the polling stops`() = runTest {
        createLivePollingStore()

        storage.setMatches(FINAL_MERINO_MATCHES)
        testScheduler.runCurrent()
        testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
        testScheduler.runCurrent()

        coVerify(exactly = 0) { refreshMatchesUseCase() }
    }

    @Test
    fun `GIVEN a fetch happened before the polling starts WHEN the polling starts THEN the first poll is one interval after that fetch`() =
        runTest {
            val store = createLivePollingStore(isHomepageInForeground = false)
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()
            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS / 2)

            store.dispatch(SportsWidgetAction.HomepageForegroundChanged(isInForeground = true))
            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS / 2 - 1)
            testScheduler.runCurrent()
            coVerify(exactly = 1) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(1)
            testScheduler.runCurrent()
            coVerify(exactly = 2) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN live matches are polled WHEN the matches are fetched between polls THEN the next poll is one interval after that fetch`() =
        runTest {
            val store = createLivePollingStore()

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS / 2)
            store.dispatch(SportsWidgetAction.FetchMatches)
            testScheduler.runCurrent()
            coVerify(exactly = 1) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS - 1)
            testScheduler.runCurrent()
            coVerify(exactly = 1) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(1)
            testScheduler.runCurrent()
            coVerify(exactly = 2) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN the min fetch throttle is longer than the poll interval WHEN live matches are polled THEN the matches are refreshed every throttle interval`() =
        runTest {
            createLivePollingStore(
                livePollIntervalSeconds = { 30 },
                fetchMinIntervalSeconds = { 60 },
            )

            testScheduler.advanceTimeBy(60_000 - 1)
            testScheduler.runCurrent()
            coVerify(exactly = 0) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(1)
            testScheduler.runCurrent()
            coVerify(exactly = 1) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(60_000)
            testScheduler.runCurrent()
            coVerify(exactly = 2) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a scheduled match and the homepage is in the foreground WHEN its kickoff passes THEN the matches are polled`() =
        runTest {
            val untilKickoffMs = KICKOFF.toEpochMilli() - BEFORE_KICKOFF.toEpochMilli()
            createLivePollingStore(
                matches = MERINO_MATCHES,
                wallClockNow = { BEFORE_KICKOFF.plusMillis(testScheduler.currentTime) },
            )

            testScheduler.advanceTimeBy(untilKickoffMs - 1)
            testScheduler.runCurrent()
            coVerify(exactly = 0) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(1)
            testScheduler.runCurrent()
            coVerify(exactly = 1) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS)
            testScheduler.runCurrent()
            coVerify(exactly = 2) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN polling waits for a kickoff WHEN the device clock moves past the kickoff THEN the matches are polled within one interval`() =
        runTest {
            var clockOffsetMs = 0L
            createLivePollingStore(
                matches = MERINO_MATCHES,
                wallClockNow = { BEFORE_KICKOFF.plusMillis(testScheduler.currentTime + clockOffsetMs) },
            )

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS / 2)
            clockOffsetMs = KICKOFF.toEpochMilli() - BEFORE_KICKOFF.toEpochMilli()
            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS / 2 - 1)
            testScheduler.runCurrent()
            coVerify(exactly = 0) { refreshMatchesUseCase() }

            testScheduler.advanceTimeBy(1)
            testScheduler.runCurrent()
            coVerify(exactly = 1) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a suspended match and the homepage is in the foreground WHEN the poll interval passes THEN the matches are refreshed`() =
        runTest {
            createLivePollingStore(
                matches =
                    LIVE_MERINO_MATCHES.copy(
                        current =
                            listOf(LIVE_MERINO_MATCHES.current.single().copy(status = MerinoMatchStatus.SUSPENDED))
                    )
            )

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN live matches are polled and the device is offline WHEN the poll interval passes THEN no error is shown and the polling resumes once online`() =
        runTest {
            var isOnline = false
            val store = createLivePollingStore(isOnline = { isOnline })

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
            testScheduler.runCurrent()

            assertNull(store.state.sportsWidgetState.errorState)
            coVerify(exactly = 0) { refreshMatchesUseCase() }

            isOnline = true
            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a live match and the private homepage is in the foreground WHEN the poll interval passes THEN the matches are not refreshed`() =
        runTest {
            createLivePollingStore(initialMode = BrowsingMode.Private)

            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
            testScheduler.runCurrent()

            assertTrue(dispatchedActions.none { it is SportsWidgetAction.FetchMatches })
            coVerify(exactly = 0) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN a live match and the private homepage is in the foreground WHEN switching to normal mode THEN the matches are polled`() =
        runTest {
            val store = createLivePollingStore(initialMode = BrowsingMode.Private)

            store.dispatch(AppAction.BrowsingModeManagerModeChanged(BrowsingMode.Normal))
            testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS)
            testScheduler.runCurrent()

            coVerify(exactly = 1) { refreshMatchesUseCase() }
        }

    @Test
    fun `GIVEN live matches are polled WHEN switching to private mode THEN the polling stops`() = runTest {
        val store = createLivePollingStore()

        store.dispatch(AppAction.BrowsingModeManagerModeChanged(BrowsingMode.Private))
        testScheduler.advanceTimeBy(LIVE_POLL_INTERVAL_MS * 2)
        testScheduler.runCurrent()

        assertTrue(dispatchedActions.none { it is SportsWidgetAction.FetchMatches })
        coVerify(exactly = 0) { refreshMatchesUseCase() }
    }

    private suspend fun TestScope.createLivePollingStore(
        matches: MerinoMatches = LIVE_MERINO_MATCHES,
        isHomepageInForeground: Boolean = true,
        initialMode: BrowsingMode = BrowsingMode.Normal,
        livePollIntervalSeconds: () -> Int = { (LIVE_POLL_INTERVAL_MS / 1000).toInt() },
        fetchMinIntervalSeconds: () -> Int = { 1 },
        isOnline: () -> Boolean = { true },
        wallClockNow: () -> Instant = { BEFORE_KICKOFF },
    ): AppStore {
        coEvery { refreshMatchesUseCase() } returns true
        storage.setMatches(matches)
        val store =
            createStore(
                isFeatureEnabled = true,
                isVisible = true,
                isOnline = isOnline,
                fetchMinIntervalSeconds = fetchMinIntervalSeconds,
                livePollIntervalSeconds = livePollIntervalSeconds,
                now = { testScheduler.currentTime },
                wallClockNow = wallClockNow,
                initialMode = initialMode,
            )
        store.dispatch(AppAction.AppLifecycleAction.StartAction)
        if (isHomepageInForeground) {
            store.dispatch(SportsWidgetAction.HomepageForegroundChanged(isInForeground = true))
        }
        testScheduler.runCurrent()
        return store
    }

    private fun TestScope.createStore(
        isFeatureEnabled: Boolean,
        isVisible: Boolean,
        queue: RunWhenReadyQueue = RunWhenReadyQueue(this).also { it.ready() },
        matchesStorage: MerinoMatchesStorage = storage,
        zoneId: () -> ZoneId = { ZoneId.of("America/New_York") },
        locale: () -> Locale = { Locale.US },
        is24HourFormat: () -> Boolean = { true },
        isOnline: () -> Boolean = { true },
        fetchMinIntervalSeconds: () -> Int = { 1 },
        livePollIntervalSeconds: () -> Int = { 60 },
        now: () -> Long = { NOW },
        wallClockNow: () -> Instant = { BEFORE_KICKOFF },
        initialErrorState: SportCardErrorState? = null,
        fetchDispatcher: CoroutineDispatcher = StandardTestDispatcher(testScheduler),
        initialMode: BrowsingMode = BrowsingMode.Normal,
    ) =
        AppStore(
            initialState =
                AppState(
                    mode = initialMode,
                    sportsWidgetState =
                        SportsWidgetState(
                            isFeatureEnabled = isFeatureEnabled,
                            isVisible = isVisible,
                            errorState = initialErrorState,
                        ),
                ),
            middlewares =
                listOf(
                    { _, next, action ->
                        dispatchedActions += action
                        next(action)
                    },
                    SportsWidgetRefreshMiddleware(
                        merinoSportsUpdater = lazy { updater },
                        merinoMatchesStorage = lazy { matchesStorage },
                        merinoSportsUseCases = lazy { useCases },
                        isOnline = isOnline,
                        fetchMinIntervalSeconds = fetchMinIntervalSeconds,
                        livePollIntervalSeconds = livePollIntervalSeconds,
                        is24HourFormat = is24HourFormat,
                        visualCompletenessQueue = queue,
                        monotonicNowMs = now,
                        wallClockNow = wallClockNow,
                        zoneId = zoneId,
                        locale = locale,
                        coroutineScope = backgroundScope,
                        fetchDispatcher = fetchDispatcher,
                    ),
                ),
        )

    private companion object {
        const val NOW = 0L

        const val LIVE_POLL_INTERVAL_MS = 60_000L

        val KICKOFF: Instant = Instant.parse("2026-10-17T14:00:00Z")

        val BEFORE_KICKOFF: Instant = KICKOFF.minusSeconds(3600)

        val MERINO_MATCHES =
            MerinoMatches(
                previous = emptyList(),
                current = emptyList(),
                upcoming =
                    listOf(
                        MerinoMatch(
                            id = 1L,
                            competition = MerinoCompetition(id = 34L, name = "Test League"),
                            kickoff = "2026-10-17T14:00:00Z",
                            homeTeam = MerinoTeam(id = 1L, name = "Team A", logoUrl = "https://example.com/a.png"),
                            awayTeam = MerinoTeam(id = 2L, name = "Team B", logoUrl = "https://example.com/b.png"),
                            status = MerinoMatchStatus.SCHEDULED,
                            updatedAt = "2026-10-10T09:00:00Z",
                        )
                    ),
            )

        val OTHER_MERINO_MATCHES =
            MERINO_MATCHES.copy(upcoming = listOf(MERINO_MATCHES.upcoming.single().copy(id = 2L)))

        val LIVE_MERINO_MATCHES =
            MerinoMatches(
                previous = emptyList(),
                current =
                    listOf(
                        MERINO_MATCHES.upcoming
                            .single()
                            .copy(status = MerinoMatchStatus.IN_PROGRESS, clock = "42", homeScore = 1, awayScore = 0)
                    ),
                upcoming = emptyList(),
            )

        val FINAL_MERINO_MATCHES =
            LIVE_MERINO_MATCHES.copy(
                previous = listOf(LIVE_MERINO_MATCHES.current.single().copy(status = MerinoMatchStatus.FINAL)),
                current = emptyList(),
            )

        val MATCH =
            Match(
                globalEventId = 1L,
                date = "Oct 17",
                time = "10:00",
                home = Team(name = "Team A", id = 1L, iconUrl = "https://example.com/a.png"),
                away = Team(name = "Team B", id = 2L, iconUrl = "https://example.com/b.png"),
                matchStatus = MatchStatus.Scheduled,
                updatedAt = Instant.ofEpochSecond(1791622800),
                kickoff = KICKOFF,
            )

        val MATCH_CARD = MatchCard(matches = listOf(MATCH), label = "Test League")

        val MATCH_CARDS = listOf(MATCH_CARD)

        val OTHER_MATCH_CARDS = listOf(MATCH_CARD.copy(matches = listOf(MATCH.copy(globalEventId = 2L))))
    }
}
