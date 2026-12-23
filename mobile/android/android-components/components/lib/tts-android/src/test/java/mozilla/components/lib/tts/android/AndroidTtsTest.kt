/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.concept.audiocache.fake.FakeAudioCache
import org.junit.After
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.shadows.ShadowTextToSpeech

@RunWith(AndroidJUnit4::class)
class AndroidTtsTest {

    @After
    fun tearDown() {
        ShadowTextToSpeech.reset()
    }

    // It is kept for the life of the app, so building it must not bind the engine, which is IPC.
    @Test
    fun `test that building it binds nothing`() {
        AndroidTts(ApplicationProvider.getApplicationContext<Context>(), FakeAudioCache())

        assertNull(ShadowTextToSpeech.getLastTextToSpeechInstance())
    }
}
