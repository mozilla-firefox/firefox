/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.tts

/** A source of the voices a text-to-speech engine can speak in. */
interface VoiceProvider {
    /**
     * Lists the voices available from this provider.
     *
     * @param languageTag The language tag of the text to be spoken - check implementation details for format.
     * @return The voices, or an empty list when the engine has none for the language or failed to start.
     */
    suspend fun listVoices(languageTag: String): List<Voice>
}
