/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
class SwitchLearnMorePreferenceTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val checkedChanges = mutableListOf<Boolean>()
    private var learnMoreClicks = 0

    private fun setContent(
        checked: Boolean = false,
        summary: String? = SUMMARY,
        enabled: Boolean = true,
    ) {
        composeTestRule.setContent {
            FocusTheme {
                SwitchLearnMorePreference(
                    title = TITLE,
                    summary = summary,
                    checked = checked,
                    enabled = enabled,
                    onCheckedChange = { checkedChanges.add(it) },
                    onLearnMoreClick = { learnMoreClicks++ },
                    modifier = Modifier.testTag(TAG),
                    learnMoreModifier = Modifier.testTag(LEARN_MORE_TAG),
                )
            }
        }
    }

    @Test
    fun `WHEN shown THEN the title, summary and learn more link are displayed`() {
        setContent()

        composeTestRule.onNodeWithText(TITLE).assertIsDisplayed()
        composeTestRule.onNodeWithText(SUMMARY).assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preference_mozilla_telemetry_summary))
            .assertIsDisplayed()
    }

    @Test
    fun `GIVEN no summary WHEN shown THEN the summary is not displayed`() {
        setContent(summary = null)

        composeTestRule.onNodeWithText(TITLE).assertIsDisplayed()
        composeTestRule.onNodeWithText(SUMMARY).assertDoesNotExist()
    }

    @Test
    fun `WHEN shown THEN the row is a switch and the link is a button`() {
        setContent()

        composeTestRule.onNodeWithTag(TAG).assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Switch))
        composeTestRule
            .onNodeWithTag(LEARN_MORE_TAG)
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
            .assertHasClickAction()
    }

    @Test
    fun `GIVEN checked is false THEN the switch is off`() {
        setContent(checked = false)

        composeTestRule.onNodeWithTag(TAG).assertIsOff()
    }

    @Test
    fun `GIVEN checked is true THEN the switch is on`() {
        setContent(checked = true)

        composeTestRule.onNodeWithTag(TAG).assertIsOn()
    }

    @Test
    fun `GIVEN the switch is off WHEN the row is clicked THEN onCheckedChange is invoked with true`() {
        setContent(checked = false)

        composeTestRule.onNodeWithTag(TAG).performClick()

        assertEquals(listOf(true), checkedChanges)
        assertEquals(0, learnMoreClicks)
    }

    @Test
    fun `GIVEN the switch is on WHEN the row is clicked THEN onCheckedChange is invoked with false`() {
        setContent(checked = true)

        composeTestRule.onNodeWithTag(TAG).performClick()

        assertEquals(listOf(false), checkedChanges)
    }

    @Test
    fun `WHEN the row is clicked THEN the switch only reflects the checked state`() {
        setContent(checked = false)

        composeTestRule.onNodeWithTag(TAG).performClick()

        composeTestRule.onNodeWithTag(TAG).assertIsOff()
    }

    @Test
    fun `WHEN the learn more link is clicked THEN onLearnMoreClick is invoked and the switch is not toggled`() {
        setContent()

        composeTestRule.onNodeWithTag(LEARN_MORE_TAG).performClick()

        assertEquals(1, learnMoreClicks)
        assertEquals(emptyList<Boolean>(), checkedChanges)
    }

    @Test
    fun `GIVEN the row is disabled WHEN it is clicked THEN onCheckedChange is not invoked`() {
        setContent(enabled = false)

        composeTestRule.onNodeWithTag(TAG).assertIsNotEnabled().performClick()

        assertEquals(emptyList<Boolean>(), checkedChanges)
    }

    @Test
    fun `GIVEN the row is disabled WHEN the learn more link is clicked THEN onLearnMoreClick is invoked`() {
        setContent(enabled = false)

        composeTestRule.onNodeWithTag(LEARN_MORE_TAG).performClick()

        assertEquals(1, learnMoreClicks)
        assertEquals(emptyList<Boolean>(), checkedChanges)
    }

    private companion object {
        const val TAG = "switch_learn_more_preference"
        const val LEARN_MORE_TAG = "switch_learn_more_preference_link"
        const val TITLE = "For top sites"
        const val SUMMARY = "Enable to autocomplete over 450 popular URLs."
    }
}
