/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.downloads.filewriter

import android.annotation.SuppressLint
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.database.MatrixCursor
import android.os.Bundle
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.io.IOException
import java.io.OutputStream
import junit.framework.TestCase.assertEquals
import mozilla.components.browser.state.state.content.DownloadState
import mozilla.components.support.test.any
import mozilla.components.support.test.eq
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.support.utils.FakeDownloadFileUtils
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.anyBoolean
import org.mockito.Mockito.doNothing
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.never
import org.mockito.Mockito.spy
import org.mockito.Mockito.times
import org.mockito.Mockito.verify

@RunWith(AndroidJUnit4::class)
class DefaultDownloadFileWriterTest {

    private val onUpdateState: ((DownloadState) -> Unit) = mock()
    private val block: ((OutputStream) -> Unit) = mock()
    private lateinit var downloadFileUtils: FakeDownloadFileUtils
    private lateinit var defaultDownloadFileWriter: DefaultDownloadFileWriter

    @Before
    fun setup() {
        downloadFileUtils = spy(FakeDownloadFileUtils())
        defaultDownloadFileWriter =
            spy(
                DefaultDownloadFileWriter(
                    context = testContext,
                    downloadFileUtils = downloadFileUtils,
                )
            )

        doNothing()
            .`when`(defaultDownloadFileWriter)
            .writeToFileUri(
                any(),
                any(),
                anyBoolean(),
                any(),
            )
    }

    @Test
    fun `Given new download and shouldUseScopedStorage is true When useFileStream is called Then it generates unique filename and routes to scoped storage`() {
        val download =
            DownloadState(
                url = "https://mozilla.org/download",
                fileName = "document.pdf",
            )
        doReturn("content://downloads/public_downloads".toUri())
            .`when`(defaultDownloadFileWriter)
            .handleDownloadToDefaultDirectory(any(), any(), anyBoolean())

        defaultDownloadFileWriter.useFileStream(
            download = download,
            append = false,
            shouldUseScopedStorage = true,
            onUpdateState = onUpdateState,
            block = block,
        )

        verify(defaultDownloadFileWriter).makeUniqueFileNameIfNecessary(download, false)
        verify(downloadFileUtils).uniqueFileName(download.directoryPath, "document.pdf")
        verify(defaultDownloadFileWriter)
            .useFileStreamScopedStorage(
                download,
                false,
                block,
                onUpdateState,
            )
        verify(defaultDownloadFileWriter)
            .handleDownloadToDefaultDirectory(
                testContext.contentResolver,
                download,
                false,
            )
    }

    @Test
    fun `Given new download and shouldUseScopedStorage is false When useFileStream is called Then it generates unique filename and routes to legacy storage`() {
        val download = DownloadState(url = "https://mozilla.org/download")
        doReturn("content://downloads/public_downloads".toUri())
            .`when`(defaultDownloadFileWriter)
            .handleDownloadToDefaultDirectory(any(), any(), anyBoolean())

        defaultDownloadFileWriter.useFileStream(
            download = download,
            append = false,
            shouldUseScopedStorage = false,
            onUpdateState = onUpdateState,
            block = block,
        )

        verify(defaultDownloadFileWriter).makeUniqueFileNameIfNecessary(download, false)
        verify(onUpdateState).invoke(download)
        verify(defaultDownloadFileWriter).useFileStreamLegacy(download, false, block)
        verify(defaultDownloadFileWriter).createDirectoryIfNeeded(File(download.filePath).parentFile)
    }

    @Test
    fun `Given download with custom directory and shouldUseScopedStorage is true When useFileStream is called Then it routes to custom directory and verifies SAF permissions`() {
        val customPath = "CustomDirectory"
        val download =
            DownloadState(
                url = "https://mozilla.org/download",
                directoryPath = customPath,
            )

        doNothing().`when`(defaultDownloadFileWriter).verifySafPermission(any(), any())
        doReturn(customPath.toUri())
            .`when`(defaultDownloadFileWriter)
            .createNewDocument(
                any(),
                any(),
                any(),
                anyBoolean(),
                any(),
            )

        defaultDownloadFileWriter.useFileStream(
            download = download,
            append = false,
            shouldUseScopedStorage = true,
            onUpdateState = onUpdateState,
            block = block,
        )

        verify(defaultDownloadFileWriter)
            .handleDownloadToCustomDirectory(
                resolver = testContext.contentResolver,
                download = download,
                append = false,
                onUpdateState = onUpdateState,
            )
        verify(defaultDownloadFileWriter)
            .verifySafPermission(
                resolver = testContext.contentResolver,
                directoryUri = customPath.toUri(),
            )
        verify(defaultDownloadFileWriter)
            .createNewDocument(
                resolver = testContext.contentResolver,
                directoryTreeUri = customPath.toUri(),
                download = download,
                append = false,
                onUpdateState = onUpdateState,
            )
    }

