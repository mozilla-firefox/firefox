/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.shortcut

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AddToHomeScreenDialogTest {

    @get:Rule val composeTestRule = createComposeRule()

    @Test
    fun `WHEN the dialog is shown THEN the text field is pre-filled with the initial title`() {
        setContent()

        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.SHORTCUT_TEXT).assertTextContains(TITLE)
        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.ADD_BUTTON).assertIsEnabled()
        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.CANCEL_BUTTON).assertIsDisplayed()
    }

    @Test
    fun `WHEN the shortcut name is blank THEN the add button is disabled`() {
        setContent()

        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.SHORTCUT_TEXT).performTextReplacement("   ")

        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.ADD_BUTTON).assertIsNotEnabled()
    }

    @Test
    fun `WHEN add is clicked THEN onAddClick is invoked with the trimmed shortcut name`() {
        var addedName: String? = null
        var dismissed = false
        setContent(onAddClick = { addedName = it }, onDismiss = { dismissed = true })

        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.SHORTCUT_TEXT).performTextReplacement("  Firefox  ")
        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.ADD_BUTTON).performClick()

        assertEquals("Firefox", addedName)
        assertFalse(dismissed)
    }

    @Test
    fun `WHEN cancel is clicked THEN onDismiss is invoked`() {
        var addedName: String? = null
        var dismissed = false
        setContent(onAddClick = { addedName = it }, onDismiss = { dismissed = true })

        composeTestRule.onNodeWithTag(AddToHomeScreenDialogTestTags.CANCEL_BUTTON).performClick()

        assertTrue(dismissed)
        assertNull(addedName)
    }

    private fun setContent(onAddClick: (String) -> Unit = {}, onDismiss: () -> Unit = {}) {
        composeTestRule.setContent {
            AddToHomeScreenDialog(
                title = TITLE,
                favicon = {},
                onAddClick = onAddClick,
                onDismiss = onDismiss,
            )
        }
    }

    private companion object {
        const val TITLE = "Mozilla"
    }
}
