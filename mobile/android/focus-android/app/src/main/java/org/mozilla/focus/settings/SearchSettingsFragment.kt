/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import android.os.Bundle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import mozilla.components.browser.state.state.SessionState
import mozilla.components.browser.state.state.selectedOrDefaultSearchEngine
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.focus.GleanMetrics.SearchEngines
import org.mozilla.focus.GleanMetrics.ShowSearchSuggestions
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen
import org.mozilla.focus.utils.SupportUtils

/** Settings fragment for search-related options. */
class SearchSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_category_search

    private var uiState by mutableStateOf<SearchSettingsUiState?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        uiState = readUiState()
    }

    override fun onResume() {
        super.onResume()
        uiState = readUiState()
    }

    @Composable
    override fun Content() {
        val state = uiState ?: return
        SearchSettingsScreen(
            state = state,
            onSearchEngineClick = {
                requireComponents.appStore.dispatch(AppAction.OpenSettings(page = Screen.Settings.Page.SearchList))
                SearchEngines.openSettings.record(NoExtras())
            },
            onSearchSuggestionsChange = ::onSearchSuggestionsChange,
            onSearchSuggestionsLearnMoreClick = ::openSearchSuggestionsLearnMore,
            onAutocompleteClick = {
                requireComponents.appStore.dispatch(
                    AppAction.OpenSettings(page = Screen.Settings.Page.SearchAutocomplete)
                )
            },
        )
    }

    private fun readUiState(): SearchSettingsUiState {
        val settings = requireComponents.settings
        return SearchSettingsUiState(
            searchEngineName = requireComponents.store.state.search.selectedOrDefaultSearchEngine?.name.orEmpty(),
            searchSuggestionsEnabled = settings.shouldShowSearchSuggestions(),
            autocompleteEnabled =
                settings.shouldAutocompleteFromShippedDomainList() || settings.shouldAutocompleteFromCustomDomainList(),
        )
    }

    private fun onSearchSuggestionsChange(enabled: Boolean) {
        requireComponents.settings.setShowSearchSuggestions(enabled)
        uiState = uiState?.copy(searchSuggestionsEnabled = enabled)
        ShowSearchSuggestions.changedFromSettings.record(ShowSearchSuggestions.ChangedFromSettingsExtra(enabled))
    }

    private fun openSearchSuggestionsLearnMore() {
        val tabId =
            requireComponents.tabsUseCases.addTab(
                SupportUtils.getSumoURLForTopic(
                    SupportUtils.getAppVersion(requireContext()),
                    SupportUtils.SumoTopic.SEARCH_SUGGESTIONS,
                ),
                source = SessionState.Source.Internal.Menu,
                selectTab = true,
                private = true,
            )
        requireComponents.appStore.dispatch(AppAction.OpenTab(tabId))
    }
}
