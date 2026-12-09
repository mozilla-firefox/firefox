/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.browser.store

import android.content.Context
import androidx.fragment.app.FragmentManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.every
import io.mockk.mockk
import io.mockk.spyk
import io.mockk.verify
import mozilla.components.feature.downloads.ui.DownloadCancelDialogFragment
import mozilla.components.lib.crash.CrashReporter
import mozilla.components.lib.state.Middleware
import mozilla.components.support.test.middleware.CaptureActionsMiddleware
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.GleanMetrics.ReaderMode
import org.mozilla.fenix.browser.ReaderModeStatus
import org.mozilla.fenix.browser.store.BrowserScreenAction.CancelPrivateDownloadsOnPrivateTabsClosedAccepted
import org.mozilla.fenix.browser.store.BrowserScreenMiddleware.Companion.CANCEL_PRIVATE_DOWNLOADS_DIALOG_FRAGMENT_TAG
import org.mozilla.fenix.helpers.FenixGleanTestRule

@RunWith(AndroidJUnit4::class)
class BrowserScreenMiddlewareTest {
    @get:Rule val gleanTestRule = FenixGleanTestRule(testContext)

    private val fragmentManager: FragmentManager = mockk(relaxed = true)
    private val crashReporter: CrashReporter = mockk(relaxed = true)

    private val mockContext: Context = mockk()

    @Test
    fun `WHEN the last private tab is closing THEN record a breadcrumb and show a warning dialog`() {
        val middleware = spyk(BrowserScreenMiddleware(mockContext, crashReporter, fragmentManager))
        val store = buildStore(listOf(middleware))
        val warningDialog: DownloadCancelDialogFragment = mockk(relaxed = true)

        every { middleware.createDownloadCancelDialog(any(), any(), any(), any()) } returns warningDialog

        store.dispatch(BrowserScreenAction.ClosingLastPrivateTab(tabId = "tabId", inProgressPrivateDownloads = 3))

        verify { crashReporter.recordCrashBreadcrumb(any()) }
        verify {
            middleware.createDownloadCancelDialog(
                context = mockContext,
                store = store,
                downloadCount = 3,
                tabId = "tabId",
            )
        }
        verify { warningDialog.show(fragmentManager, CANCEL_PRIVATE_DOWNLOADS_DIALOG_FRAGMENT_TAG) }
    }

    @Test
    fun `GIVEN a warning dialog for closing private tabs is shown WHEN the warning is accepted THEN inform about this`() {
        val middleware = spyk(BrowserScreenMiddleware(mockContext, crashReporter, fragmentManager))
        val captureActionsMiddleware = CaptureActionsMiddleware<BrowserScreenState, BrowserScreenAction>()
        val store = buildStore(listOf(middleware, captureActionsMiddleware))
        val warningDialog: DownloadCancelDialogFragment = mockk(relaxed = true)

        every { middleware.createDownloadCancelDialog(any(), any(), any(), any()) } returns warningDialog

        store.dispatch(BrowserScreenAction.ClosingLastPrivateTab("tabId", 3))

        store.dispatch(CancelPrivateDownloadsOnPrivateTabsClosedAccepted)

        captureActionsMiddleware.assertLastAction(CancelPrivateDownloadsOnPrivateTabsClosedAccepted::class) {}
    }

    @Test
    fun `WHEN reader mode becomes available THEN record the available event`() {
        val store = buildStore(listOf(BrowserScreenMiddleware(mockContext, crashReporter, fragmentManager)))

        store.dispatch(
            BrowserScreenAction.ReaderModeStatusUpdated(ReaderModeStatus(isAvailable = true, isActive = false))
        )

        assertEquals(1, ReaderMode.available.testGetValue()?.size)
        assertTrue(store.state.readerModeStatus.isAvailable)
    }

    @Test
    fun `WHEN reader mode is not available THEN do not record the available event`() {
        val store = buildStore(listOf(BrowserScreenMiddleware(mockContext, crashReporter, fragmentManager)))

        store.dispatch(
            BrowserScreenAction.ReaderModeStatusUpdated(ReaderModeStatus(isAvailable = false, isActive = false))
        )

        assertNull(ReaderMode.available.testGetValue())
        assertFalse(store.state.readerModeStatus.isAvailable)
    }

    @Test
    fun `WHEN reader mode availability is reported repeatedly THEN record the available event each time`() {
        val store = buildStore(listOf(BrowserScreenMiddleware(mockContext, crashReporter, fragmentManager)))

        store.dispatch(
            BrowserScreenAction.ReaderModeStatusUpdated(ReaderModeStatus(isAvailable = true, isActive = false))
        )
        store.dispatch(
            BrowserScreenAction.ReaderModeStatusUpdated(ReaderModeStatus(isAvailable = true, isActive = true))
        )
        store.dispatch(
            BrowserScreenAction.ReaderModeStatusUpdated(ReaderModeStatus(isAvailable = false, isActive = false))
        )
        store.dispatch(
            BrowserScreenAction.ReaderModeStatusUpdated(ReaderModeStatus(isAvailable = true, isActive = false))
        )

        assertEquals(3, ReaderMode.available.testGetValue()?.size)
    }

    private fun buildStore(middlewares: List<Middleware<BrowserScreenState, BrowserScreenAction>> = emptyList()) =
        BrowserScreenStore(middleware = middlewares)
}
