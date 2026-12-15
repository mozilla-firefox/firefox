/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.ui.preferences

import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import mozilla.components.ui.icons.R as iconsR
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class TrailingIconPreferenceTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var clicks = 0

    private fun setContent(
        summary: String? = null,
        iconRes: Int? = null,
        enabled: Boolean = true,
    ) {
        composeTestRule.setContent {
            FocusTheme {
                TrailingIconPreference(
                    title = TITLE,
                    summary = summary,
                    iconRes = iconRes,
                    enabled = enabled,
                    onClick = { clicks++ },
                    modifier = Modifier.testTag(TAG),
                )
            }
        }
    }

    @Test
    fun `GIVEN a summary and an icon WHEN shown THEN the title and summary are displayed`() {
        setContent(summary = SUMMARY, iconRes = iconsR.drawable.mozac_ic_camera_24)

        composeTestRule.onNodeWithText(TITLE).assertIsDisplayed()
        composeTestRule.onNodeWithText(SUMMARY).assertIsDisplayed()
    }

    @Test
    fun `GIVEN no summary WHEN shown THEN only the title is displayed`() {
        setContent()

        composeTestRule.onNodeWithText(TITLE).assertIsDisplayed()
        composeTestRule.onNodeWithText(SUMMARY).assertDoesNotExist()
    }

    @Test
    fun `WHEN the row is clicked THEN onClick is invoked`() {
        setContent(summary = SUMMARY, iconRes = iconsR.drawable.mozac_ic_camera_24)

        composeTestRule.onNodeWithTag(TAG).assertIsEnabled().assertHasClickAction().performClick()

        assertEquals(1, clicks)
    }

    @Test
    fun `GIVEN the row is disabled WHEN it is clicked THEN onClick is not invoked`() {
        setContent(summary = SUMMARY, enabled = false)

        composeTestRule.onNodeWithTag(TAG).assertIsNotEnabled().performClick()

        assertEquals(0, clicks)
    }

    private companion object {
        const val TAG = "trailing_icon_preference"
        const val TITLE = "Camera"
        const val SUMMARY = "Ask to allow"
    }
}
