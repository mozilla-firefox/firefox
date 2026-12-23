/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.speech.tts.TextToSpeech
import android.speech.tts.Voice as TtsVoice
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.Locale
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runTest
import mozilla.components.concept.tts.Voice
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.shadows.ShadowTextToSpeech

// There is no Locale constant for it, and it is the third English region the tests need.
private val AUSTRALIA: Locale = Locale.forLanguageTag("en-AU")

private const val NOT_INSTALLED = TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED

@RunWith(AndroidJUnit4::class)
class AndroidVoiceProviderTest {

    private val provider = providerWith(bindingReporting(TextToSpeech.SUCCESS))

    @After
    fun tearDown() {
        ShadowTextToSpeech.reset()
    }

    // The engine reports no voices at all until it has finished binding, and reports them as an empty list rather
    // than as a failure. Without the wait the lookup returns nothing for a language the engine does have voices for,
    // which reaches the user as a language it has no voice for.
    @Test
    fun `test that the lookup waits for the engine to finish binding`() = runTest {
        installVoice("en-us-gonzo", Locale.US)
        val provider = providerWith(bindingThatWaits())

        val voices = async(start = CoroutineStart.UNDISPATCHED) { provider.listVoices("en-US") }

        assertTrue(voices.isActive)

        reportBound(TextToSpeech.SUCCESS)

        assertEquals(listOf("en-us-gonzo"), voices.await().map { it.id })
    }

    @Test
    fun `test that an engine that fails to start offers no voices`() = runTest {
        installVoice("en-us-gonzo", Locale.US)

        assertEquals(emptyList<Voice>(), providerWith(bindingReporting(TextToSpeech.ERROR)).listVoices("en-US"))
    }

    @Test
    fun `test that only the installed voices that need no network connection are offered`() = runTest {
        installVoice("en-us-offline", Locale.US)
        installVoice("en-gb-network", Locale.UK, requiresNetwork = true)
        installVoice("en-au-absent", AUSTRALIA, features = setOf(NOT_INSTALLED))

        assertEquals(listOf("en-us-offline"), provider.listVoices("en-US").map { it.id })
    }

    @Test
    fun `test that every region of the article language is offered and no other language is`() = runTest {
        installVoice("en-us-gonzo", Locale.US)
        installVoice("en-gb-gonzo", Locale.UK)
        installVoice("en-au-gonzo", AUSTRALIA)
        installVoice("de-de-gonzo", Locale.GERMANY)

        val voices = provider.listVoices("en-US")

        assertEquals(setOf(Locale.US, Locale.UK, AUSTRALIA), voices.map { it.locale }.toSet())
    }

    // The reader of an American page may well want to hear it in a British accent, so the region of the article
    // language narrows nothing: it is the language alone that decides which voices are offered.
    @Test
    fun `test that the region of the article language does not narrow the list`() = runTest {
        installVoice("en-gb-gonzo", Locale.UK)
        installVoice("en-us-gonzo", Locale.US)

        assertEquals(setOf(Locale.UK, Locale.US), provider.listVoices("en-GB").map { it.locale }.toSet())
    }

    @Test
    fun `test that another region of the same language is used when the exact region has none`() = runTest {
        installVoice("en-us-gonzo", Locale.US)

        assertEquals(listOf(Voice(id = "en-us-gonzo", locale = Locale.US)), provider.listVoices("en-GB"))
    }

    // The engines ship several near-identical voices per region, which would otherwise fill the list with rows the
    // user cannot tell apart, because a row is named after its region.
    @Test
    fun `test that a region is offered only by its best voice`() = runTest {
        installVoice("en-us-poor", Locale.US, quality = TtsVoice.QUALITY_LOW)
        installVoice("en-us-good", Locale.US, quality = TtsVoice.QUALITY_HIGH)
        installVoice("en-gb-good", Locale.UK, quality = TtsVoice.QUALITY_HIGH)

        assertEquals(
            listOf(Voice("en-gb-good", Locale.UK), Voice("en-us-good", Locale.US)),
            provider.listVoices("en-US"),
        )
    }

    @Test
    fun `test that a language with no offline voice is offered nothing`() = runTest {
        installVoice("de-de-gonzo", Locale.GERMANY)

        assertEquals(emptyList<Voice>(), provider.listVoices("ja-JP"))
    }

