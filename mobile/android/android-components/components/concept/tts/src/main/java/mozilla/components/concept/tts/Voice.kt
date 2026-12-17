/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.tts

import java.util.Locale

/**
 * Metadata defining a TTS voice.
 *
 * @property id The engine's own name for the voice.
 * @property locale The language and region the voice speaks.
 */
data class Voice(val id: String, val locale: Locale) {
    /** The voice as the user reads it, for example "English (United Kingdom)". */
    val displayName: String
        get() = locale.displayName
}
