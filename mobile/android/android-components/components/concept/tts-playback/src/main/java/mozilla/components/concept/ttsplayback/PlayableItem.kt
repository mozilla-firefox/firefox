/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.ttsplayback

import java.io.File
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds

/**
 * One piece of synthesized audio in a playlist.
 *
 * @property id Identifies the item in the player's reports and in commands for it.
 * @property file Where the audio is.
 * @property duration How long the audio lasts, or `null` when it was not measured and the player has to find out.
 * @property positionToPlay How many milliseconds into this item's own audio to start playing.
 */
data class PlayableItem(
    val id: PlayableItemId,
    val file: File,
    val duration: Duration? = null,
    val positionToPlay: Duration = 0.milliseconds,
) {
    init {
        require(duration == null || duration >= 0.milliseconds) { "durationMs cannot be negative, was $duration" }
        require(positionToPlay >= 0.milliseconds) { "positionToPlayMs cannot be negative, was $positionToPlay" }
        require(duration == null || positionToPlay <= duration) {
            "positionToPlayMs $positionToPlay is past the end of the item, which lasts $duration"
        }
    }
}

/** @property value The identifier, unique within one playlist. */
@JvmInline value class PlayableItemId(val value: String)
