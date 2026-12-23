/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.tts.android

import android.speech.tts.TextToSpeech
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Deferred

/**
 * One binding to the platform engine at a time, made on first use and made again after [close].
 *
 * Shutting a [TextToSpeech] down is terminal, so an engine that is closed at the end of every session needs a new
 * binding for the next one. Building it here rather than in the caller is what lets callers that only know the concept
 * types close the engine and use it again.
 *
 * @param bind Builds a platform engine that reports to the given listener once it has bound.
 */
internal class TtsBinding(private val bind: (TextToSpeech.OnInitListener) -> TextToSpeech) {

    /**
     * @property tts The platform engine.
     * @property started Completed with the status [tts] reports to its `OnInitListener`. The engine binds
     *   asynchronously and fails every request made before it has, so each request waits for this.
     */
    class Bound(val tts: TextToSpeech, val started: Deferred<Int>)

    private var current: Bound? = null

    /** The current binding, made now if there is none. Binding is IPC, so call this off the main thread. */
    @Synchronized
    fun get(): Bound =
        current
            ?: run {
                // Created before the engine because TextToSpeech reports a failure to bind from inside its constructor.
                val started = CompletableDeferred<Int>()
                Bound(bind { status -> started.complete(status) }, started).also { current = it }
            }

    /** Shuts the current binding down, if there is one, so that the next [get] makes a new one. */
    @Synchronized
    fun close() {
        current?.tts?.run {
            stop()
            shutdown()
        }
        current = null
    }
}
