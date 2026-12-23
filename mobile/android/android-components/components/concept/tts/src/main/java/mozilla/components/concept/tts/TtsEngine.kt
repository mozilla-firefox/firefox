/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.tts

import java.io.File

/** Turns text into speech audio. */
interface TtsEngine {
    val maxInputLength: Int

    /** The name of the engine that synthesizes. It may connect to the engine first, so it can suspend. */
    suspend fun engineName(): String

    /** Synthesizes [text], if successful returns the audio file, if failed returns Result.failure. */
    suspend fun synthesizeToFile(text: String): Result<File>

    /**
     * Reads everything synthesized from here on in [voice], which has to be one [VoiceProvider.listVoices] returned.
     *
     * @return A failure when the engine cannot read in [voice].
     */
    suspend fun setVoice(voice: Voice): Result<Unit>

    /** Releases resources the engine holds, such as an IPC or file handles. */
    fun close()
}
