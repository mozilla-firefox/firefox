/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.downloads.fake

import java.io.ByteArrayOutputStream
import java.io.OutputStream
import mozilla.components.browser.state.state.content.DownloadState
import mozilla.components.feature.downloads.filewriter.DownloadFileWriter

class FakeDownloadFileWriter(
    private val executeBlock: Boolean = false,
    private val writtenFileName: String? = null,
) : DownloadFileWriter {
    var lastAppend: Boolean? = null
    var useFileStreamCount = 0
    var finishedCount = 0
    val publishedCalls = mutableListOf<Int>()

    override fun useFileStream(
        download: DownloadState,
        append: Boolean,
        shouldUseScopedStorage: Boolean,
        onUpdateState: (DownloadState) -> Unit,
        block: (OutputStream) -> Unit,
    ) {
        lastAppend = append
        useFileStreamCount++
        writtenFileName?.let { onUpdateState(download.copy(fileName = it)) }
        val call = useFileStreamCount
        try {
            if (executeBlock) {
                block(ByteArrayOutputStream())
            }
        } finally {
            finishedCount++
        }
        publishedCalls.add(call)
    }
}
