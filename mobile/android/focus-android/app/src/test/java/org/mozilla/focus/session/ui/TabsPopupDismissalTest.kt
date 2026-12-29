/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.session.ui

import android.os.Looper
import android.view.Gravity
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import mozilla.components.browser.state.action.TabListAction
import mozilla.components.browser.state.state.createTab
import mozilla.components.support.test.robolectric.testContext
import mozilla.telemetry.glean.testing.GleanTestRule
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.GleanMetrics.TabCount
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ext.components
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class TabsPopupDismissalTest {

    @get:Rule val gleanTestRule = GleanTestRule(testContext)

    private val components
        get() = testContext.components

    private lateinit var activityController: ActivityController<ComponentActivity>
    private lateinit var anchor: FrameLayout

    @Before
    fun setUp() {
        val store = components.store
        store.dispatch(TabListAction.RemoveAllTabsAction())
        val tab = createTab(url = "https://www.mozilla.org", private = true, title = "Mozilla")
        store.dispatch(TabListAction.AddTabAction(tab, select = true))

        activityController = Robolectric.buildActivity(ComponentActivity::class.java).setup()
        anchor = FrameLayout(activityController.get())
        activityController.get().setContentView(anchor)
        idle()
    }

    @After
    fun tearDown() {
        activityController.destroy()
    }

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    @Test
    fun `dismissing records the closed event once per shown pop-up`() {
        val popup = TabsPopup(anchor, components)
        popup.showAsDropDown(anchor, 0, 0, Gravity.END)
        idle()

        popup.dismiss()
        popup.dismiss()

        assertFalse(popup.isShowing)
        assertEquals(1, checkNotNull(TabCount.sessionListClosed.testGetValue()).size)
    }

    @Test
    fun `dismissing a pop-up that is not shown records nothing`() {
        TabsPopup(anchor, components).dismiss()

        assertNull(TabCount.sessionListClosed.testGetValue())
    }
}
