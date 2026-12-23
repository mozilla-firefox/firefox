/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.autocomplete

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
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
class AutocompleteAddScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val domainChanges = mutableListOf<String>()
    private var saveClicks = 0
    private var saves = 0

    private fun setContent(state: AutocompleteAddUiState) {
        composeTestRule.setContent {
            FocusTheme {
                Column {
                    AutocompleteAddActions(onSaveClick = { saveClicks++ })
                    AutocompleteAddScreen(
                        state = state,
                        onDomainChange = { domainChanges.add(it) },
                        onSave = { saves++ },
                    )
                }
            }
        }
    }

    @Test
    fun `WHEN the screen is shown THEN the label, the hint and the example are displayed`() {
        setContent(AutocompleteAddUiState(domain = ""))

        listOf(
                R.string.preference_autocomplete_add_title,
                R.string.preference_autocomplete_add_hint,
                R.string.preference_autocomplete_add_example2,
            )
            .forEach { composeTestRule.onNodeWithText(testContext.getString(it)).assertIsDisplayed() }
        composeTestRule.onNodeWithTag(AutocompleteAddTestTags.DOMAIN).assertIsDisplayed()
    }

    @Test
    fun `GIVEN an error WHEN the screen is shown THEN the error and the entered URL are displayed`() {
        setContent(
            AutocompleteAddUiState(domain = "mozilla.org", error = R.string.preference_autocomplete_duplicate_url_error)
        )

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.preference_autocomplete_duplicate_url_error))
            .assertIsDisplayed()
        composeTestRule.onNodeWithText("mozilla.org").assertIsDisplayed()
    }

    @Test
    fun `WHEN the URL is edited THEN onDomainChange is invoked with the new text`() {
        setContent(AutocompleteAddUiState(domain = ""))

        composeTestRule.onNodeWithTag(AutocompleteAddTestTags.DOMAIN).performTextInput("mozilla.org")

        assertEquals(listOf("mozilla.org"), domainChanges)
    }

    @Test
    fun `WHEN the keyboard Go action is used THEN onSave is invoked`() {
        setContent(AutocompleteAddUiState(domain = "mozilla.org"))

        composeTestRule.onNodeWithTag(AutocompleteAddTestTags.DOMAIN).performImeAction()

        assertEquals(1, saves)
    }

    @Test
    fun `WHEN save is clicked THEN onSaveClick is invoked`() {
        setContent(AutocompleteAddUiState(domain = ""))

        composeTestRule
            .onNodeWithText(testContext.getString(R.string.action_save))
            .assertIsDisplayed()
            .assertIsEnabled()
        composeTestRule.onNodeWithTag(AutocompleteAddTestTags.SAVE).performClick()

        assertEquals(1, saveClicks)
    }
}
