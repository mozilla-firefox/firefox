/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class CrashReporterContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val closeTabClicks = mutableListOf<Boolean>()

    private fun setContent() {
        composeTestRule.setContent {
            FocusTheme { CrashReporterContent(onCloseTabClick = { closeTabClicks.add(it) }) }
        }
    }

    @Test
    fun `WHEN the screen is shown THEN the texts, the checkbox and the close tab button are shown`() {
        setContent()

        composeTestRule
            .onNodeWithTag(CrashReporterTestTags.HEADLINE)
            .assertTextEquals(testContext.getString(R.string.tab_crash_report_headline))
        composeTestRule
            .onNodeWithTag(CrashReporterTestTags.DESCRIPTION)
            .assertTextEquals(testContext.getString(R.string.tab_crash_report_description))
        composeTestRule
            .onNodeWithTag(CrashReporterTestTags.SEND_CRASH_CHECKBOX)
            .assertTextEquals(testContext.getString(R.string.crash_report_send_crash_label))
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Checkbox))
        composeTestRule
            .onNodeWithTag(CrashReporterTestTags.CLOSE_TAB_BUTTON)
            .assertTextEquals(testContext.getString(R.string.tab_crash_report_close_tab_button_label))
    }

    @Test
    fun `WHEN the screen is shown THEN the send crash report checkbox is checked`() {
        setContent()

        composeTestRule.onNodeWithTag(CrashReporterTestTags.SEND_CRASH_CHECKBOX).assertIsOn()
    }

    @Test
    fun `GIVEN the checkbox is checked WHEN close tab is clicked THEN a crash report is requested`() {
        setContent()

        composeTestRule.onNodeWithTag(CrashReporterTestTags.CLOSE_TAB_BUTTON).performClick()

        assertEquals(listOf(true), closeTabClicks)
    }

    @Test
    fun `GIVEN the checkbox row is clicked WHEN close tab is clicked THEN no crash report is requested`() {
        setContent()

        composeTestRule.onNodeWithTag(CrashReporterTestTags.SEND_CRASH_CHECKBOX).performClick().assertIsOff()
        composeTestRule.onNodeWithTag(CrashReporterTestTags.CLOSE_TAB_BUTTON).performClick()

        assertEquals(listOf(false), closeTabClicks)
    }

    @Test
    fun `GIVEN the checkbox is unchecked WHEN the state is restored THEN it stays unchecked`() {
        val restorationTester = StateRestorationTester(composeTestRule)
        restorationTester.setContent {
            FocusTheme { CrashReporterContent(onCloseTabClick = { closeTabClicks.add(it) }) }
        }
        composeTestRule.onNodeWithTag(CrashReporterTestTags.SEND_CRASH_CHECKBOX).performClick()

        restorationTester.emulateSavedInstanceStateRestore()

        composeTestRule.onNodeWithTag(CrashReporterTestTags.SEND_CRASH_CHECKBOX).assertIsOff()
        composeTestRule.onNodeWithTag(CrashReporterTestTags.CLOSE_TAB_BUTTON).performClick()
        assertEquals(listOf(false), closeTabClicks)
    }

    @Test
    fun `GIVEN a short screen WHEN the close tab button is scrolled to THEN it can be clicked`() {
        composeTestRule.setContent {
            FocusTheme {
                Box(modifier = Modifier.height(SHORT_SCREEN_HEIGHT.dp)) {
                    CrashReporterContent(onCloseTabClick = { closeTabClicks.add(it) })
                }
            }
        }
        val closeTabButton = composeTestRule.onNodeWithTag(CrashReporterTestTags.CLOSE_TAB_BUTTON)
        closeTabButton.assertIsNotDisplayed()

        closeTabButton.performScrollTo().assertIsDisplayed().performClick()

        assertEquals(listOf(true), closeTabClicks)
    }

    private companion object {
        const val SHORT_SCREEN_HEIGHT = 200
    }
}
