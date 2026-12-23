/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.content.Context
import android.speech.tts.TextToSpeech
import androidx.test.core.app.ApplicationProvider
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowTextToSpeech

/**
 * A [TtsBinding] whose engines report [status] as they are built, and finish every request they are given. A real
 * engine does both by itself, which the shadow engine does not.
 */
internal fun bindingReporting(status: Int) = TtsBinding { onInit ->
    TextToSpeech(ApplicationProvider.getApplicationContext<Context>(), onInit).also {
        shadowOf(it).simulateSynthesizeToFileResult(TextToSpeech.SUCCESS)
        onInit.onInit(status)
    }
}

/** A [TtsBinding] whose engines report nothing until [reportBound] is called. */
internal fun bindingThatWaits() = TtsBinding { onInit ->
    TextToSpeech(ApplicationProvider.getApplicationContext<Context>(), onInit)
}

/** Has the engine built last report [status], as a real engine does once it has bound. */
internal fun reportBound(status: Int) =
    shadowOf(ShadowTextToSpeech.getLastTextToSpeechInstance()).onInitListener.onInit(status)
