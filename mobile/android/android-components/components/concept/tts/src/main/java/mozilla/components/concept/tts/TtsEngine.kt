/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.tts

import java.io.File

/** Turns text into speech audio. */
interface TtsEngine {
    /** Synthesizes [text], if successful returns the audio file, if failed returns Result.failure. */
    suspend fun synthesizeToFile(text: String): Result<File>
}