    @Test
    fun `Given download with custom directory and shouldUseScopedStorage is true When useFileStream is called Then it returns the correct custom directory URI`() {
        val customPath = "CustomDirectory"
        val download =
            DownloadState(
                url = "https://mozilla.org/download",
                directoryPath = customPath,
            )

        doNothing().`when`(defaultDownloadFileWriter).verifySafPermission(any(), any())
        doReturn(customPath.toUri())
            .`when`(defaultDownloadFileWriter)
            .createNewDocument(
                any(),
                any(),
                any(),
                anyBoolean(),
                any(),
            )

        defaultDownloadFileWriter.useFileStream(
            download = download,
            append = false,
            shouldUseScopedStorage = true,
            onUpdateState = onUpdateState,
            block = block,
        )

        verify(defaultDownloadFileWriter)
            .handleDownloadToCustomDirectory(
                resolver = testContext.contentResolver,
                download = download,
                append = false,
                onUpdateState = onUpdateState,
            )
        verify(defaultDownloadFileWriter)
            .verifySafPermission(
                resolver = testContext.contentResolver,
                directoryUri = customPath.toUri(),
            )
        assertEquals(
            defaultDownloadFileWriter.handleDownloadToCustomDirectory(
                resolver = testContext.contentResolver,
                download = download,
                append = false,
                onUpdateState = onUpdateState,
            ),
            customPath.toUri(),
        )
    }

    @Test
    fun `Given scoped storage default download When creating the file Then MediaStore entry includes Downloads metadata`() {
        val resolver = mock<ContentResolver>()
        val insertedUri = "content://downloads/public_downloads/1".toUri()
        val download =
            DownloadState(
                url = "https://mozilla.org/download",
                fileName = "document.pdf",
                contentType = "application/pdf",
            )

        doReturn(insertedUri).`when`(resolver).insert(any(), any())

        val result =
            defaultDownloadFileWriter.handleDownloadToDefaultDirectory(
                resolver = resolver,
                download = download,
                append = false,
            )

        val valuesCaptor = ArgumentCaptor.forClass(ContentValues::class.java)
        verify(resolver)
            .insert(
                any(),
                valuesCaptor.capture(),
            )

        assertEquals(insertedUri, result)
        assertEquals("document.pdf", valuesCaptor.value.getAsString(MediaStore.Downloads.DISPLAY_NAME))
        assertEquals(1, valuesCaptor.value.getAsInteger(MediaStore.Downloads.IS_PENDING))
        assertEquals(
            Environment.DIRECTORY_DOWNLOADS,
            valuesCaptor.value.getAsString(MediaStore.MediaColumns.RELATIVE_PATH),
        )
        assertEquals("safeContentType", valuesCaptor.value.getAsString(MediaStore.MediaColumns.MIME_TYPE))
    }

    @SuppressLint("Recycle")
    @Test
    fun `Given a download that failed while its MediaStore entry was pending When it is retried with append Then the pending entry is appended to and marked complete`() {
        val resolver = mock<ContentResolver>()
        val context = mock<Context>()
        doReturn(resolver).`when`(context).contentResolver
        val writer = DefaultDownloadFileWriter(context, FakeDownloadFileUtils())
        val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val pendingUri = ContentUris.withAppendedId(collection, 42L)
        val partialFile = File.createTempFile("document", ".pdf")
        val download =
            DownloadState(
                url = "https://mozilla.org/download",
                fileName = "document.pdf",
                contentType = "application/pdf",
            )
        doReturn(pendingUri).`when`(resolver).insert(any(), any())
        doReturn(
                ParcelFileDescriptor.open(
                    partialFile,
                    ParcelFileDescriptor.MODE_WRITE_ONLY or ParcelFileDescriptor.MODE_TRUNCATE,
                )
            )
            .`when`(resolver)
            .openFileDescriptor(pendingUri, "w")

        assertThrows(IOException::class.java) {
            writer.useFileStream(
                download = download,
                append = false,
                shouldUseScopedStorage = true,
                onUpdateState = {},
            ) { stream ->
                stream.write("part1".toByteArray())
                throw IOException("Connection lost")
            }
        }

        verify(resolver, never()).update(any(), any(), any(), any())

        val pendingCursor = MatrixCursor(arrayOf(MediaStore.Downloads._ID)).apply { addRow(arrayOf(42L)) }
        val queryArgsCaptor = ArgumentCaptor.forClass(Bundle::class.java)
        doReturn(pendingCursor).`when`(resolver).query(eq(collection), any(), queryArgsCaptor.capture(), any())
        doReturn(
                ParcelFileDescriptor.open(
                    partialFile,
                    ParcelFileDescriptor.MODE_WRITE_ONLY or ParcelFileDescriptor.MODE_APPEND,
                )
            )
            .`when`(resolver)
            .openFileDescriptor(pendingUri, "wa")

        writer.useFileStream(
            download = download,
            append = true,
            shouldUseScopedStorage = true,
            onUpdateState = {},
        ) { stream ->
            stream.write("part2".toByteArray())
        }

        assertEquals(
            MediaStore.MATCH_INCLUDE,
            queryArgsCaptor.value.getInt(MediaStore.QUERY_ARG_MATCH_PENDING),
        )
        verify(resolver, times(1)).insert(any(), any())
        verify(resolver, times(1)).openFileDescriptor(pendingUri, "w")
        verify(resolver, times(1)).openFileDescriptor(pendingUri, "wa")
        val updateCaptor = ArgumentCaptor.forClass(ContentValues::class.java)
        verify(resolver).update(eq(pendingUri), updateCaptor.capture(), eq(null), eq(null))
        assertEquals(0, updateCaptor.value.getAsInteger(MediaStore.Downloads.IS_PENDING))
        assertEquals("part1part2", partialFile.readText())
    }
}
