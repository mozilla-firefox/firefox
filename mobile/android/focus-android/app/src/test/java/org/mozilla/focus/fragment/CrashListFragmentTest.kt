/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.core.net.toUri
import androidx.fragment.app.FragmentActivity
import mozilla.components.lib.crash.R as crashR
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.TestFocusApplication
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class CrashListFragmentTest {

    @get:Rule val composeTestRule = createEmptyComposeRule()

    @Test
    fun `WHEN there are no crashes THEN the title and the empty state are shown`() {
        launchFragment()
        val emptyText = testContext.getString(crashR.string.mozac_lib_crash_no_crashes)

        composeTestRule.waitUntil(timeoutMillis = LOAD_TIMEOUT_MS) {
            composeTestRule.onAllNodesWithText(emptyText).fetchSemanticsNodes().isNotEmpty()
        }

        composeTestRule
            .onNodeWithText(testContext.getString(crashR.string.mozac_lib_crash_activity_title))
            .assertIsDisplayed()
        composeTestRule.onNodeWithText(emptyText).assertIsDisplayed()
    }

    @Test
    fun `WHEN a crash report is opened THEN it is viewed in Focus and the activity finishes`() {
        val fragment = launchFragment()
        val activity = fragment.requireActivity()

        fragment.openCrashReport(REPORT_URL)

        val intent = shadowOf(activity).nextStartedActivity
        assertEquals(Intent.ACTION_VIEW, intent.action)
        assertEquals(REPORT_URL.toUri(), intent.data)
        assertEquals(activity.packageName, intent.`package`)
        assertTrue(activity.isFinishing)
    }

    private fun launchFragment(): CrashListFragment {
        val activity = Robolectric.buildActivity(FragmentActivity::class.java).setup().get()
        val fragment = CrashListFragment()
        activity.supportFragmentManager
            .beginTransaction()
            .add(android.R.id.content, fragment, CrashListFragment.FRAGMENT_TAG)
            .commitNow()
        return fragment
    }

    private companion object {
        const val LOAD_TIMEOUT_MS = 5_000L
        const val REPORT_URL = "https://crash-stats.mozilla.org/report/index/1234"
    }
}