    @Test
    fun `test that an engine with no voices at all offers nothing`() = runTest {
        assertEquals(emptyList<Voice>(), provider.listVoices("en-US"))
    }

    @Test
    fun `test that a malformed language tag is offered nothing rather than throwing`() = runTest {
        installVoice("en-us-gonzo", Locale.US)

        assertEquals(emptyList<Voice>(), provider.listVoices("not a language tag"))
    }

    @Test
    fun `test that an empty language tag is offered nothing rather than throwing`() = runTest {
        installVoice("en-us-gonzo", Locale.US)

        assertEquals(emptyList<Voice>(), provider.listVoices(""))
    }

    // Each region is offered by one voice, so the ranking decides the order the regions come out in.
    @Test
    fun `test that regions are ranked by quality first and then by latency`() = runTest {
        installVoice("normal-fast", Locale.US, quality = TtsVoice.QUALITY_NORMAL, latency = TtsVoice.LATENCY_LOW)
        installVoice("high-slow", Locale.UK, quality = TtsVoice.QUALITY_HIGH, latency = TtsVoice.LATENCY_HIGH)
        installVoice("high-fast", Locale.CANADA, quality = TtsVoice.QUALITY_HIGH, latency = TtsVoice.LATENCY_LOW)
        installVoice("low-fast", AUSTRALIA, quality = TtsVoice.QUALITY_LOW, latency = TtsVoice.LATENCY_VERY_LOW)

        assertEquals(
            listOf("high-fast", "high-slow", "normal-fast", "low-fast"),
            provider.listVoices("en-US").map { it.id },
        )
    }

    @Test
    fun `test that a region whose voices are of equal quality and latency is offered by the first by name`() = runTest {
        installVoice("en-us-zeta", Locale.US)
        installVoice("en-us-alpha", Locale.US)

        assertEquals(listOf(Voice("en-us-alpha", Locale.US)), provider.listVoices("en-US"))
    }

    @Test
    fun `test that regions whose voices are of equal quality and latency are ranked by name`() = runTest {
        installVoice("en-us-zeta", Locale.US)
        installVoice("en-gb-alpha", Locale.UK)

        assertEquals(
            listOf(Voice("en-gb-alpha", Locale.UK), Voice("en-us-zeta", Locale.US)),
            provider.listVoices("en-US"),
        )
    }

    @Test
    fun `test that voices named in three-letter codes are offered under their two-letter locale`() = runTest {
        installVoice("eng-usa", alpha3Locale("eng", "USA", "default"))
        installVoice("eng-gbr", alpha3Locale("eng", "GBR", "default"))
        installVoice("spa-mex", alpha3Locale("spa", "MEX", "default"))

        assertEquals(
            listOf(Voice("eng-gbr", Locale.UK), Voice("eng-usa", Locale.US)),
            provider.listVoices("en-US"),
        )
    }

    @Test
    fun `test that voices in three-letter codes that differ only by variant are offered as one region`() = runTest {
        installVoice("por-bra-f00", alpha3Locale("por", "BRA", "f00"), quality = TtsVoice.QUALITY_HIGH)
        installVoice("por-bra-default", alpha3Locale("por", "BRA", "default"))

        assertEquals(listOf(Voice("por-bra-f00", Locale.forLanguageTag("pt-BR"))), provider.listVoices("pt-PT"))
    }

    @Test
    fun `test that a locale already in two-letter codes is left as it is`() {
        assertEquals(Locale.US, Locale.US.normalized())
    }

    // The deprecated constructor is the only way to build this, as Locale.Builder rejects three-letter regions.
    @Suppress("DEPRECATION")
    private fun alpha3Locale(language: String, region: String, variant: String) = Locale(language, region, variant)

    private fun providerWith(binding: TtsBinding) = AndroidVoiceProvider(binding, ioDispatcher = Dispatchers.Unconfined)

    private fun installVoice(
        name: String,
        locale: Locale,
        quality: Int = TtsVoice.QUALITY_NORMAL,
        latency: Int = TtsVoice.LATENCY_NORMAL,
        requiresNetwork: Boolean = false,
        features: Set<String> = emptySet(),
    ) = ShadowTextToSpeech.addVoice(TtsVoice(name, locale, quality, latency, requiresNetwork, features))
}
