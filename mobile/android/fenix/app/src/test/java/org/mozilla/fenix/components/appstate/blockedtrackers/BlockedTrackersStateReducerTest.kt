/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.appstate.blockedtrackers

import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Test
import org.mozilla.fenix.R
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.ClearTrackerCategoryHosts
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.UpdateEarliestTrackingDate
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.UpdateTrackerCategoryHosts
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.UpdateTrackersBlockedCount
import org.mozilla.fenix.components.appstate.AppAction.BlockedTrackersAction.UpdateTrackersBlockedLast30Days
import org.mozilla.fenix.components.appstate.AppState

class BlockedTrackersStateReducerTest {
    @Test
    fun `WHEN the total number of blocked trackers is updated THEN update the state`() {
        val initialState = AppState()
        val newBlockedTrackersTotal = 53

        val updatedState =
            BlockedTrackersStateReducer.reduce(initialState, UpdateTrackersBlockedCount(newBlockedTrackersTotal))

        assertEquals(
            BlockedTrackersState(trackersBlockedCount = newBlockedTrackersTotal),
            updatedState.blockedTrackersState,
        )
    }

    @Test
    fun `WHEN the number of trackers blocked in the last 30 days is updated THEN update the state`() {
        val initialState = AppState()
        val newTrackersBlocked: List<TrackersBlockedCategory> =
            listOf(
                TrackersBlockedCategory(
                    iconsR.drawable.mozac_ic_cookies_24,
                    R.plurals.trackers_blocked_panel_num_cross_site_cookies,
                    2,
                    TrackerCategory.CROSS_SITE_COOKIES,
                ),
                TrackersBlockedCategory(
                    iconsR.drawable.mozac_ic_image_24,
                    R.plurals.trackers_blocked_panel_num_trackers_2,
                    5,
                    TrackerCategory.TRACKING_CONTENT,
                ),
            )

        val updatedState =
            BlockedTrackersStateReducer.reduce(initialState, UpdateTrackersBlockedLast30Days(newTrackersBlocked))

        assertEquals(
            BlockedTrackersState(trackersBlockedLast30Days = newTrackersBlocked),
            updatedState.blockedTrackersState,
        )
        assertEquals(7, updatedState.blockedTrackersState.trackersBlockedLast30DaysCount)
    }

    @Test
    fun `WHEN the earliest date from when we have tracking information is updated THEN update the state`() {
        val initialState = AppState()
        val newDate = 7L

        val updatedState = BlockedTrackersStateReducer.reduce(initialState, UpdateEarliestTrackingDate(newDate))

        assertEquals(
            BlockedTrackersState(earliestTrackingDate = newDate),
            updatedState.blockedTrackersState,
        )
    }

    @Test
    fun `WHEN tracker category hosts are updated THEN update the state`() {
        val initialState = AppState()
        val hosts =
            TrackerCategoryHosts(
                category = TrackerCategory.CROSS_SITE_COOKIES,
                hosts = listOf("doubleclick.net", "facebook.net"),
            )

        val updatedState = BlockedTrackersStateReducer.reduce(initialState, UpdateTrackerCategoryHosts(hosts))

        assertEquals(
            BlockedTrackersState(trackerCategoryHosts = hosts),
            updatedState.blockedTrackersState,
        )
    }

    @Test
    fun `WHEN tracker category hosts are cleared THEN set them to null`() {
        val initialState =
            AppState(
                blockedTrackersState =
                    BlockedTrackersState(
                        trackerCategoryHosts =
                            TrackerCategoryHosts(
                                category = TrackerCategory.TRACKING_CONTENT,
                                hosts = listOf("tracker.example"),
                            )
                    )
            )

        val updatedState = BlockedTrackersStateReducer.reduce(initialState, ClearTrackerCategoryHosts)

        assertEquals(
            BlockedTrackersState(trackerCategoryHosts = null),
            updatedState.blockedTrackersState,
        )
    }
}
