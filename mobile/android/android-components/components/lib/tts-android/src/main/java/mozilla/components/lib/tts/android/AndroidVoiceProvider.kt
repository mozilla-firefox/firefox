/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.speech.tts.TextToSpeech
import android.speech.tts.Voice as TtsVoice
import java.util.Locale
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mozilla.components.concept.tts.Voice
import mozilla.components.concept.tts.VoiceProvider

/**
 * [VoiceProvider] that offers the offline voices of the platform [TextToSpeech] engine for a language, one per region
 * and best first.
 *
 * @param binding The platform engine, shared with the synthesizer so that the voices offered are ones it can read in.
 *   The engine reports no voices until it has bound, so each lookup waits for it to.
 * @param ioDispatcher The dispatcher the lookup runs on.
 */
internal class AndroidVoiceProvider(
    private val binding: TtsBinding,
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) : VoiceProvider {
    override suspend fun listVoices(languageTag: String): List<Voice> =
        offerableVoices(getAvailableOfflineVoices(), languageTag)

    // A voice is offline when it both does not require a network connection and is already installed. Asking the
    // engine for its voices is a call into another process, so it runs off the caller's thread.
    private suspend fun getAvailableOfflineVoices(): List<TtsVoice> {
        val bound = withContext(ioDispatcher) { binding.get() }
        if (bound.started.await() != TextToSpeech.SUCCESS) {
            return emptyList()
        }

        return withContext(ioDispatcher) {
            runCatching { bound.tts.voices.orEmpty().filter { it.isAvailableOffline() } }.getOrDefault(emptyList())
        }
    }

    private fun TtsVoice.isAvailableOffline() =
        !isNetworkConnectionRequired && features.orEmpty().none { it == TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED }
}

/*
 * Rank voices by quality first, then latency. Voices with same quality and latency are ranked by name as
 * the Tie break.
 */
private val voiceRanking: Comparator<TtsVoice> =
    compareByDescending<TtsVoice> { it.quality }.thenBy { it.latency }.thenBy { it.name }

private fun offerableVoices(offlineVoices: List<TtsVoice>, languageTag: String): List<Voice> {
    val localeByVoice = offlineVoices.associateWith { it.locale.normalized() }

    // Matched on a language range rather than by comparing the language strings, so that a tag too malformed to
    // parse is a language nothing matches instead of a parse failure.
    val ranges = languageRangeOrNull(Locale.forLanguageTag(languageTag).language) ?: return emptyList()
    val regions = Locale.filter(ranges, localeByVoice.values.toList()).toSet()

    return localeByVoice
        .filterValues { it in regions }
        .keys
        .sortedWith(voiceRanking)
        // The engines ship several near-identical voices per region, which would fill the list with rows the user
        // cannot tell apart, so each region is offered only by its best.
        .distinctBy { localeByVoice.getValue(it) }
        .map { Voice(id = it.name, locale = localeByVoice.getValue(it)) }
}

private fun languageRangeOrNull(language: String) = runCatching { Locale.LanguageRange.parse(language) }.getOrNull()

private val alpha3Languages: Map<String, String> by lazy {
    Locale.getISOLanguages().associateByNotNull { runCatching { Locale.forLanguageTag(it).isO3Language }.getOrNull() }
}

private val alpha3Regions: Map<String, String> by lazy {
    Locale.getISOCountries().associateByNotNull {
        runCatching { Locale.forLanguageTag("und-$it").isO3Country }.getOrNull()
    }
}

private inline fun Array<String>.associateByNotNull(key: (String) -> String?): Map<String, String> =
    mapNotNull { value ->
        key(value)?.takeIf { it.isNotEmpty() }?.let { it to value }
    }
    .toMap()

/**
 * Some engines, Samsung's among them, name the locale of a voice in three-letter codes and append the voice to it as a
 * variant, as in `spa_MEX_default`. Nothing matches those against a language tag, so they are rewritten to the
 * two-letter language and region the rest of the platform uses, dropping the variant.
 */
internal fun Locale.normalized(): Locale {
    val language = alpha3Languages[language] ?: language
    val region = alpha3Regions[country] ?: country
    if (language == this.language && region == country) {
        return this
    }

    return runCatching { Locale.Builder().setLanguage(language).setRegion(region).build() }.getOrDefault(this)
}
