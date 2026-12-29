/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.home.sports

import android.os.SystemClock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import kotlin.coroutines.cancellation.CancellationException
import kotlin.time.Duration.Companion.milliseconds
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.components.service.merino.sports.MerinoMatchesStorage
import mozilla.components.service.merino.sports.MerinoSportsUpdater
import mozilla.components.service.merino.sports.MerinoSportsUseCases
import mozilla.components.support.base.log.logger.Logger
import mozilla.components.support.utils.RunWhenReadyQueue
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.SportsWidgetAction
import org.mozilla.fenix.components.appstate.AppState

private const val MILLIS_PER_SECOND = 1000L

/**
 * [Middleware] that keeps the sports widget matches up to date while the widget is visible: it refreshes the matches in
 * the background so that the stored matches are up to date whenever the homepage is shown, and polls them while the
 * homepage is in the foreground in normal browsing mode and a match is ongoing or past its scheduled kickoff.
 *
 * @param merinoSportsUpdater [MerinoSportsUpdater] used to schedule the background refresh of the matches.
 * @param merinoMatchesStorage [MerinoMatchesStorage] holding the latest fetched matches.
 * @param merinoSportsUseCases [MerinoSportsUseCases] used to refresh the matches.
 * @param isOnline Whether the device has internet connection.
 * @param fetchMinIntervalSeconds Minimum gap between attempted fetches, throttling in-session refreshes (refresh-button
 *   spam, Home/onResume thrash).
 * @param livePollIntervalSeconds Interval between fetches while a match is ongoing and the homepage is in the
 *   foreground.
 * @param is24HourFormat Returns whether the device uses the 24-hour clock to display the match time.
 * @param visualCompletenessQueue [RunWhenReadyQueue] used to defer the work until the app is visually complete.
 * @param monotonicNowMs Returns the current time in milliseconds from a clock that never goes backwards. Only used to
 *   measure intervals.
 * @param wallClockNow Returns the current time, compared to the match kickoff times.
 * @param zoneId Returns the [ZoneId] used to display the match date and time.
 * @param locale Returns the [Locale] used to format the match date and time.
 * @param coroutineScope [CoroutineScope] used to schedule the background refresh and read the stored matches. It must
 *   run one task at a time so that the changes are applied in the order they happen. The matches are fetched in this
 *   scope but on [fetchDispatcher].
 * @param fetchDispatcher [CoroutineDispatcher] the matches are fetched on, so that the blocking network request does
 *   not hold up the work of [coroutineScope].
 */
