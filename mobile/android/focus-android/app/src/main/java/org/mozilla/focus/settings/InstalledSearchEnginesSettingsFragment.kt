/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings

import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import kotlin.collections.forEach as withEach
import mozilla.components.browser.state.search.SearchEngine
import mozilla.components.browser.state.state.SearchState
import mozilla.components.browser.state.state.availableSearchEngines
import mozilla.components.browser.state.state.searchEngines
import mozilla.components.browser.state.state.selectedOrDefaultSearchEngine
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.feature.search.SearchUseCases
import mozilla.components.lib.state.ext.observeAsComposableState
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.focus.GleanMetrics.SearchEngines
import org.mozilla.focus.R
import org.mozilla.focus.ext.requireComponents
import org.mozilla.focus.state.AppAction
import org.mozilla.focus.state.Screen

private const val ENGINE_TYPE_CUSTOM = "custom"
private const val ENGINE_TYPE_BUNDLED = "bundled"

/** Settings fragment for managing installed search engines. */
class InstalledSearchEnginesSettingsFragment : BaseComposeFragment() {
    override val titleRes: Int = R.string.preference_choose_search_engine

    companion object {
        var languageChanged: Boolean = false
    }

    override fun onResume() {
        super.onResume()

        if (languageChanged) {
            restoreSearchEngines()
        }
    }

    @Composable
    override fun Content() {
        val searchState by requireComponents.store.observeAsComposableState { it.search }
        val uiState =
            remember(searchState) {
                InstalledSearchEnginesUiState(
                    engines = searchState.searchEngines.toSearchEngineItems(),
                    selectedEngineId = searchState.selectedOrDefaultSearchEngine?.id,
                )
            }
        InstalledSearchEnginesScreen(
            state = uiState,
            onEngineClick = ::onEngineClick,
            onAddEngineClick = ::onAddEngineClick,
        )
    }

    @Composable
    override fun RowScope.TopBarActions() {
        val canRestoreDefaults by
            requireComponents.store.observeAsComposableState { !it.search.hasDefaultSearchEnginesOnly() }
        InstalledSearchEnginesMenu(
            canRestoreDefaults = canRestoreDefaults,
            onRemoveClick = ::onRemoveClick,
            onRestoreDefaultsClick = ::onRestoreDefaultsClick,
        )
    }

    private fun onEngineClick(engineId: String) {
        val searchState = requireComponents.store.state.search
        if (engineId == searchState.selectedOrDefaultSearchEngine?.id) {
            return
        }
        val engine = searchState.searchEngines.firstOrNull { it.id == engineId } ?: return

        requireComponents.searchUseCases.selectSearchEngine(engine)

        val source =
            if (engine.type == SearchEngine.Type.CUSTOM) {
                ENGINE_TYPE_CUSTOM
            } else {
                ENGINE_TYPE_BUNDLED
            }
        SearchEngines.setDefault.record(SearchEngines.SetDefaultExtra(source))
    }

    private fun onAddEngineClick() {
        requireComponents.appStore.dispatch(AppAction.OpenSettings(page = Screen.Settings.Page.SearchAdd))
        SearchEngines.addEngineTapped.record(NoExtras())
    }

    private fun onRemoveClick() {
        val currentEnginesCount = requireComponents.store.state.search.searchEngines.size
        requireComponents.appStore.dispatch(AppAction.OpenSettings(Screen.Settings.Page.SearchRemove))
        SearchEngines.openRemoveScreen.record(SearchEngines.OpenRemoveScreenExtra(currentEnginesCount))
    }

    private fun onRestoreDefaultsClick() {
        val currentEnginesCount = requireComponents.store.state.search.searchEngines.size
        restoreSearchEngines()
        SearchEngines.restoreDefaultEngines.record(SearchEngines.RestoreDefaultEnginesExtra(currentEnginesCount))
    }

    private fun restoreSearchEngines() {
        restoreSearchDefaults(requireComponents.store, requireComponents.searchUseCases)
        languageChanged = false
    }
}

private fun SearchState.hasDefaultSearchEnginesOnly(): Boolean {
    return availableSearchEngines.isEmpty() && additionalSearchEngines.isEmpty() && customSearchEngines.isEmpty()
}

private fun restoreSearchDefaults(store: BrowserStore, useCases: SearchUseCases) {
    store.state.search.customSearchEngines.withEach { searchEngine ->
        useCases.removeSearchEngine(searchEngine)
    }
    store.state.search.hiddenSearchEngines.withEach { searchEngine ->
        useCases.addSearchEngine(searchEngine)
    }
}
