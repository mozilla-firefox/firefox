/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.session.ui

import android.os.Looper
import android.view.Gravity
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import mozilla.components.browser.state.action.TabListAction
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.createTab
import mozilla.components.support.test.robolectric.testContext
import mozilla.telemetry.glean.testing.GleanTestRule
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.GleanMetrics.TabCount
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ext.beautifyUrl
import org.mozilla.focus.ext.components
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class TabsPopupTest {

    @get:Rule val gleanTestRule = GleanTestRule(testContext)

    private val components
        get() = testContext.components

    private val mozilla = createTab(url = "https://www.mozilla.org", private = true, title = "Mozilla")
    private val wikipedia = createTab(url = "https://www.wikipedia.org", private = true, title = "Wikipedia")
    private val untitled = createTab(url = "https://www.example.com/path", private = true, title = "")

    private lateinit var activityController: ActivityController<ComponentActivity>
    private lateinit var anchor: FrameLayout

    @Before
    fun setUp() {
        val store = components.store
        store.dispatch(TabListAction.RemoveAllTabsAction())
        listOf(mozilla, wikipedia, untitled).forEach { store.dispatch(TabListAction.AddTabAction(it, select = false)) }
        store.dispatch(TabListAction.SelectTabAction(wikipedia.id))

        activityController = Robolectric.buildActivity(ComponentActivity::class.java).setup()
        anchor = FrameLayout(activityController.get())
        activityController.get().setContentView(anchor)
        idle()
    }

    @After
    fun tearDown() {
        activityController.destroy()
    }

    private fun showPopup(): TabsPopup =
        TabsPopup(anchor, components).also {
            it.showAsDropDown(anchor, 0, 0, Gravity.END)
            idle()
        }

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    @Test
    fun `state lists the private tabs in order, titled with their URL when they have no title`() {
        val normal = createTab(url = "https://www.firefox.com", private = false, title = "Firefox")
        val state = BrowserState(tabs = listOf(mozilla, normal, untitled), selectedTabId = untitled.id)

        assertEquals(
            TabsPopupUiState(
                tabs =
                    listOf(
                        TabsPopupItem(id = mozilla.id, title = "Mozilla"),
                        TabsPopupItem(id = untitled.id, title = "https://www.example.com/path".beautifyUrl()),
                    ),
                selectedTabId = untitled.id,
            ),
            state.toTabsPopupUiState(),
        )
    }

    @Test
    fun `selecting a tab selects it, records the tap and dismisses`() {
        val popup = showPopup()

        popup.selectSession(mozilla.id)
        idle()

        assertEquals(mozilla.id, components.store.state.selectedTabId)
        assertEquals(1, checkNotNull(TabCount.sessionListItemTapped.testGetValue()).size)
        assertEquals(1, checkNotNull(TabCount.sessionListClosed.testGetValue()).size)
        assertFalse(popup.isShowing)
    }

    @Test
    fun `closing a tab removes it, records the tap and dismisses`() {
        val popup = showPopup()

        popup.closeSession(mozilla.id)
        idle()

        assertEquals(listOf(wikipedia.id, untitled.id), components.store.state.tabs.map { it.id })
        assertEquals(1, checkNotNull(TabCount.sessionListItemTapped.testGetValue()).size)
        assertFalse(popup.isShowing)
    }

    @Test
    fun `closing other tabs keeps the selected tab, records the tap and dismisses`() {
        val popup = showPopup()

        popup.closeOtherSessions()
        idle()

        assertEquals(listOf(wikipedia.id), components.store.state.tabs.map { it.id })
        assertEquals(1, checkNotNull(TabCount.sessionCloseOthersTapped.testGetValue()).size)
        assertFalse(popup.isShowing)
    }
}
