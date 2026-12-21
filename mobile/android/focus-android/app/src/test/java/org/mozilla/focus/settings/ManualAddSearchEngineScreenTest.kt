/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.settings.ManualAddSearchEngineTestTags as Tags
import org.mozilla.focus.ui.theme.FocusTheme
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class, qualifiers = "en")
class ManualAddSearchEngineScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private val engineNameChanges = mutableListOf<String>()
    private val searchQueryChanges = mutableListOf<String>()
    private var learnMoreClicks = 0
    private var saveClicks = 0

    private fun setScreen(
        state: ManualAddSearchEngineUiState = ManualAddSearchEngineUiState(engineName = "", searchQuery = "")
    ) {
        composeTestRule.setContent {
            FocusTheme {
                ManualAddSearchEngineScreen(
                    state = state,
                    onEngineNameChange = { engineNameChanges.add(it) },
                    onSearchQueryChange = { searchQueryChanges.add(it) },
                )
            }
        }
    }

    private fun setActions(enabled: Boolean) {
        composeTestRule.setContent {
            FocusTheme {
                ManualAddSearchEngineActions(
                    enabled = enabled,
                    onLearnMoreClick = { learnMoreClicks++ },
                    onSaveClick = { saveClicks++ },
                )
            }
        }
    }

    private fun assertTextDisplayed(id: Int) {
        composeTestRule.onNodeWithText(testContext.getString(id)).assertIsDisplayed()
    }

    @Test
    fun `fields hints and example are shown`() {
        setScreen()

        assertTextDisplayed(R.string.search_add_manually_name_hint)
        assertTextDisplayed(R.string.search_add_manually_string)
        assertTextDisplayed(R.string.search_add_manually_example)
    }

    @Test
    fun `typing in the fields reports the new values`() {
        composeTestRule.setContent {
            var state by remember { mutableStateOf(ManualAddSearchEngineUiState(engineName = "", searchQuery = "")) }
            FocusTheme {
                ManualAddSearchEngineScreen(
                    state = state,
                    onEngineNameChange = {
                        engineNameChanges.add(it)
                        state = state.copy(engineName = it)
                    },
                    onSearchQueryChange = {
                        searchQueryChanges.add(it)
                        state = state.copy(searchQuery = it)
                    },
                )
            }
        }

        composeTestRule.onNodeWithTag(Tags.ENGINE_NAME).performTextInput("Example")
        composeTestRule.onNodeWithTag(Tags.SEARCH_QUERY).performTextInput("example.com/?q=%s")

        assertEquals(listOf("Example"), engineNameChanges)
        assertEquals(listOf("example.com/?q=%s"), searchQueryChanges)
        composeTestRule.onNodeWithText("Example").assertIsDisplayed()
        composeTestRule.onNodeWithText("example.com/?q=%s").assertIsDisplayed()
    }

    @Test
    fun `fields show the given values`() {
        setScreen(ManualAddSearchEngineUiState(engineName = "Example", searchQuery = "example.com/?q=%s"))

        composeTestRule.onNodeWithText("Example").assertIsDisplayed()
        composeTestRule.onNodeWithText("example.com/?q=%s").assertIsDisplayed()
    }

    @Test
    fun `empty fields errors are shown`() {
        setScreen(
            ManualAddSearchEngineUiState(
                engineName = "",
                searchQuery = "",
                engineNameError = R.string.search_add_error_empty_name,
                searchQueryError = R.string.search_add_error_empty_search,
            )
        )

        assertTextDisplayed(R.string.search_add_error_empty_name)
        assertTextDisplayed(R.string.search_add_error_empty_search)
    }

    @Test
    fun `duplicate name and bad format errors are shown`() {
        setScreen(
            ManualAddSearchEngineUiState(
                engineName = "Google",
                searchQuery = "example",
                engineNameError = R.string.search_add_error_duplicate_name,
                searchQueryError = R.string.search_add_error_format,
            )
        )

        assertTextDisplayed(R.string.search_add_error_duplicate_name)
        assertTextDisplayed(R.string.search_add_error_format)
    }

    @Test
    fun `host lookup error is shown`() {
        setScreen(
            ManualAddSearchEngineUiState(
                engineName = "Example",
                searchQuery = "example.com/?q=%s",
                searchQueryError = R.string.error_hostLookup_title,
            )
        )

        assertTextDisplayed(R.string.error_hostLookup_title)
    }

    @Test
    fun `fields are enabled and progress is hidden by default`() {
        setScreen()

        composeTestRule.onNodeWithTag(Tags.ENGINE_NAME).assertIsEnabled()
        composeTestRule.onNodeWithTag(Tags.SEARCH_QUERY).assertIsEnabled()
        composeTestRule.onNodeWithTag(Tags.PROGRESS).assertDoesNotExist()
    }

    @Test
    fun `fields are disabled while validating`() {
        setScreen(ManualAddSearchEngineUiState(engineName = "Example", searchQuery = "q=%s", isValidating = true))

        composeTestRule.onNodeWithTag(Tags.ENGINE_NAME).assertIsNotEnabled()
        composeTestRule.onNodeWithTag(Tags.SEARCH_QUERY).assertIsNotEnabled()
        composeTestRule.onNodeWithTag(Tags.PROGRESS).assertDoesNotExist()
    }

    @Test
    fun `progress is shown when requested`() {
        setScreen(
            ManualAddSearchEngineUiState(
                engineName = "Example",
                searchQuery = "q=%s",
                isValidating = true,
                showProgress = true,
            )
        )

        composeTestRule.onNodeWithTag(Tags.PROGRESS).assertIsDisplayed()
    }

    @Test
    fun `learn more and save actions report clicks`() {
        setActions(enabled = true)

        composeTestRule
            .onNodeWithTag(Tags.LEARN_MORE)
            .assertContentDescriptionEquals(testContext.getString(R.string.preference_autocomplete_learn_more))
            .performClick()
        composeTestRule.onNodeWithTag(Tags.SAVE).assertIsEnabled().assertIsDisplayed().performClick()

        assertEquals(1, learnMoreClicks)
        assertEquals(1, saveClicks)
    }

    @Test
    fun `learn more and save actions are disabled while validating`() {
        setActions(enabled = false)

        assertTextDisplayed(R.string.search_add_manually_save)
        composeTestRule.onNodeWithTag(Tags.LEARN_MORE).assertIsNotEnabled().performClick()
        composeTestRule.onNodeWithTag(Tags.SAVE).assertIsNotEnabled().performClick()

        assertEquals(0, learnMoreClicks)
        assertEquals(0, saveClicks)
    }
}
