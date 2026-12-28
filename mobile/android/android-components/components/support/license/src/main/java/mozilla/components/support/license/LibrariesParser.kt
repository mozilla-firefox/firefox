/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.license

import java.util.Locale

/**
 * Parses the "oss-licenses-plugin" raw resources into a sorted, de-duplicated list of libraries.
 *
 * [licensesData] is the binary concatenation of every license text; [metadataLines] holds one entry per line formatted
 * "[start_offset]:[length] [name]" pointing into that blob. Lines that don't match this format or point out of bounds
 * are skipped rather than throwing.
 *
 * See https://github.com/google/play-services-plugins/tree/main/oss-licenses-plugin
 */
internal fun parseLibraries(
    licensesData: ByteArray,
    metadataLines: List<String>,
): List<LibraryItem> =
    metadataLines
        .mapNotNull { line -> parseLibraryLine(licensesData, line) }
        .distinctBy { it.name.lowercase(Locale.ROOT) }
        .sortedBy { it.name.lowercase(Locale.ROOT) }

private fun parseLibraryLine(licensesData: ByteArray, line: String): LibraryItem? {
    val (section, name) = line.split(" ", limit = 2).takeIf { it.size == 2 } ?: return null
    if (name.isBlank()) return null
    val (startText, lengthText) = section.split(":", limit = 2).takeIf { it.size == 2 } ?: return null
    val startOffset = startText.toIntOrNull() ?: return null
    val length = lengthText.toIntOrNull() ?: return null
    if (startOffset < 0 || length < 0 || startOffset.toLong() + length > licensesData.size) {
        return null
    }
    val licenseText = licensesData.sliceArray(startOffset until startOffset + length).toString(Charsets.UTF_8)
    return LibraryItem(name, licenseText)
}

internal class LibraryItem(val name: String, val license: String) {
    override fun toString(): String {
        return name
    }
}
