/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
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
class SearchSettingsScreenTest {

    @get:Rule val composeTestRule = createComposeRule()

    private var searchEngineClicks = 0
    private val searchSuggestionsChanges = mutableListOf<Boolean>()
    private var learnMoreClicks = 0
    private var autocompleteClicks = 0

    private val allOn =
        SearchSettingsUiState(
            searchEngineName = "Google",
            searchSuggestionsEnabled = true,
            autocompleteEnabled = true,
        )
    private val allOff =
        SearchSettingsUiState(
            searchEngineName = "DuckDuckGo",
            searchSuggestionsEnabled = false,
            autocompleteEnabled = false,
        )

    private fun setContent(state: SearchSettingsUiState) {
        composeTestRule.setContent {
            FocusTheme {
                SearchSettingsScreen(
                    state = state,
                    onSearchEngineClick = { searchEngineClicks++ },
                    onSearchSuggestionsChange = { searchSuggestionsChanges.add(it) },
                    onSearchSuggestionsLearnMoreClick = { learnMoreClicks++ },
                    onAutocompleteClick = { autocompleteClicks++ },
                )
            }
        }
    }

    @Test
    fun `WHEN the screen is shown THEN all titles, the engine name and the suggestions summary are displayed`() {
        setContent(allOn)

        val appName = testContext.getString(R.string.app_name)
        listOf(
                testContext.getString(R.string.preference_search_engine_label),
                "Google",
                testContext.getString(R.string.preference_show_search_suggestions),
                testContext.getString(R.string.preference_show_search_suggestions_summary, appName),
                testContext.getString(R.string.preference_subitem_autocomplete),
            )
            .forEach { composeTestRule.onNodeWithText(it).assertIsDisplayed() }
        composeTestRule.onNodeWithTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS_LEARN_MORE).assertIsDisplayed()
    }

    @Test
    fun `GIVEN autocomplete is enabled THEN its summary is On`() {
        setContent(allOn)

        composeTestRule
            .onNodeWithTag(SearchSettingsTestTags.URL_AUTOCOMPLETE)
            .assertTextEquals(
                testContext.getString(R.string.preference_subitem_autocomplete),
                testContext.getString(R.string.preference_state_on),
            )
    }

    @Test
    fun `GIVEN autocomplete is disabled THEN its summary is Off`() {
        setContent(allOff)

        composeTestRule
            .onNodeWithTag(SearchSettingsTestTags.URL_AUTOCOMPLETE)
            .assertTextEquals(
                testContext.getString(R.string.preference_subitem_autocomplete),
                testContext.getString(R.string.preference_state_off),
            )
    }

    @Test
    fun `GIVEN a search engine name THEN it is shown as the summary of the search engine row`() {
        setContent(allOff)

        composeTestRule
            .onNodeWithTag(SearchSettingsTestTags.SEARCH_ENGINE)
            .assertTextEquals(testContext.getString(R.string.preference_search_engine_label), "DuckDuckGo")
    }

    @Test
    fun `GIVEN an empty search engine name THEN only the title of the search engine row is shown`() {
        setContent(allOn.copy(searchEngineName = ""))

        composeTestRule
            .onNodeWithTag(SearchSettingsTestTags.SEARCH_ENGINE)
            .assertTextEquals(testContext.getString(R.string.preference_search_engine_label))
    }

    @Test
    fun `GIVEN search suggestions are enabled THEN the switch is on`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS).assertIsOn()
    }

    @Test
    fun `GIVEN search suggestions are disabled THEN the switch is off`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS).assertIsOff()
    }

    @Test
    fun `WHEN the search suggestions switch that is off is clicked THEN its callback is invoked with true`() {
        setContent(allOff)

        composeTestRule.onNodeWithTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS).performClick()

        assertEquals(listOf(true), searchSuggestionsChanges)
    }

    @Test
    fun `WHEN the search suggestions switch that is on is clicked THEN its callback is invoked with false`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS).performClick()

        assertEquals(listOf(false), searchSuggestionsChanges)
    }

    @Test
    fun `WHEN the learn more link is clicked THEN its callback is invoked and the switch is not toggled`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS_LEARN_MORE).performClick()

        assertEquals(1, learnMoreClicks)
        assertEquals(emptyList<Boolean>(), searchSuggestionsChanges)
    }

    @Test
    fun `WHEN the search engine row is clicked THEN its callback is invoked`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(SearchSettingsTestTags.SEARCH_ENGINE).assertHasClickAction().performClick()

        assertEquals(1, searchEngineClicks)
        assertEquals(0, autocompleteClicks)
    }

    @Test
    fun `WHEN the autocomplete row is clicked THEN its callback is invoked`() {
        setContent(allOn)

        composeTestRule.onNodeWithTag(SearchSettingsTestTags.URL_AUTOCOMPLETE).assertHasClickAction().performClick()

        assertEquals(1, autocompleteClicks)
        assertEquals(0, searchEngineClicks)
    }
}
