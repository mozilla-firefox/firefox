/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.exceptions

import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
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
import org.mozilla.focus.exceptions.ExceptionsTestTags as Tags
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class ExceptionsListScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val exceptions =
        listOf(
            ExceptionItem(url = "https://example.com", domain = "example.com"),
            ExceptionItem(url = "https://www.mozilla.org", domain = "mozilla.org"),
        )
    private val removed = mutableListOf<ExceptionItem>()
    private var removeAllClicks = 0

    private fun setContent(removeAllEnabled: Boolean = true) {
        composeTestRule.setContent {
            FocusTheme {
                ExceptionsListScreen(
                    state = ExceptionsUiState(exceptions = exceptions),
                    onRemoveClick = { removed.add(it) },
                    onRemoveAllClick = { removeAllClicks++ },
                    removeAllEnabled = removeAllEnabled,
                )
            }
        }
    }

    @Test
    fun `screen shows the description and each exception`() {
        setContent()

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preference_exceptions_description))
            .assertIsDisplayed()
        composeTestRule.onNodeWithText("example.com").assertIsDisplayed()
        composeTestRule.onNodeWithText("mozilla.org").assertIsDisplayed()
    }

    @Test
    fun `remove button names and removes its exception`() {
        setContent()
        val removeButtons = composeTestRule.onAllNodesWithTag(Tags.REMOVE)

        removeButtons[1]
            .assertContentDescriptionEquals(
                testContext.getString(R.string.preference_exceptions_remove_content_description, exceptions[1].domain)
            )
            .performClick()

        assertEquals(listOf(exceptions[1]), removed)
    }

    @Test
    fun `remove all button reports clicks`() {
        setContent()

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preference_exceptions_remove_all_button_label))
            .assertIsDisplayed()
        composeTestRule.onNodeWithTag(Tags.REMOVE_ALL).assertIsEnabled().performClick()

        assertEquals(1, removeAllClicks)
    }

    @Test
    fun `remove all button is disabled while removing`() {
        setContent(removeAllEnabled = false)

        composeTestRule.onNodeWithTag(Tags.REMOVE_ALL).assertIsNotEnabled().performClick()

        assertEquals(0, removeAllClicks)
    }
}
