/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.ttsplayback

import kotlin.time.Duration

/**
 * Something the player did with one [PlayableItem]. For each item, it is expected that [ItemStarted] comes first and
 * [ItemEnded] or [ItemFailed] comes last, with any number of [ItemPositionUpdated] in between.
 *
 * @property id The [PlayableItem.id] of the item the report is about.
 */
sealed interface PlaybackReport {
    val id: PlayableItemId

    /** The item began playing. */
    data class ItemStarted(override val id: PlayableItemId) : PlaybackReport

    /**
     * The item played on to [positionMs].
     *
     * @property positionMs How far into the item's audio playback is, measured from the start of the item.
     */
    data class ItemPositionUpdated(override val id: PlayableItemId, val position: Duration) : PlaybackReport

    /** The item played to its end. */
    data class ItemEnded(override val id: PlayableItemId) : PlaybackReport

    /** The item could not be played, for example because its file was reclaimed or could not be decoded. */
    data class ItemFailed(override val id: PlayableItemId, val error: PlaybackError) : PlaybackReport

    /** The reason why item failed */
    sealed class PlaybackError
}
