/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.audiocache.disk

import android.content.Context
import java.io.File
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mozilla.components.concept.audiocache.AudioCache

/**
 * An [AudioCache] that keeps the audio as files in one directory, which it owns: [clear] deletes the whole directory.
 *
 * Meant for a subdirectory of the app's **cache** directory, which the system may reclaim at any time, including during
 * playback. Files here must never be treated as durable.
 *
 * @param directoryProvider Supplies the directory to keep the audio in, such as a subdirectory of `Context.cacheDir`.
 *   It is only called on first use: resolving `Context.cacheDir` reads the disk, so doing it eagerly trips StrictMode
 *   on the main thread.
 * @param ioDispatcher The dispatcher the disk access runs on.
 */
class DiskAudioCache
internal constructor(
    directoryProvider: () -> File,
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) : AudioCache {

    constructor(context: Context) : this({ File(context.cacheDir, AUDIO_DIRECTORY) })

    private val directory: File by lazy(directoryProvider)

    override suspend fun create(key: String): File =
        withContext(ioDispatcher) {
            directory.mkdirs()
            File(directory, "$key.wav")
        }

    override suspend fun exists(file: File): Boolean = withContext(ioDispatcher) { file.isFile && file.length() > 0 }

    override suspend fun delete(file: File) {
        withContext(ioDispatcher) { file.delete() }
    }

    override suspend fun clear() {
        withContext(ioDispatcher) { directory.deleteRecursively() }
    }

    override suspend fun sizeBytes(): Long =
        withContext(ioDispatcher) { directory.walkTopDown().filter { it.isFile }.sumOf { it.length() } }

    private companion object {
        const val AUDIO_DIRECTORY = "listen-to-page"
    }
}
