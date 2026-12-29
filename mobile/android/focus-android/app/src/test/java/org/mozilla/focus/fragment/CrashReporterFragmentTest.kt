/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.os.Bundle
import android.os.Looper
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import mozilla.components.support.test.robolectric.testContext
import mozilla.telemetry.glean.testing.GleanTestRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.GleanMetrics.CrashReporter
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class)
class CrashReporterFragmentTest {
    @get:Rule val composeTestRule = createEmptyComposeRule()

    @get:Rule val gleanTestRule = GleanTestRule(testContext)

    private val closeTabPresses = mutableListOf<Boolean>()

    @Test
    fun `WHEN the crash reporter is shown THEN it is recorded`() {
        showCrashReporter()

        assertEquals(1, CrashReporter.displayed.testGetValue()?.size)
        assertNull(CrashReporter.closeReport.testGetValue())
    }

    @Test
    fun `GIVEN the checkbox is checked WHEN close tab is clicked THEN a report submission is recorded and requested`() {
        showCrashReporter()

        clickAndIdle(CrashReporterTestTags.CLOSE_TAB_BUTTON)

        assertCloseReportRecorded(sendCrashReport = true)
        assertEquals(listOf(true), closeTabPresses)
    }

    @Test
    fun `GIVEN the checkbox is unchecked WHEN close tab is clicked THEN no report submission is recorded or requested`() {
        showCrashReporter()

        clickAndIdle(CrashReporterTestTags.SEND_CRASH_CHECKBOX)
        clickAndIdle(CrashReporterTestTags.CLOSE_TAB_BUTTON)

        assertCloseReportRecorded(sendCrashReport = false)
        assertEquals(listOf(false), closeTabPresses)
    }

    @Test
    fun `GIVEN the checkbox is unchecked WHEN the activity is recreated THEN it stays unchecked`() {
        val activityController = showCrashReporter()
        clickAndIdle(CrashReporterTestTags.SEND_CRASH_CHECKBOX)

        activityController.recreate()
        shadowOf(Looper.getMainLooper()).idle()

        composeTestRule.onNodeWithTag(CrashReporterTestTags.SEND_CRASH_CHECKBOX).assertIsOff()
        clickAndIdle(CrashReporterTestTags.CLOSE_TAB_BUTTON)
        assertCloseReportRecorded(sendCrashReport = false)
    }

    private fun showCrashReporter(): ActivityController<ThemedActivity> {
        val activityController = Robolectric.buildActivity(ThemedActivity::class.java).setup()
        val fragment = CrashReporterFragment.create().apply { onCloseTabPressed = { closeTabPresses.add(it) } }
        activityController
            .get()
            .supportFragmentManager
            .beginTransaction()
            .add(android.R.id.content, fragment, CrashReporterFragment.FRAGMENT_TAG)
            .commitNow()
        shadowOf(Looper.getMainLooper()).idle()
        return activityController
    }

    private fun clickAndIdle(tag: String) {
        composeTestRule.onNodeWithTag(tag).performClick()
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun assertCloseReportRecorded(sendCrashReport: Boolean) {
        val events = CrashReporter.closeReport.testGetValue()
        assertEquals(1, events?.size)
        assertEquals(sendCrashReport.toString(), events?.single()?.extra?.get("submit_report"))
    }

    /** Activity that applies the app theme, like the activity hosting the crash reporter. */
    class ThemedActivity : AppCompatActivity() {
        override fun onCreate(savedInstanceState: Bundle?) {
            setTheme(R.style.AppTheme)
            super.onCreate(savedInstanceState)
        }
    }
}
