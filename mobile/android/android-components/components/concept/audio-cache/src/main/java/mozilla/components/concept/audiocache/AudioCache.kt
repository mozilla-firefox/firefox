/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.audiocache

import java.io.File

/**
 * Where synthesized audio is kept while it is being played.
 *
 * Files handed out by a cache are not durable: an implementation may keep them somewhere the system reclaims at any
 * time, including during playback, so callers check [exists] before reusing one.
 */
interface AudioCache {
    /**
     * Returns an empty file for [key] for the engine to write audio into.
     *
     * @param key Unique name for the audio, such as the id of the utterance it is synthesized from.
     */
    suspend fun create(key: String): File

    /** Whether [file] is still on disk with audio in it. */
    suspend fun exists(file: File): Boolean

    /** Deletes [file] if it is still there. */
    suspend fun delete(file: File)

    /** Deletes everything this cache holds. */
    suspend fun clear()

    /** How much disk the audio in this cache takes, or `null` when it cannot tell. */
    suspend fun sizeBytes(): Long? = null
}
