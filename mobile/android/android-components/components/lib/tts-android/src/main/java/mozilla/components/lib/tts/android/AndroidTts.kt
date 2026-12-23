/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.content.Context
import android.speech.tts.TextToSpeech
import mozilla.components.concept.audiocache.AudioCache
import mozilla.components.concept.tts.TtsEngine
import mozilla.components.concept.tts.VoiceProvider

/**
 * The platform text-to-speech engine the user chose in the system settings.
 *
 * [engine] and [voiceProvider] share one binding to the platform engine, which is what makes a voice from
 * [voiceProvider] one that [engine] can read in. The binding is made on first use rather than here, and closing
 * [engine] shuts it down until either of them is used again, so one instance can be kept for the life of the app.
 * Cancel what is in flight on either of them before closing [engine], as [TtsEngine.close] asks.
 *
 * @param context Used to bind the engine. Only its application context is kept.
 * @param audioCache Where the synthesized audio files are written.
 */
class AndroidTts(context: Context, audioCache: AudioCache) {
    private val binding = context.applicationContext.let { app -> TtsBinding { onInit -> TextToSpeech(app, onInit) } }

    val engine: TtsEngine = AndroidTtsSpeechSynthesizer(binding, audioCache)

    val voiceProvider: VoiceProvider = AndroidVoiceProvider(binding)
}
