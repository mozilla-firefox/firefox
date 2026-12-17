/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.audiocache.fake

import java.io.File
import mozilla.components.concept.audiocache.AudioCache

/**
 * A fake implementation of [AudioCache] for use in tests.
 *
 * It names files without creating them, so nothing has to clean up after it. Having no disk to ask, it takes every file
 * it has not been told is gone to be present, and [reclaim] is how a test tells it otherwise. Clearing takes away every
 * file it has heard of, including ones written into the cache without [create], as the real cache does.
 *
 * @param directory The directory the files it names are in. The default does not exist, so a test whose code under test
 *   writes to the files has to pass a real directory, such as the root of a `TemporaryFolder`.
 * @property heldBytes What [sizeBytes] reports.
 */
class FakeAudioCache(
    private val directory: File = File("/audio"),
    var heldBytes: Long? = null,
) : AudioCache {
    private val _created = mutableListOf<String>()
    private val _deleted = mutableListOf<File>()
    private val known = mutableSetOf<File>()
    private val missing = mutableSetOf<File>()

    /** The key of every file it was asked to create, in order. */
    val created: List<String>
        get() = _created

    /** Every file it was asked to delete, in order. */
    val deleted: List<File>
        get() = _deleted

    /** How many times [clear] has been called. */
    var cleared = 0
        private set

    override suspend fun create(key: String): File {
        _created.add(key)
        return File(directory, "$key.wav").also {
            known.add(it)
            missing.remove(it)
        }
    }

    override suspend fun exists(file: File): Boolean {
        known.add(file)
        return file !in missing
    }

    override suspend fun delete(file: File) {
        _deleted.add(file)
        reclaim(file)
    }

    override suspend fun clear() {
        cleared++
        reclaimEverything()
    }

    override suspend fun sizeBytes(): Long? = heldBytes

    /** Takes [files] away without recording a deletion, as the system reclaiming the cache directory does. */
    fun reclaim(vararg files: File) {
        known.addAll(files)
        missing.addAll(files)
    }

    /** Takes away every file this has heard of, as the system emptying the cache directory does. */
    fun reclaimEverything() {
        missing.addAll(known)
    }
}
