/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import org.mozilla.focus.R
import org.mozilla.focus.ui.preferences.SwitchLearnMorePreference
import org.mozilla.focus.ui.preferences.TextPreference
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

/**
 * State of the search settings screen.
 *
 * @property searchEngineName Name of the selected or default search engine. Empty when there is none.
 * @property searchSuggestionsEnabled Whether search suggestions are shown.
 * @property autocompleteEnabled Whether URL autocomplete is enabled for top sites or custom sites.
 */
@Immutable
data class SearchSettingsUiState(
    val searchEngineName: String,
    val searchSuggestionsEnabled: Boolean,
    val autocompleteEnabled: Boolean,
)

/** Test tags of the search settings screen. */
object SearchSettingsTestTags {
    const val SEARCH_ENGINE = "search_settings_search_engine"
    const val SEARCH_SUGGESTIONS = "search_settings_search_suggestions"
    const val SEARCH_SUGGESTIONS_LEARN_MORE = "search_settings_search_suggestions_learn_more"
    const val URL_AUTOCOMPLETE = "search_settings_url_autocomplete"
}

/**
 * Search settings screen.
 *
 * @param state The [SearchSettingsUiState] to display.
 * @param onSearchEngineClick Invoked when the search engine preference is clicked.
 * @param onSearchSuggestionsChange Invoked with the requested value of the search suggestions switch.
 * @param onSearchSuggestionsLearnMoreClick Invoked when the search suggestions "Learn more" link is clicked.
 * @param onAutocompleteClick Invoked when the URL autocomplete preference is clicked.
 * @param modifier Optional [Modifier] to be applied to the root of the screen.
 */
@Composable
fun SearchSettingsScreen(
    state: SearchSettingsUiState,
    onSearchEngineClick: () -> Unit,
    onSearchSuggestionsChange: (Boolean) -> Unit,
    onSearchSuggestionsLearnMoreClick: () -> Unit,
    onAutocompleteClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).semantics { testTagsAsResourceId = true }
    ) {
        TextPreference(
            title = stringResource(R.string.preference_search_engine_label),
            summary = state.searchEngineName.ifEmpty { null },
            verticalPadding = focusDimensions.paddingDefault,
            onClick = onSearchEngineClick,
            modifier = Modifier.testTag(SearchSettingsTestTags.SEARCH_ENGINE),
        )
        SwitchLearnMorePreference(
            title = stringResource(R.string.preference_show_search_suggestions),
            summary =
                stringResource(
                    R.string.preference_show_search_suggestions_summary,
                    stringResource(R.string.app_name),
                ),
            checked = state.searchSuggestionsEnabled,
            onCheckedChange = onSearchSuggestionsChange,
            onLearnMoreClick = onSearchSuggestionsLearnMoreClick,
            modifier = Modifier.testTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS),
            learnMoreModifier = Modifier.testTag(SearchSettingsTestTags.SEARCH_SUGGESTIONS_LEARN_MORE),
        )
        TextPreference(
            title = stringResource(R.string.preference_subitem_autocomplete),
            summary =
                stringResource(
                    if (state.autocompleteEnabled) R.string.preference_state_on else R.string.preference_state_off
                ),
            verticalPadding = focusDimensions.paddingDefault,
            onClick = onAutocompleteClick,
            modifier = Modifier.testTag(SearchSettingsTestTags.URL_AUTOCOMPLETE),
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Composable
private fun SearchSettingsScreenPreviewLight() {
    FocusTheme {
        SearchSettingsScreenSample(
            SearchSettingsUiState(
                searchEngineName = "Google",
                searchSuggestionsEnabled = true,
                autocompleteEnabled = true,
            )
        )
    }
}

@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun SearchSettingsScreenPreviewDark() {
    FocusTheme {
        SearchSettingsScreenSample(
            SearchSettingsUiState(
                searchEngineName = "DuckDuckGo",
                searchSuggestionsEnabled = false,
                autocompleteEnabled = false,
            )
        )
    }
}

@Composable
private fun SearchSettingsScreenSample(state: SearchSettingsUiState) {
    SearchSettingsScreen(
        state = state,
        onSearchEngineClick = {},
        onSearchSuggestionsChange = {},
        onSearchSuggestionsLearnMoreClick = {},
        onAutocompleteClick = {},
        modifier = Modifier.background(colorResource(R.color.settings_background)),
    )
}