class SportsWidgetRefreshMiddleware(
    private val merinoSportsUpdater: Lazy<MerinoSportsUpdater>,
    private val merinoMatchesStorage: Lazy<MerinoMatchesStorage>,
    private val merinoSportsUseCases: Lazy<MerinoSportsUseCases>,
    private val isOnline: () -> Boolean,
    private val fetchMinIntervalSeconds: () -> Int,
    private val livePollIntervalSeconds: () -> Int,
    private val is24HourFormat: () -> Boolean,
    private val visualCompletenessQueue: RunWhenReadyQueue,
    private val monotonicNowMs: () -> Long = SystemClock::elapsedRealtime,
    private val wallClockNow: () -> Instant = Instant::now,
    private val zoneId: () -> ZoneId = { ZoneId.systemDefault() },
    private val locale: () -> Locale = { Locale.getDefault() },
    private val coroutineScope: CoroutineScope = CoroutineScope(Dispatchers.IO.limitedParallelism(1)),
    private val fetchDispatcher: CoroutineDispatcher = Dispatchers.IO,
) : Middleware<AppState, AppAction> {

    private val logger = Logger("SportsWidgetRefreshMiddleware")

    private var storedMatchesJob: Job? = null

    @Volatile private var fetchMatchesJob: Job? = null

    @Volatile private var lastFetchAttemptMs: Long? = null

    private var livePollJob: Job? = null

    override fun invoke(
        store: Store<AppState, AppAction>,
        next: (AppAction) -> Unit,
        action: AppAction,
    ) {
        next(action)

        when (action) {
            is AppAction.AppLifecycleAction.StartAction ->
                visualCompletenessQueue.runIfReadyOrQueue { update(store, restartStoredMatches = true) }

            is SportsWidgetAction.VisibilityChanged -> {
                update(store)
                updateLivePolling(store)
            }

            is AppAction.BrowsingModeManagerModeChanged,
            is SportsWidgetAction.MatchCardsUpdated,
            is SportsWidgetAction.HomepageForegroundChanged -> updateLivePolling(store)

            is SportsWidgetAction.RefreshRequested,
            is SportsWidgetAction.FetchMatches -> fetchMatches(store)

            else -> Unit
        }
    }

    private fun update(store: Store<AppState, AppAction>, restartStoredMatches: Boolean = false) {
        val isActive = store.state.sportsWidgetState.isVisible

        coroutineScope.launch {
            if (isActive) {
                observeStoredMatches(store, restart = restartStoredMatches)
                try {
                    merinoSportsUpdater.value.startPeriodicWork()
                } catch (e: IllegalStateException) {
                    logger.error("Failed to start the sports widget background refresh", e)
                }
            } else {
                storedMatchesJob?.cancel()
                storedMatchesJob = null
                try {
                    merinoSportsUpdater.value.stopPeriodicWork()
                } catch (e: IllegalStateException) {
                    logger.error("Failed to stop the sports widget background refresh", e)
                }
            }
        }
    }

    /**
     * Restarts polling the matches if the widget is enabled and visible and the homepage is in the foreground in normal
     * browsing mode, and stops it otherwise.
     *
     * @param store [Store] the [SportsWidgetAction.FetchMatches] are dispatched to.
     */
    private fun updateLivePolling(store: Store<AppState, AppAction>) {
        coroutineScope.launch {
            livePollJob?.cancel()
            livePollJob =
                if (store.state.shouldPollMatches()) {
                    coroutineScope.launch { pollMatches(store) }
                } else {
                    null
                }
        }
    }

    private fun AppState.shouldPollMatches() =
        sportsWidgetState.let { it.isVisible && it.isHomepageInForeground } && !mode.isPrivate

    /**
     * Fetches the matches every poll interval, but no sooner than the fetch throttle allows, while a match is ongoing
     * or past its kickoff. Returns once there is no such match or upcoming kickoff.
     *
     * @param store [Store] the [SportsWidgetAction.FetchMatches] are dispatched to.
     */
    private suspend fun pollMatches(store: Store<AppState, AppAction>) {
        val startMs = monotonicNowMs()
        var lastPollMs: Long? = null

        while (true) {
            val gapMs = maxOf(livePollIntervalSeconds().coerceAtLeast(1), fetchMinIntervalSeconds()) * MILLIS_PER_SECOND
            val untilPollingNeededMs =
                untilPollingNeededMs(store.state.sportsWidgetState.matchCards.orEmpty()) ?: return
            if (untilPollingNeededMs > 0) {
                delay(minOf(untilPollingNeededMs, gapMs).milliseconds)
                continue
            }

            val lastMs = listOfNotNull(lastFetchAttemptMs, lastPollMs).maxOrNull() ?: startMs
            val untilNextPollMs = gapMs - (monotonicNowMs() - lastMs)
            if (untilNextPollMs > 0) {
                delay(untilNextPollMs.milliseconds)
                continue
            }

            lastPollMs = monotonicNowMs()
            if (isOnline()) {
                store.dispatch(SportsWidgetAction.FetchMatches)
            }
        }
    }

    /**
     * Returns the time in milliseconds until the matches need to be polled: 0 if a match is ongoing, the time until the
     * earliest kickoff of a scheduled match otherwise, or null if no match needs to be polled.
     */
    private fun untilPollingNeededMs(matchCards: List<MatchCard>): Long? {
        val matches = matchCards.flatMap { it.matches }
        if (matches.any { it.matchStatus.isOngoing() }) return 0L

        return matches
            .filter { it.matchStatus == MatchStatus.Scheduled }
            .mapNotNull { it.kickoff }
            .minOrNull()
            ?.let { Duration.between(wallClockNow(), it).toMillis() }
    }

    private fun MatchStatus.isOngoing() = isLive() || this == MatchStatus.Suspended || this == MatchStatus.Delayed

    private fun fetchMatches(store: Store<AppState, AppAction>) {
        val now = monotonicNowMs()

        when {
            !store.state.sportsWidgetState.isVisible ||
                fetchMatchesJob?.isActive == true ||
                lastFetchAttemptMs?.let { now - it < fetchMinIntervalSeconds() * MILLIS_PER_SECOND } == true -> return

            !isOnline() -> {
                store.dispatch(SportsWidgetAction.ErrorStateChanged(SportCardErrorState.ConnectionInterrupted))
                return
            }

            else -> {
                lastFetchAttemptMs = now
                fetchMatchesJob =
                    coroutineScope.launch(fetchDispatcher) {
                        refreshMatches(store)
                    }
            }
        }
    }

    @Suppress("TooGenericExceptionCaught")
    private suspend fun refreshMatches(store: Store<AppState, AppAction>) {
        try {
            if (merinoSportsUseCases.value.refreshMatches()) {
                if (store.state.sportsWidgetState.matchCards != null) {
                    store.dispatch(SportsWidgetAction.ErrorStateChanged(null))
                }
            } else {
                store.dispatch(SportsWidgetAction.ErrorStateChanged(SportCardErrorState.LoadFailed))
            }
        } catch (e: CancellationException) {
            store.dispatch(SportsWidgetAction.ErrorStateChanged(SportCardErrorState.LoadFailed))
            throw e
        } catch (e: Exception) {
            store.dispatch(SportsWidgetAction.ErrorStateChanged(SportCardErrorState.LoadFailed))
            logger.error("Failed to fetch the matches", e)
        }
    }

    /**
     * Observes the stored matches and dispatches them as the [MatchCard]s displayed in the sports widget.
     *
     * The stored matches are formatted again every time the app comes to the foreground, so that a change to the time
     * zone, locale or clock setting is shown.
     *
     * @param store [Store] the match cards are dispatched to.
     * @param restart Whether to restart the observation if it is already running, so that the stored matches are
     *   formatted again.
     */
    private fun observeStoredMatches(store: Store<AppState, AppAction>, restart: Boolean) {
        if (storedMatchesJob?.isActive == true && !restart) return

        storedMatchesJob?.cancel()
        storedMatchesJob = coroutineScope.launch {
            merinoMatchesStorage.value.matches
                .filterNotNull()
                .map { matches ->
                    matches.toMatchCards(zoneId = zoneId(), locale = locale(), is24HourFormat = is24HourFormat())
                }
                .distinctUntilChanged()
                .catch { e ->
                    store.dispatch(SportsWidgetAction.ErrorStateChanged(SportCardErrorState.LoadFailed))
                    logger.error("Failed to read the stored matches", e)
                }
                .collect { matchCards -> store.dispatch(SportsWidgetAction.MatchCardsUpdated(matchCards)) }
        }
    }
}
