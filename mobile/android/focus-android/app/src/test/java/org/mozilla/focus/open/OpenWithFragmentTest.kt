/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.open

import android.content.Intent
import android.content.pm.ActivityInfo
import android.os.Bundle
import android.os.Looper
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onChildren
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import kotlin.test.assertNotNull
import mozilla.components.browser.state.action.TabListAction
import mozilla.components.browser.state.state.createTab
import mozilla.components.support.test.robolectric.testContext
import mozilla.telemetry.glean.testing.GleanTestRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.GleanMetrics.OpenWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ext.components
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class OpenWithFragmentTest {
    @get:Rule val composeTestRule = createEmptyComposeRule()

    @get:Rule val gleanTestRule = GleanTestRule(testContext)

    @Test
    fun `WHEN the sheet is shown THEN the apps are sorted by label like String compareTo`() {
        val controller = createActivity()
        showSheet(controller, apps = listOf("Opera", "brave", "Chrome").map(::activityInfo), store = null)

        assertEquals(listOf("Chrome", "Opera", "brave"), rowTexts())
    }

    @Test
    fun `GIVEN a store WHEN the sheet is shown THEN the download Firefox row is listed last`() {
        val controller = createActivity()
        showSheet(controller, apps = listOf(activityInfo("Chrome")), store = activityInfo("Store"))

        assertEquals(listOf("Chrome", testContext.getString(R.string.download_firefox)), rowTexts())
    }

    @Test
    fun `GIVEN the tab exists WHEN an app is clicked THEN the page is opened in that app, recorded and the sheet is dismissed`() {
        val tab = createTab(url = "https://example.com/", private = true)
        testContext.components.store.dispatch(TabListAction.AddTabAction(tab, select = true))
        val controller = createActivity()
        val app = activityInfo("Chrome")
        showSheet(controller, apps = listOf(app), store = null, tabId = tab.id)

        clickChromeAndIdle()

        val intent = shadowOf(controller.get()).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertEquals("https://example.com/", intent.dataString)
        assertEquals(app.packageName, intent.component?.packageName)
        assertEquals(app.name, intent.component?.className)
        val events = OpenWith.listItemTapped.testGetValue()
        assertEquals(1, events?.size)
        assertEquals(app.packageName.contains("mozilla").toString(), events?.single()?.extra?.get("package_name"))
        assertSheetRemoved(controller)
    }

    @Test
    fun `GIVEN the tab is gone WHEN an app is clicked THEN the sheet is only dismissed`() {
        val controller = createActivity()
        showSheet(controller, apps = listOf(activityInfo("Chrome")), store = null, tabId = "missing-tab")

        clickChromeAndIdle()

        assertNull(shadowOf(controller.get()).nextStartedActivity)
        assertNull(OpenWith.listItemTapped.testGetValue())
        assertSheetRemoved(controller)
    }

    private fun clickChromeAndIdle() {
        composeTestRule.onNodeWithText("Chrome").performClick()
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun assertSheetRemoved(controller: ActivityController<ThemedActivity>) {
        assertNull(controller.get().supportFragmentManager.findFragmentByTag(OpenWithFragment.FRAGMENT_TAG))
    }

    private fun rowTexts(): List<String> =
        composeTestRule.onNodeWithTag(OpenWithTestTags.APPS).onChildren().fetchSemanticsNodes().map { node ->
            node.config.getOrNull(SemanticsProperties.Text).orEmpty().joinToString { it.text }
        }

    private fun activityInfo(label: String) =
        ActivityInfo().apply {
            packageName = testContext.packageName
            name = "$packageName.$label"
            nonLocalizedLabel = label
            applicationInfo = testContext.applicationInfo
        }

    private fun createActivity(): ActivityController<ThemedActivity> =
        Robolectric.buildActivity(ThemedActivity::class.java).setup()

    private fun showSheet(
        controller: ActivityController<ThemedActivity>,
        apps: List<ActivityInfo>,
        store: ActivityInfo?,
        tabId: String = "tab",
    ) {
        val fragmentManager = controller.get().supportFragmentManager
        val fragment = OpenWithFragment.newInstance(apps.toTypedArray(), tabId, store)
        fragment.show(fragmentManager, OpenWithFragment.FRAGMENT_TAG)
        fragmentManager.executePendingTransactions()
        shadowOf(Looper.getMainLooper()).idle()
        assertNotNull(fragment.dialog)
    }

    /** Activity that applies the app theme, which the bottom sheet dialog needs. */
    class ThemedActivity : AppCompatActivity() {
        override fun onCreate(savedInstanceState: Bundle?) {
            setTheme(R.style.AppTheme)
            super.onCreate(savedInstanceState)
        }
    }
}
