/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.toolbar.gestures

import android.app.Activity
import android.graphics.PointF
import android.graphics.Rect
import android.view.View
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.mockk
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.feature.tabs.TabsUseCases
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric

@RunWith(AndroidJUnit4::class)
class ToolbarHorizontalGesturesHandlerTest {
    private val bottomBarRect = Rect(0, 1800, 1080, 2000)
    private val excludedRect = Rect(0, 1800, 1080, 1900)

    private fun buildHandler(
        toolbarLayoutRect: Rect,
        navBarLayoutRect: Rect? = null,
        excludedLayoutRect: () -> Rect?,
    ): ToolbarHorizontalGesturesHandler {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val store = BrowserStore()
        return ToolbarHorizontalGesturesHandler(
            activity = activity,
            contentLayout = View(activity),
            tabPreview = mockk(),
            toolbarLayoutRect = { Rect(toolbarLayoutRect) },
            navBarLayoutRect = { navBarLayoutRect },
            excludedLayoutRect = excludedLayoutRect,
            store = store,
            selectTabUseCase = TabsUseCases(store).selectTab,
            onSwipeStarted = {},
        )
    }

    @Test
    fun `GIVEN excluded bounds WHEN a horizontal swipe starts inside them THEN the swipe is not handled`() {
        val handler = buildHandler(toolbarLayoutRect = bottomBarRect, excludedLayoutRect = { excludedRect })

        assertFalse(handler.onSwipeStarted(PointF(500f, 1850f), PointF(600f, 1852f)))
    }

    @Test
    fun `GIVEN excluded bounds WHEN a horizontal swipe starts on the toolbar outside them THEN the swipe is handled`() {
        val handler = buildHandler(toolbarLayoutRect = bottomBarRect, excludedLayoutRect = { excludedRect })

        assertTrue(handler.onSwipeStarted(PointF(500f, 1950f), PointF(600f, 1952f)))
    }

    @Test
    fun `GIVEN no excluded bounds WHEN a swipe starts on the toolbar THEN the swipe is handled`() {
        val handler = buildHandler(toolbarLayoutRect = bottomBarRect, excludedLayoutRect = { null })

        assertTrue(handler.onSwipeStarted(PointF(500f, 1850f), PointF(600f, 1852f)))
    }

    @Test
    fun `GIVEN excluded bounds on the navbar WHEN a swipe starts inside them THEN the swipe is not handled`() {
        val handler =
            buildHandler(
                toolbarLayoutRect = Rect(0, 100, 1080, 300),
                navBarLayoutRect = bottomBarRect,
                excludedLayoutRect = { excludedRect },
            )

        assertFalse(handler.onSwipeStarted(PointF(500f, 1850f), PointF(600f, 1852f)))
    }
}
