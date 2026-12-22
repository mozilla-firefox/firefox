/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.engine.content.blocking

/**
 * Represents a blocked tracker host from the tracking protection database, aggregated over a date range.
 *
 * @property host the registrable domain (or hostname) of the blocked tracker.
 * @property type the tracker type ID.
 * @property count the number of times this host was blocked for this type in the requested date range.
 */
data class BlockedTrackerHost(
    val host: String,
    @param:TrackingProtectionEvent.Companion.BlockedEventType val type: Int,
    val count: Int,
)
