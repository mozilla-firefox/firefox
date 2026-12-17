/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.ttsplayback

/** The current state of the player. */
enum class PlaybackState {
    Idle,
    Buffering,
    Playing,
    Paused,
    Ended,
    Failed,
}
