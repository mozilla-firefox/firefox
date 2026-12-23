/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.speech.tts.TextToSpeech
import android.speech.tts.Voice as TtsVoice
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.runTest
import mozilla.components.concept.audiocache.fake.FakeAudioCache
import mozilla.components.concept.tts.Voice
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowTextToSpeech

@RunWith(AndroidJUnit4::class)
class AndroidTtsSpeechSynthesizerTest {

    @get:Rule val temporaryFolder = TemporaryFolder()

    @After
    fun tearDown() {
        ShadowTextToSpeech.reset()
    }

    @Test
    fun `test that a voice the engine has is the one it reads with`() = runTest {
        installVoice("en-us-gonzo", Locale.US)
        val synthesizer = synthesizerWith(TextToSpeech.SUCCESS)

        val result = synthesizer.setVoice(Voice("en-us-gonzo", Locale.US))

        assertTrue(result.isSuccess)
        assertEquals("en-us-gonzo", engineShadow().currentVoice.name)
    }

    // The platform lookup finds nothing rather than failing, so without the explicit failure the engine would go on
    // reading in the voice it already had and the caller would never learn that the one it asked for was gone.
    @Test
    fun `test that a voice the engine does not have fails and leaves the one it is reading with alone`() = runTest {
        installVoice("en-us-gonzo", Locale.US)
        val synthesizer = synthesizerWith(TextToSpeech.SUCCESS)
        synthesizer.setVoice(Voice("en-us-gonzo", Locale.US))

        val result = synthesizer.setVoice(Voice("en-us-uninstalled", Locale.US))

        assertEquals("en-us-uninstalled", (result.exceptionOrNull() as VoiceNotAvailableException).voiceId)
        assertEquals("en-us-gonzo", engineShadow().currentVoice.name)
    }

    @Test
    fun `test that setting a voice on an engine that fails to start fails with its status`() = runTest {
        installVoice("en-us-gonzo", Locale.US)

        val result = synthesizerWith(TextToSpeech.ERROR).setVoice(Voice("en-us-gonzo", Locale.US))

        assertEquals(TextToSpeech.ERROR, (result.exceptionOrNull() as SpeechSynthesisException).errorCode)
    }

    // An engine is closed at the end of every session, and the next session reads with the same one.
    @Test
    fun `test that a closed engine is shut down and reads again with a new binding when it is next used`() = runTest {
        val synthesizer = synthesizerWith(TextToSpeech.SUCCESS)
        assertTrue(synthesizer.synthesizeToFile("Before closing.").isSuccess)
        val closed = ShadowTextToSpeech.getLastTextToSpeechInstance()

        synthesizer.close()
        val file = synthesizer.synthesizeToFile("After closing.").getOrThrow()

        assertTrue(shadowOf(closed).isShutdown)
        assertNotSame(closed, ShadowTextToSpeech.getLastTextToSpeechInstance())
        assertEquals("After closing.", file.readText().trim())
    }

    private fun synthesizerWith(engineStatus: Int) =
        AndroidTtsSpeechSynthesizer(
            binding = bindingReporting(engineStatus),
            audioCache = FakeAudioCache(directory = temporaryFolder.root),
            ioDispatcher = Dispatchers.Unconfined,
        )

    private fun engineShadow(): ShadowTextToSpeech = shadowOf(ShadowTextToSpeech.getLastTextToSpeechInstance())

    private fun installVoice(name: String, locale: Locale) =
        ShadowTextToSpeech.addVoice(
            TtsVoice(name, locale, TtsVoice.QUALITY_NORMAL, TtsVoice.LATENCY_NORMAL, false, emptySet())
        )
}
