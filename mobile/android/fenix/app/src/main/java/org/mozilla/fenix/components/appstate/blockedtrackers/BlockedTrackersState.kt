/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.appstate.blockedtrackers

import mozilla.components.feature.protection.dashboard.TrackerCategory
import mozilla.components.feature.protection.dashboard.TrackersBlockedCategory

/**
 * The blocked tracker domains loaded for a dashboard category's details view.
 *
 * @property category The [TrackerCategory] these hosts belong to.
 * @property hosts The registrable domains blocked in this category, ordered by block count descending.
 */
data class TrackerCategoryHosts(
    val category: TrackerCategory,
    val hosts: List<String>,
)

/**
 * The current status of blocked trackers.
 *
 * @property trackersBlockedCount The all-time total number of trackers blocked.
 * @property trackersBlockedLast30Days The trackers blocked in the last 30 days, broken down by category.
 * @property earliestTrackingDate The earliest date for which we have information about blocked trackers as a Unix time
 *   stamp. May be `null` if this information is not available.
 * @property trackerCategoryHosts The blocked hosts for the currently opened dashboard category details, or `null` when
 *   none are loaded.
 */
data class BlockedTrackersState(
    val trackersBlockedCount: Int = 0,
    val trackersBlockedLast30Days: List<TrackersBlockedCategory> = emptyList(),
    val earliestTrackingDate: Long? = null,
    val trackerCategoryHosts: TrackerCategoryHosts? = null,
) {
    /** The total number of trackers blocked in the last 30 days across all categories. */
    val trackersBlockedLast30DaysCount: Int
        get() = trackersBlockedLast30Days.totalCount()
}

/** Returns the total number of blocked trackers across all categories in this list. */
fun List<TrackersBlockedCategory>.totalCount(): Int = sumOf { it.count }
