/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.tts.fake

import java.io.File
import java.io.IOException
import mozilla.components.concept.tts.TtsEngine
import mozilla.components.concept.tts.Voice

/**
 * A fake implementation of [TtsEngine] for use in tests.
 *
 * It never touches the speech engine, and it never writes a file either: it names one and records what it was asked to
 * say.
 *
 * @property maxInputLength The limit to report. Set it low to exercise a caller's chunking.
 * @property enginePackageName The engine to report.
 * @property failAtRequest The request to fail, counting from one, or `null` to fail none. A caller's handling of a
 *   chunk failing part way through an article cannot be exercised by an engine that fails from the start, because the
 *   article never gets going.
 * @property failWith What to fail that request with.
 * @property requests The text of every request, in the order it arrived.
 * @property files Every file it named, in the order it named them, so a test can name the ones a session left behind.
 * @property closed Whether [close] has been called.
 * @property voicesSet Every voice the engine was told to read with, in order.
 */
class FakeTtsEngine(
    override val maxInputLength: Int = 4000,
    private val enginePackageName: String = "com.example.tts",
    private val failAtRequest: Int? = null,
    private val failWith: Exception = IOException("The fake engine failed"),
) : TtsEngine {
    val requests = mutableListOf<String>()
    val files = mutableListOf<File>()
    var closed = false
    val voicesSet = mutableListOf<Voice>()

    override suspend fun synthesizeToFile(text: String): Result<File> {
        requests.add(text)
        if (requests.size == failAtRequest) {
            return Result.failure(failWith)
        }

        val named = File(File("/audio"), "${requests.size}.wav")
        files.add(named)

        return Result.success(named)
    }

    override suspend fun engineName(): String = enginePackageName

    override suspend fun setVoice(voice: Voice): Result<Unit> {
        voicesSet.add(voice)
        return Result.success(Unit)
    }

    override fun close() {
        closed = true
    }
}
