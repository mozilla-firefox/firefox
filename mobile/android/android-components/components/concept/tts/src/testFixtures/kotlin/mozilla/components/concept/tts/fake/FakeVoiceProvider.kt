/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.tts.fake

import java.util.Locale
import mozilla.components.concept.tts.Voice
import mozilla.components.concept.tts.VoiceProvider

/**
 * A fake implementation of [VoiceProvider] for use in tests.
 *
 * It returns [voices] for every language tag rather than filtering them, so a test states exactly what the caller gets.
 * Set it empty to exercise a caller's handling of a language with no voices.
 *
 * @property voices The voices to return. Change it between calls to stand in for voices being installed or removed.
 */
class FakeVoiceProvider(var voices: List<Voice> = listOf(Voice(id = "voice-1", locale = Locale.US))) : VoiceProvider {
    private val _requests = mutableListOf<String>()

    /** The language tag of every lookup, in order. */
    val requests: List<String>
        get() = _requests

    override suspend fun listVoices(languageTag: String): List<Voice> {
        _requests.add(languageTag)
        return voices
    }
}
