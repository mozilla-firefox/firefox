/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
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
class AddToHomescreenDialogContentTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var addClicks = 0
    private var cancelClicks = 0

    private fun setContent(
        titleState: TextFieldState = TextFieldState("Mozilla"),
        showTrackingProtectionWarning: Boolean = false,
        titleMaxLength: Int = AddToHomescreenDialogFragment.MAX_TITLE_LENGTH,
    ) {
        composeTestRule.setContent {
            FocusTheme {
                AddToHomescreenDialogContent(
                    titleState = titleState,
                    titleMaxLength = titleMaxLength,
                    showTrackingProtectionWarning = showTrackingProtectionWarning,
                    onAddClick = { addClicks++ },
                    onCancelClick = { cancelClicks++ },
                    icon = {},
                )
            }
        }
    }

    @Test
    fun `WHEN the dialog is shown THEN the title, the focused field with the page title and the buttons are displayed`() {
        setContent()

        composeTestRule.onNodeWithText(testContext.getString(R.string.menu_add_to_home_screen)).assertIsDisplayed()
        composeTestRule
            .onNodeWithTag(AddToHomescreenDialogTestTags.TITLE_FIELD)
            .assertIsDisplayed()
            .assertIsFocused()
            .assertTextEquals("Mozilla")
        composeTestRule
            .onNodeWithTag(AddToHomescreenDialogTestTags.ADD)
            .assertIsDisplayed()
            .assertTextEquals(testContext.getString(R.string.dialog_addtohomescreen_action_add))
        composeTestRule
            .onNodeWithTag(AddToHomescreenDialogTestTags.CANCEL)
            .assertIsDisplayed()
            .assertTextEquals(testContext.getString(R.string.dialog_addtohomescreen_action_cancel))
    }

    @Test
    fun `GIVEN no warning is requested WHEN the dialog is shown THEN the tracking protection warning is not displayed`() {
        setContent(showTrackingProtectionWarning = false)

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.WARNING).assertDoesNotExist()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.dialog_addtohomescreen_tracking_protection2))
            .assertDoesNotExist()
    }

    @Test
    fun `GIVEN the warning is requested WHEN the dialog is shown THEN the tracking protection warning is displayed`() {
        setContent(showTrackingProtectionWarning = true)

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.WARNING).assertIsDisplayed()
        composeTestRule
            .onNodeWithText(testContext.getString(R.string.dialog_addtohomescreen_tracking_protection2))
            .assertIsDisplayed()
    }

    @Test
    fun `WHEN the title is edited THEN the title state is updated`() {
        val titleState = TextFieldState("Mozilla")
        setContent(titleState = titleState)

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.TITLE_FIELD).performTextReplacement("My shortcut")

        assertEquals("My shortcut", titleState.text.toString())
    }

    @Test
    fun `GIVEN a title at the maximum length WHEN text is added THEN the edit is ignored`() {
        val titleState = TextFieldState("a".repeat(SHORT_TITLE_MAX_LENGTH))
        setContent(titleState = titleState, titleMaxLength = SHORT_TITLE_MAX_LENGTH)

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.TITLE_FIELD).performTextInput("b")

        assertEquals("a".repeat(SHORT_TITLE_MAX_LENGTH), titleState.text.toString())
    }

    @Test
    fun `WHEN add is clicked THEN onAddClick is invoked`() {
        setContent()

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.ADD).performClick()

        assertEquals(1, addClicks)
        assertEquals(0, cancelClicks)
    }

    @Test
    fun `WHEN cancel is clicked THEN onCancelClick is invoked`() {
        setContent()

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.CANCEL).performClick()

        assertEquals(1, cancelClicks)
        assertEquals(0, addClicks)
    }

    private companion object {
        const val SHORT_TITLE_MAX_LENGTH = 10
    }
}
