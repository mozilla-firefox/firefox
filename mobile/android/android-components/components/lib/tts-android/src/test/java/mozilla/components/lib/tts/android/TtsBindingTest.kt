/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.content.Context
import android.speech.tts.TextToSpeech
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowTextToSpeech

@RunWith(AndroidJUnit4::class)
class TtsBindingTest {

    private val built = mutableListOf<TextToSpeech>()

    private val binding = TtsBinding { onInit ->
        TextToSpeech(ApplicationProvider.getApplicationContext<Context>(), onInit).also { built.add(it) }
    }

    @After
    fun tearDown() {
        ShadowTextToSpeech.reset()
    }

    // Binding is IPC, and the holder is built wherever the app builds its components, which is often the main thread.
    @Test
    fun `test that nothing is bound until it is first used`() {
        assertEquals(emptyList<TextToSpeech>(), built)
    }

    @Test
    fun `test that every use until it is closed shares one binding`() {
        val first = binding.get()

        assertSame(first, binding.get())
        assertEquals(1, built.size)
    }

    @Test
    fun `test that closing shuts the engine down and the next use binds a new one`() {
        val closed = binding.get().tts

        binding.close()
        val next = binding.get().tts

        assertTrue(shadowOf(closed).isShutdown)
        assertNotSame(closed, next)
        assertEquals(listOf(closed, next), built)
    }

    @Test
    fun `test that closing with nothing bound binds nothing`() {
        binding.close()

        assertEquals(emptyList<TextToSpeech>(), built)
    }

    // The platform engine reports a failure to bind from inside its own constructor, before it has returned.
    @Test
    fun `test that a status reported while the engine is being built is the one waited for`() = runTest {
        val binding = bindingReporting(TextToSpeech.ERROR)

        assertEquals(TextToSpeech.ERROR, binding.get().started.await())
    }
}
